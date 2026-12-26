import { ArrowRight, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";

const TAB_ROUTES = ["/", "/seances", "/coach", "/historique", "/parametres"];
import { ordinal } from "@/coach/lines";
import { Badge } from "@/components/Badge";
import { Monogram } from "@/components/Monogram";
import { AlertModal } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { weekday } from "@/domain/dates";
import { DAY_LONG, formatDateYear } from "@/domain/format";
import { weekdayReports } from "@/domain/reports";
import { confirmGo, doReport, sessionById, undo, useApp } from "@/store/app";

/** Confirmation brève : 5 secondes, avec « Annuler » quand l'action est réversible. */
export function ToastHost() {
  const t = useApp((s) => s.toast);
  const { pathname } = useLocation();
  if (!t) return null;
  // Sans barre d'onglets, ou au-dessus du champ du coach, la confirmation descend du haut pour ne rien masquer.
  const full = pathname === "/coach" || !TAB_ROUTES.some((r) => (r === "/" ? pathname === "/" : pathname.startsWith(r)));
  return (
    <div
      role="status"
      key={t.id}
      className={`${full ? "anim-down top-[max(52px,env(safe-area-inset-top))]" : "anim-up bottom-[calc(108px+env(safe-area-inset-bottom)/2)]"} fixed inset-x-3 z-[35] mx-auto flex min-h-[52px] max-w-[406px] items-center gap-2 rounded-bouton bg-texte py-1 pr-1.5 pl-4 text-fond lg:top-auto lg:right-8 lg:bottom-8 lg:left-auto lg:w-[420px] lg:max-w-none`}
    >
      {/* Il passe devant l'en-tête : un toucher le ferme sans attendre. */}
      <span className="flex min-h-11 flex-1 items-center text-sm font-semibold" onClick={() => useApp.setState({ toast: null })}>
        {t.message}
      </span>
      {t.undo && (
        <button type="button" className="min-h-11 px-3 font-bold underline underline-offset-[3px]" onClick={undo}>
          Annuler
        </button>
      )}
    </div>
  );
}

/** Assez pour lire deux lignes et toucher ; au-delà, elle cacherait l'en-tête. */
const BANNER_MS = 12_000;

/** Relance en bandeau quand l'app est ouverte. Un toucher ouvre l'interpellation (ou le coach). */
export function BannerHost() {
  const b = useApp((s) => s.banner);
  const navigate = useNavigate();
  const path = useLocation().pathname;
  const close = () => useApp.setState({ banner: null });
  // Comme sur le téléphone : elle repart seule. Son message reste dans le fil du coach, et l'accueil pose la même question.
  const there = !!b && path === `/${b.to}`;
  useEffect(() => {
    if (!b) return;
    const t = setTimeout(close, there ? 0 : BANNER_MS);
    return () => clearTimeout(t);
  }, [b, there]);
  if (!b || there) return null;
  return (
    <div className="anim-down fixed inset-x-3 top-[max(12px,env(safe-area-inset-top))] z-30 mx-auto flex max-w-[406px] items-stretch rounded-carte border border-tension bg-surface-2 lg:top-6 lg:right-8 lg:left-auto lg:w-[420px] lg:max-w-none">
      <button
        type="button"
        className="flex min-w-0 flex-1 items-center gap-3 py-3 pr-1 pl-3.5 text-left"
        onClick={() => {
          close();
          if (b.to === "interpellation") navigate("/interpellation");
          if (b.to === "coach") navigate("/coach");
          if (b.to === "bilan-hebdo") navigate("/bilan-hebdo");
          if (b.to === "seances") navigate("/seances");
        }}
      >
        <Monogram size={36} />
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="text-[15px] font-semibold">{b.title}</span>
          <span className="text-[13px] text-texte-2">{b.body}</span>
        </span>
      </button>
      <button type="button" aria-label="Fermer la relance" className="flex w-11 items-center justify-center text-texte-2" onClick={close}>
        <X size={18} aria-hidden="true" />
      </button>
    </div>
  );
}

/** Modale de confrontation : chiffres réels et engagement signé, avant de valider un report. */
export function ConfrontationHost() {
  const cf = useApp((s) => s.confront);
  const sessions = useApp((s) => s.sessions);
  const commitment = useApp((s) => s.commitment);
  const firstName = useApp((s) => s.profile.firstName);
  if (!cf) return null;
  const s = sessionById(cf.id, { sessions });
  if (!s) return null;
  const day = weekday(s.date);
  const stat = weekdayReports(sessions, day, 6);
  const body =
    stat.reported >= 2
      ? `${stat.reported} de tes ${stat.total} derniers ${DAY_LONG[day]}s ont été reportés.`
      : `${cf.rank - 1} report${cf.rank > 2 ? "s" : ""} déjà sur les 14 derniers jours. Tu en ajoutes un.`;
  const quote = commitment.text.includes("Pas de négociation le soir même.") ? "Pas de négociation le soir même." : commitment.text;
  const title = `${ordinal(cf.rank)} report en 14 jours.`;
  const close = () => useApp.setState({ confront: null });
  return (
    <AlertModal open onClose={close} title={title} tone="tension" titleClassName="text-[46px] text-tension" before={<Badge icon={ArrowRight} label="Report" tone="tension" />}>
      <p className="m-0 text-[17px]">{body}</p>
      <div className="flex flex-col gap-2 rounded-[4px] border border-dashed border-texte-2 p-3.5">
        <span className="libelle">Tu as signé</span>
        <span className="affiche text-[28px]">« {quote} »</span>
        <div className="flex items-end justify-between">
          <span className="text-[13px] text-texte-2">Signé le {formatDateYear(commitment.signedAt)}</span>
          <span className="signature">{firstName}</span>
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <Button
          onClick={() => {
            close();
            confirmGo(s.id);
          }}
        >
          J'y vais quand même
        </Button>
        <Button variant="secondary" onClick={() => doReport(s.id, cf.request)}>
          Je reporte quand même
        </Button>
      </div>
    </AlertModal>
  );
}

/** Confirmation d'une action destructive : bouton rouge, Annuler, et SUPPRIMER à taper si demandé. */
export function ConfirmHost() {
  const c = useApp((s) => s.confirm);
  const [typed, setTyped] = useState("");
  if (!c) return null;
  const close = () => {
    setTyped("");
    useApp.setState({ confirm: null });
  };
  const blocked = !!c.typed && typed.trim().toUpperCase() !== "SUPPRIMER";
  return (
    <AlertModal open onClose={close} title={c.title} tone={c.danger ? "echec" : "neutre"} titleClassName={`text-[40px] ${c.danger ? "text-echec" : "text-texte"}`}>
      <p className="m-0">{c.body}</p>
      {c.typed && (
        <div className="flex flex-col gap-1.5">
          <label htmlFor="confirm-typed" className="text-[13px] text-texte-2">
            Tape SUPPRIMER pour confirmer
          </label>
          <input
            id="confirm-typed"
            className="field"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
          />
        </div>
      )}
      <div className="flex flex-col gap-2">
        <Button
          variant={c.danger ? "danger" : "primary"}
          disabled={blocked}
          onClick={() => {
            const fn = c.onOk;
            close();
            fn();
          }}
        >
          {c.okLabel}
        </Button>
        <Button variant="secondary" onClick={close}>
          Annuler
        </Button>
      </div>
    </AlertModal>
  );
}
