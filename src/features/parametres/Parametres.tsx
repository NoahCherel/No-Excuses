import {
  Bell,
  Bookmark,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Cpu,
  Mail,
  MapPin,
  MessageSquare,
  Pause,
  Shield,
  User,
  X,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { aiUsage } from "@/api";
import { clearGymCoords, clearLocalPhotos, readGymCoords, requestPosition, saveGymCoords } from "@/api/localVerification";
import { demoMode } from "@/api/mode";
import { enablePush, pushSupported } from "@/api/push";
import { fetchAiUsage } from "@/api/remote";
import { DEMANDS, FREQUENCIES, labelOf, PAUSE_MOTIVES, PERSONALITIES, preview, SPORT_GOALS, TONES } from "@/coach/settings";
import { Badge } from "@/components/Badge";
import { Chips, Note, Options, Rows } from "@/components/Choices";
import { bodyUrl, licencesUrl } from "@/components/exercise/3d/files";
import { Contract } from "@/components/HoldToSign";
import { Monogram } from "@/components/Monogram";
import { Stepper } from "@/components/Stepper";
import { Toggle } from "@/components/Toggle";
import { Button } from "@/components/ui/button";
import { brand } from "@/config/brand";
import { useStats } from "@/store/derived";
import { addDays, instantDate, minutesToTime, timeToMinutes } from "@/domain/dates";
import { plannedPauses, resumeDay } from "@/domain/pauses";
import { capitalize, DAY_LONG, DAY_SHORT, endDot, formatDate, formatDateYear, formatDuration, formatTime, plural } from "@/domain/format";
import { LEVELS } from "@/domain/progression";
import { applyIntensity, inQuietHours, intensityOf, offsetOf, overDailyMax, shiftStep } from "@/domain/reminders";
import type { MemoryCategory, NotificationSettings, ReminderStep, Weekday } from "@/domain/types";
import { cn } from "@/lib/utils";
import { askConfirm, openSheet, setConditions, toast, useApp } from "@/store/app";
import { erasePhotos, loadPhotos, usePhotos } from "@/store/physique";
import { cancelPause, deleteAccount, deleteMemory, exportData, logout, nextGoal, resetLoads, resetMemories, resumeNow, saved, setPause } from "@/store/settings";

const VERSION = demoMode ? "0.5 · prototype" : "1.0";

const SECTIONS: Record<string, string> = {
  profil: "Profil",
  coach: "Coach",
  memoire: "Mémoire",
  notifications: "Notifications",
  verification: "Vérification",
  pause: "Mode pause",
  confidentialite: "Confidentialité",
  ia: "Fournisseur d'IA",
  compte: "Compte",
  licences: "Sources et licences",
};

/** Paramètres : régler le coach, les relances et ses données. Tout s'enregistre seul. */
export function Parametres() {
  const { section } = useParams();
  const cond = useApp((s) => s.conditions);
  const perm = useApp((s) => s.notifications.permission);
  if (cond.loading)
    return (
      <div aria-busy="true" aria-label="Chargement" className="flex flex-col gap-4 px-5 lg:px-0">
        <div className="sk h-24 rounded-carte" />
        <div className="sk h-16" />
        <div className="sk h-16" />
      </div>
    );
  return (
    <div className="flex flex-col gap-5 px-5 pb-7 lg:max-w-[720px] lg:px-0">
      {perm === "denied" && !section && (
        <div role="status" className="flex flex-col gap-2 rounded-bouton border border-tension bg-surface-1 px-3.5 py-3">
          <span className="text-sm">Notifications refusées. Je ne peux pas te relancer : tout repose sur toi.</span>
          <Button variant="secondary" size="sm" onClick={() => openSheet({ kind: "notifHelp" })}>
            Réactiver dans Réglages
          </Button>
        </div>
      )}
      {section && SECTIONS[section] ? (
        <>
          <Link to="/parametres" className="-ml-2.5 flex min-h-11 items-center gap-0.5 self-start pr-2.5 pl-1 text-[15px] font-semibold">
            <ChevronLeft size={22} aria-hidden="true" />
            <span>Paramètres</span>
          </Link>
          <h1 className="affiche -mt-2 mb-0 text-[46px]">{SECTIONS[section]}</h1>
          {section === "profil" && <Profil />}
          {section === "coach" && <CoachSection />}
          {section === "memoire" && <Memoire />}
          {section === "notifications" && <Notifications />}
          {section === "verification" && <Verification />}
          {section === "pause" && <PauseSection />}
          {section === "confidentialite" && <Confidentialite />}
          {section === "ia" && <Ia />}
          {section === "compte" && <Compte />}
          {section === "licences" && <Licences />}
        </>
      ) : cond.error ? (
        <div role="alert" className="flex flex-col gap-2.5 rounded-carte border border-echec bg-surface-1 p-4">
          <span className="affiche text-[28px]">Tes réglages ne chargent pas.</span>
          <span className="text-sm text-texte-2">Je garde les derniers connus : relances et coach tournent comme avant. La suppression du compte reste accessible.</span>
          <Button variant="secondary" onClick={() => setConditions({ error: false })}>
            Réessayer
          </Button>
          <DeleteButton />
        </div>
      ) : (
        <Root />
      )}
    </div>
  );
}

function Row({ to, icon: Icon, title, sub, tone }: { to: string; icon: LucideIcon; title: string; sub: string; tone?: string }) {
  return (
    <Link to={`/parametres/${to}`} className="row flex min-h-16 w-full items-center gap-3.5 border-b border-bordure py-2">
      <Icon size={20} aria-hidden="true" />
      <span className="flex min-w-0 flex-1 flex-col gap-px">
        <span className="font-semibold">{title}</span>
        <span className={cn("text-[13px]", tone ?? "text-texte-2")}>{sub}</span>
      </span>
      <ChevronRight size={18} aria-hidden="true" className="text-texte-2" />
    </Link>
  );
}

function iaStatus(c: { ia: boolean; offline: boolean; limit: boolean }) {
  if (c.offline || !c.ia)
    return { label: "Indisponible", tone: "echec" as const, icon: X, sub: "Le coach ne répond pas. Répliques de secours, réponses rapides et boutons de séance prennent le relais." };
  if (c.limit) return { label: "Dégradé", tone: "tension" as const, icon: CircleAlert, sub: "Limite du jour atteinte. Retour à minuit. D'ici là, répliques de secours." };
  return { label: "Connecté", tone: "accent" as const, icon: Check, sub: "Le coach répond normalement." };
}

function Root() {
  const s = useApp();
  const goal = nextGoal();
  const same = s.program.length && s.program.every((p) => p.time === s.program[0]!.time);
  const prog = s.program.length ? `${s.program.map((p) => DAY_SHORT[p.weekday]).join(" ")} · ${same ? formatTime(s.program[0]!.time) : "horaires variés"}` : "Aucun programme";
  const n = s.notifications;
  const ia = iaStatus(s.conditions);
  return (
    <div className="flex flex-col gap-6">
      <h1 className="affiche m-0 text-[28px]">Paramètres</h1>
      <Link to="/parametres/profil" className="row flex w-full items-center gap-3.5 rounded-carte bg-surface-1 p-4">
        <span className="affiche flex size-14 flex-none items-center justify-center rounded-bouton bg-accent text-[32px] text-sur-accent" aria-hidden="true">
          {s.profile.firstName.charAt(0).toUpperCase()}
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="affiche text-[28px]">{s.profile.firstName}</span>
          <span className="text-[13px] text-texte-2">
            Inscrit le {formatDate(s.profile.signupDate)} {s.profile.signupDate.slice(0, 4)} · {s.profile.gym}
          </span>
        </span>
        <ChevronRight size={20} aria-hidden="true" className="text-texte-2" />
      </Link>
      <section className="flex flex-col gap-0.5">
        <h2 className="libelle m-0">Toi</h2>
        <Row to="profil" icon={User} title="Profil" sub={`${plural(goal.next ?? goal.now, "séance", "séances")} par semaine · ${prog}`} />
        <Row to="pause" icon={Pause} title="Mode pause" sub={s.pause ? `Jusqu'au ${formatDate(s.pause.until)} · ${s.pause.motive.toLowerCase()}` : "Désactivé"} tone={s.pause ? "text-tension" : undefined} />
      </section>
      <section className="flex flex-col gap-0.5">
        <h2 className="libelle m-0">Le coach</h2>
        <Row
          to="coach"
          icon={MessageSquare}
          title="Coach"
          sub={`${labelOf(PERSONALITIES, s.coach.personality)} · ${labelOf(TONES, s.coach.tone)} · exigence ${labelOf(DEMANDS, s.coach.demand).toLowerCase()}`}
        />
        <Row to="memoire" icon={Bookmark} title="Mémoire" sub={s.memories.length ? `${s.memories.length} observation${s.memories.length > 1 ? "s" : ""}` : "Vide"} />
        <Row
          to="notifications"
          icon={Bell}
          title="Notifications"
          sub={n.permission === "denied" ? "Refusées sur l'iPhone" : !n.enabled ? "Coupées" : `Silence de ${formatTime(n.quietFrom)} à ${formatTime(n.quietTo)}`}
          tone={n.permission === "denied" || !n.enabled ? "text-tension" : undefined}
        />
        <Row
          to="verification"
          icon={MapPin}
          title="Vérification"
          sub={
            s.verification.photo && s.verification.gps
              ? "Photo et GPS activés"
              : s.verification.photo
                ? "Photo activée · GPS désactivé"
                : s.verification.gps
                  ? "GPS activé · photo désactivée"
                  : "Optionnel · photo et GPS désactivés"
          }
        />
      </section>
      <section className="flex flex-col gap-0.5">
        <h2 className="libelle m-0">Tes données</h2>
        <Row to="confidentialite" icon={Shield} title="Confidentialité" sub="Conservation, export, suppression" />
        <Row to="ia" icon={Cpu} title="Fournisseur d'IA" sub={ia.label} tone={{ accent: "text-accent", tension: "text-tension", echec: "text-echec" }[ia.tone]} />
        <Row to="compte" icon={Mail} title="Compte" sub={s.profile.email} />
      </section>
      <DeleteButton />
      <Link to="/parametres/licences" className="tbtn flex items-center self-center text-texte-2">
        Sources et licences
      </Link>
      <span className="text-center text-xs text-texte-2">
        {brand.name} · version {VERSION}
      </span>
    </div>
  );
}

/** Suppression du compte : deux touchers depuis l'onglet, puis SUPPRIMER à taper. */
function DeleteButton({ label = "Supprimer mon compte et mes données" }: { label?: string }) {
  return (
    <Button
      variant="tertiary"
      className="text-echec decoration-echec"
      onClick={() =>
        askConfirm({
          title: "Supprimer ton compte ?",
          body: "Séances, excuses, conversations, mémoire, mesures et photos : tout part. Pas de retour possible.",
          okLabel: "Supprimer définitivement",
          danger: true,
          typed: true,
          onOk: deleteAccount,
        })
      }
    >
      {label}
    </Button>
  );
}

function TextSetting({ id, label, value, onSave, error, autoComplete }: { id: string; label: string; value: string; onSave: (v: string) => void; error: string; autoComplete?: string }) {
  const [v, setV] = useState(value);
  const [err, setErr] = useState(false);
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="libelle">
        {label}
      </label>
      <input
        id={id}
        className="field"
        autoComplete={autoComplete}
        value={v}
        aria-invalid={err}
        aria-describedby={err ? `${id}-err` : undefined}
        onChange={(e) => {
          setV(e.target.value);
          setErr(false);
        }}
        onBlur={() => {
          const t = v.trim();
          if (!t) setErr(true);
          else if (t !== value) onSave(t);
        }}
      />
      {err && (
        <span id={`${id}-err`} role="alert" className="text-[13px] text-echec">
          {error}
        </span>
      )}
    </div>
  );
}

function Profil() {
  const s = useApp();
  const goal = nextGoal();
  const [draft, setDraft] = useState(goal.next ?? goal.now);
  const same = s.program.length && s.program.every((p) => p.time === s.program[0]!.time);
  return (
    <div className="flex flex-col gap-[22px]">
      <TextSetting
        id="prenom"
        label="Prénom"
        autoComplete="given-name"
        value={s.profile.firstName}
        error="Il me faut un prénom. Même un surnom."
        onSave={(v) => saved((x) => ({ profile: { ...x.profile, firstName: v } }))}
      />
      <Chips
        label="Objectif sportif"
        items={SPORT_GOALS.map((g) => ({ key: g, label: g }))}
        value={s.profile.sportGoal}
        onChange={(v) => v !== s.profile.sportGoal && saved((x) => ({ profile: { ...x.profile, sportGoal: v } }))}
      />
      <div className="flex flex-col gap-2">
        <Stepper
          label="Objectif hebdomadaire"
          value={`${draft} par semaine`}
          onMinus={() => setDraft(Math.max(1, draft - 1))}
          onPlus={() => setDraft(Math.min(7, draft + 1))}
          minusLabel="Une séance de moins"
          plusLabel="Une séance de plus"
        />
        <span className="text-[13px] text-texte-2">
          {goal.next && goal.next !== goal.now ? `Cette semaine : ${goal.now}. Dès lundi prochain : ${goal.next}.` : "Un changement vaut dès lundi prochain, et se signe."}
        </span>
        {draft !== (goal.next ?? goal.now) && (
          <Button onClick={() => openSheet({ kind: "engage", goal: draft })}>
            Signer pour {draft} séance{draft > 1 ? "s" : ""}
          </Button>
        )}
      </div>
      <BodyChoice />
      <TextSetting
        id="salle"
        label="Salle"
        value={s.profile.gym}
        error="Le nom de ta salle. Je m'en sers pour la vérification."
        onSave={(v) => saved((x) => ({ profile: { ...x.profile, gym: v } }))}
      />
      <div className="flex flex-col gap-2">
        <span className="libelle">Programme et durée</span>
        <div className="flex flex-col gap-2.5 rounded-carte bg-surface-1 p-4">
          <span className="affiche text-[28px]">
            {s.program.length ? `${s.program.map((p) => DAY_SHORT[p.weekday]).join(" ")} · ${same ? formatTime(s.program[0]!.time) : "horaires variés"}` : "Aucun programme"}
          </span>
          <span className="text-[13px] text-texte-2">
            {s.program.length ? `Durée habituelle : ${formatDuration(s.profile.durationMin)} · ${s.profile.gym}` : "Sans programme, aucune séance n'est créée."}
          </span>
          <Button variant="secondary" onClick={() => openSheet({ kind: "programme" })}>
            Modifier le programme
          </Button>
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <Chips
          label="Recaler mes charges"
          value={undefined}
          items={LEVELS.map(([k, l]) => ({ key: k, label: l }))}
          onChange={(k) =>
            askConfirm({
              title: `Charges niveau ${labelOf(LEVELS, k).toLowerCase()} ?`,
              body: "Les charges de tes séances types repartent de ce niveau. Séries et répétitions ne bougent pas, ton historique non plus.",
              okLabel: "Recaler",
              onOk: () => resetLoads(k),
            })
          }
        />
        <span className="text-[13px] text-texte-2">Trop lourd ou trop léger au départ ? Ensuite, chaque séance saisie ajuste la suivante.</span>
      </div>
      <div className="flex flex-col gap-2">
        <span className="libelle">Engagement signé</span>
        <Contract text={s.commitment.text} date={`Signé le ${formatDateYear(s.commitment.signedAt)}`} name={s.profile.firstName} />
        <span className="text-[13px] text-texte-2">Le coach le ressort quand tu négocies. Il change seulement avec ton objectif.</span>
      </div>
    </div>
  );
}

/** De quoi montrer une relance comme elle partira : son heure habituelle, ses vrais lundis. */
function usePreviewData() {
  const time = useApp((s) => s.program[0]?.time ?? "19:30");
  const { mondays } = useStats();
  return { time, mondays };
}

/** Le corps des démonstrations et de la carte des muscles. */
function BodyChoice() {
  const body = useApp((s) => s.coach.body ?? "homme");
  return (
    <div className="flex flex-col gap-2" role="group" aria-label="Corps des démonstrations">
      <span className="libelle" aria-hidden="true">
        Corps des démonstrations
      </span>
      <div className="grid grid-cols-2 gap-2">
        {(["homme", "femme"] as const).map((b) => (
          <button key={b} type="button" className="opt items-center gap-2 pt-3" aria-pressed={body === b} onClick={() => b !== body && saved((s) => ({ coach: { ...s.coach, body: b } }))}>
            <img src={bodyUrl(b === "femme" ? "female" : "male", "base")} alt="" width={132} height={140} loading="lazy" />
            <span className="font-semibold">{capitalize(b)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function Licences() {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    fetch(licencesUrl)
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
      .then(setText, () => setText(""));
  }, []);
  return (
    <div className="flex flex-col gap-4">
      <p className="m-0">
        Les démonstrations viennent de talktofit-3d-exercises, un projet libre (licence MIT). Les machines viennent de gym3d, libre aussi. 55 mouvements, les erreurs en français et les articulations ont été ajoutés ici.
      </p>
      <p className="m-0 text-texte-2">Les démonstrations montrent le geste. Elles ne remplacent ni un médecin ni un kiné.</p>
      {text === null ? <span className="sk h-40" aria-label="Chargement" /> : <pre className="m-0 rounded-carte bg-surface-1 p-4 font-texte text-xs whitespace-pre-wrap text-texte-2">{text || "Le texte complet n'a pas pu se charger. Réessaie avec du réseau."}</pre>}
    </div>
  );
}

function CoachSection() {
  const sample = usePreviewData();
  const c = useApp((s) => s.coach);
  const group = <K extends string>(label: string, list: [K, string, string][], value: K, key: keyof typeof c) => (
    <Options
      label={label}
      items={list.map(([k, t, d]) => ({
        key: k,
        title: t,
        detail: d,
        selected: value === k,
        onSelect: () => value !== k && saved((s) => ({ coach: { ...s.coach, [key]: k } })),
      }))}
    />
  );
  return (
    <div className="flex flex-col gap-[22px]">
      <div className="flex flex-col gap-2 rounded-carte bg-surface-2 p-4" aria-live="polite">
        <span className="libelle">Aperçu · relance de {formatTime(minutesToTime(timeToMinutes(sample.time) - 90))}</span>
        <span className="affiche text-[28px]">{preview(c.personality, c.tone, sample)}</span>
        <span className="text-[13px] text-texte-2">
          {labelOf(PERSONALITIES, c.personality)} · {labelOf(TONES, c.tone)}
        </span>
      </div>
      {group("Personnalité", PERSONALITIES, c.personality, "personality")}
      {group("Ton", TONES, c.tone, "tone")}
      {group("Exigence", DEMANDS, c.demand, "demand")}
      {group("Fréquence", FREQUENCIES, c.frequency, "frequency")}
      <Note>Quel que soit le réglage : je m'attaque à l'excuse, jamais à toi. Douleur, blessure, maladie : je passe en mode repos. Les répliques de secours suivent ces réglages quand l'IA est indisponible.</Note>
    </div>
  );
}

const CATEGORIES: MemoryCategory[] = ["Habitudes", "Excuses", "Ce qui marche", "Contraintes"];

function Memoire() {
  const memories = useApp((s) => s.memories);
  return (
    <div className="flex flex-col gap-5">
      <p className="m-0 text-texte-2">Ce que je retiens de toi. Tu corriges, j'oublie.</p>
      {!memories.length && <span className="affiche text-[40px]">Je ne sais encore rien de toi. Ça viendra vite.</span>}
      {CATEGORIES.map((cat) => {
        const items = memories.filter((m) => m.category === cat);
        if (!items.length) return null;
        return (
          <section key={cat} className="flex flex-col gap-0.5">
            <h2 className="libelle m-0">
              {cat} · {items.length}
            </h2>
            {items.map((m) => (
              <div key={m.id} className="flex flex-col gap-1 border-b border-bordure py-3">
                <span>{m.text}</span>
                <span className="text-[13px] text-texte-2">
                  {m.origin} · {formatDate(m.date)}
                </span>
                <div className="flex gap-1">
                  <button type="button" className="tbtn" onClick={() => openSheet({ kind: "memEdit", memoryId: m.id })}>
                    Modifier
                  </button>
                  <button
                    type="button"
                    className="tbtn"
                    onClick={() =>
                      askConfirm({
                        title: "Supprimer cette observation ?",
                        body: `« ${m.text} ». Je l'oublie pour de bon.`,
                        okLabel: "Supprimer",
                        danger: true,
                        onOk: () => deleteMemory(m.id),
                      })
                    }
                  >
                    Supprimer
                  </button>
                </div>
              </div>
            ))}
          </section>
        );
      })}
      <Button variant="secondary" onClick={() => openSheet({ kind: "memEdit" })}>
        Ajouter une observation
      </Button>
      {memories.length > 0 && (
        <Button
          variant="tertiary"
          className="text-echec decoration-echec"
          onClick={() =>
            askConfirm({
              title: "Tout réinitialiser ?",
              body: `${memories.length > 1 ? `J'oublie les ${memories.length} observations` : "J'oublie cette observation"}. Tes séances et tes excuses restent.`,
              okLabel: "Tout effacer",
              danger: true,
              onOk: resetMemories,
            })
          }
        >
          Tout réinitialiser
        </Button>
      )}
    </div>
  );
}

/** Frise des relances, de T − 2 h à T + 2 h (plus loin pour une séance longue), pour une séance à l'heure `time`. */
function Frise({ n, time, durationMin }: { n: NotificationSettings; time: string; durationMin: number }) {
  const T = timeToMinutes(time);
  const W0 = T - 120;
  const at = (r: ReminderStep) => T + offsetOf(r, durationMin);
  const span = Math.max(240, 120 + Math.max(...n.scenario.map((r) => offsetOf(r, durationMin))));
  const X = (m: number) => `${((m - W0) / span) * 100}%`;
  const sc = n.scenario.slice().sort((a, b) => a.offsetMin - b.offsetMin);
  let qs: number | null = null;
  let qe = 0;
  for (let m = W0; m < W0 + span; m += 5)
    if (inQuietHours(minutesToTime(m), n.quietFrom, n.quietTo)) {
      if (qs === null) qs = m;
      qe = m + 5;
    }
  const aria = `Frise des relances : ${sc
    .filter((r) => r.enabled)
    .map((r) => `${r.label} à ${formatTime(minutesToTime(at(r)))}`)
    .join(", ")}${qs !== null ? `. Plage silencieuse à partir de ${formatTime(minutesToTime(qs))}.` : "."}`;
  return (
    <div role="img" aria-label={aria} className="relative mx-3 h-[78px]">
      {qs !== null && (
        <>
          <div className="hatch absolute top-3.5 h-10 rounded-md" style={{ left: X(qs), width: `calc(${X(qe)} - ${X(qs)})` }} />
          <span className="absolute top-0 text-xs text-texte-2" style={{ left: X(qs) }}>
            silence
          </span>
        </>
      )}
      <div className="absolute inset-x-0 top-[33px] h-0.5 bg-contour" />
      <div className="absolute top-3 h-11 w-0.5 bg-texte" style={{ left: X(T) }} />
      <span className="libelle absolute top-0 text-xs text-texte" style={{ left: `calc(${X(T)} + 6px)` }}>
        T
      </span>
      {sc.map((r, i) => {
        const q = inQuietHours(minutesToTime(at(r)), n.quietFrom, n.quietTo);
        const live = r.enabled && !q;
        return (
          <span
            key={r.key}
            className={cn(
              "absolute top-[23px] -ml-[11px] flex size-[22px] items-center justify-center rounded-full border-2 text-xs font-bold",
              live ? "border-tension bg-tension text-sur-accent" : r.enabled ? "border-dashed border-texte-2 bg-fond text-texte-2" : "border-dashed border-contour bg-fond text-texte-2",
            )}
            style={{ left: X(at(r)) }}
          >
            {i + 1}
          </span>
        );
      })}
      {[W0, W0 + 60, T, T + 60, W0 + span].map((m, i) => (
        <span key={m} className="absolute top-[60px] text-xs whitespace-nowrap text-texte-2" style={{ left: X(m), transform: i === 0 ? "none" : i === 4 ? "translateX(-100%)" : "translateX(-50%)" }}>
          {formatTime(minutesToTime(m))}
        </span>
      ))}
    </div>
  );
}

function Notifications() {
  const n = useApp((s) => s.notifications);
  const firstName = useApp((s) => s.profile.firstName);
  const coach = useApp((s) => s.coach);
  const off = !n.enabled || n.permission === "denied";
  const set = (p: Partial<NotificationSettings>, msg?: string) => saved((s) => ({ notifications: { ...s.notifications, ...p } }), msg);
  const setStep = (k: ReminderStep["key"], p: Partial<ReminderStep>) => set({ scenario: n.scenario.map((r) => (r.key === k ? { ...r, ...p } : r)) });
  const sc = n.scenario.slice().sort((a, b) => a.offsetMin - b.offsetMin);
  const intensity = intensityOf(n.scenario);
  const shift = (t: string, d: number) => minutesToTime(timeToMinutes(t) + d);
  const sample = usePreviewData();
  const durationMin = useApp((s) => s.profile.durationMin);
  const program = useApp((s) => s.program);
  const times = [...new Set(program.map((p) => p.time))].sort();
  const [picked, setPicked] = useState<string | null>(null);
  const time = picked && times.includes(picked) ? picked : sample.time;
  const testBody = preview(coach.personality, n.tone ?? coach.tone, sample);
  return (
    <div className="flex flex-col gap-6">
      <div className="rounded-carte bg-surface-1 px-4 py-2">
        <Toggle
          label="Relances du coach"
          sub={n.enabled ? "Je t'écris selon le scénario ci-dessous." : "Coupées. Tu ne recevras rien, même les jours de séance."}
          on={n.enabled}
          onToggle={() => set({ enabled: !n.enabled }, n.enabled ? "Relances coupées." : "Relances rallumées.")}
        />
      </div>
      <section className="flex flex-col gap-0.5">
        <h2 className="libelle m-0">Permission et appareils</h2>
        <Rows
          rows={
            demoMode
              ? [
                  { k: "Permission iPhone", v: n.permission === "denied" ? "Refusée" : "Autorisée", tone: n.permission === "denied" ? "text-echec" : "text-accent" },
                  { k: `iPhone de ${firstName} · app sur l'écran d'accueil`, v: n.permission === "denied" ? "Ne reçoit rien" : "Reçoit les relances" },
                  { k: "Ordinateur · dernière visite ven. 6 nov.", v: "Bandeau dans l'app" },
                ]
              : [
                  { k: "Permission sur cet appareil", v: n.permission === "denied" ? "Refusée" : n.permission === "granted" ? "Autorisée" : "À activer", tone: n.permission === "denied" ? "text-echec" : n.permission === "granted" ? "text-accent" : "text-tension" },
                  { k: "Relances push", v: pushSupported() ? (n.permission === "granted" ? "Actives sur cet appareil" : "Non activées") : "Bandeau dans l'app" },
                ]
          }
        />
        {n.permission === "denied" && (
          <Button variant="secondary" className="mt-2" onClick={() => openSheet({ kind: "notifHelp" })}>
            Voir la marche à suivre dans Réglages
          </Button>
        )}
        {!demoMode && pushSupported() && Notification.permission !== "granted" && n.permission !== "denied" && (
          <Button
            variant="secondary"
            className="mt-2"
            onClick={async () => {
              const r = await enablePush();
              set({ permission: r === "granted" ? "granted" : "denied" }, r === "granted" ? "Relances activées sur cet appareil." : "Refusé sur cet appareil.");
            }}
          >
            Recevoir les relances sur cet appareil
          </Button>
        )}
      </section>
      <fieldset disabled={off} className={cn("m-0 flex flex-col gap-6 border-0 p-0", off && "opacity-45")}>
        <section className="flex flex-col gap-2.5">
          <h2 className="libelle m-0">Scénario · séance à {formatTime(time)}</h2>
          {times.length > 1 && <Chips small label="Heure de séance" items={times.map((t) => ({ key: t, label: formatTime(t) }))} value={time} onChange={(t) => setPicked(t)} />}
          <Frise n={n} time={time} durationMin={durationMin} />
          <div className="flex flex-col">
            {sc.map((r, i) => {
              const off = offsetOf(r, durationMin);
              const at = minutesToTime(timeToMinutes(time) + off);
              const q = inQuietHours(at, n.quietFrom, n.quietTo);
              const rel = off === 0 ? "T" : `${off < 0 ? "T − " : "T + "}${formatDuration(Math.abs(off))}`;
              return (
                <div key={r.key} className="flex min-h-[60px] items-center gap-1.5 border-b border-bordure">
                  <button type="button" aria-pressed={r.enabled} aria-label={`${r.label}, ${formatTime(at)}`} onClick={() => setStep(r.key, { enabled: !r.enabled })} className="flex min-h-14 min-w-0 flex-1 items-center gap-2.5 text-left">
                    <span className={cn("tg", r.enabled && "on")} aria-hidden="true" />
                    <span className="flex min-w-0 flex-col">
                      <span className="text-[15px] font-semibold">
                        {i + 1}. {r.label}
                      </span>
                      <span className={cn("text-[13px]", r.enabled && q ? "text-tension" : "text-texte-2")}>
                        {rel}
                        {!r.enabled ? " · désactivée" : q ? ` · plage silencieuse${r.key === "rappel" ? " : envoyé la veille à 20 h" : ", pas envoyée"}` : ""}
                      </span>
                    </span>
                  </button>
                  <button type="button" className="chip w-11 p-0" aria-label={`${r.label} : 15 minutes plus tôt`} onClick={() => setStep(r.key, { offsetMin: shiftStep(r, -15, durationMin) })}>
                    −
                  </button>
                  <span className="affiche w-[62px] text-center text-xl">{formatTime(at)}</span>
                  <button type="button" className="chip w-11 p-0" aria-label={`${r.label} : 15 minutes plus tard`} onClick={() => setStep(r.key, { offsetMin: shiftStep(r, 15, durationMin) })}>
                    +
                  </button>
                </div>
              );
            })}
          </div>
          {overDailyMax(n) && (
            <span className="text-[13px] text-tension">
              {n.scenario.filter((r) => r.enabled).length} relances actives pour {n.maxPerDay} au maximum par jour : les dernières ne partiront pas.
            </span>
          )}
        </section>
        <div className="flex flex-col gap-2">
          <Chips
            label="Intensité"
            items={[
              { key: "legere", label: "Légère" },
              { key: "normale", label: "Normale" },
              { key: "insistante", label: "Insistante" },
            ]}
            value={intensity}
            onChange={(k) => k !== intensity && set({ intensity: k as NotificationSettings["intensity"], scenario: applyIntensity(n.scenario, k as NotificationSettings["intensity"]) })}
          />
          <span className="text-[13px] text-texte-2">
            {{ legere: "Rappel et bilan seulement.", normale: "Tout le scénario.", insistante: "Une relance de plus à T + 30 min.", perso: "Scénario personnalisé sur la frise." }[intensity]}
          </span>
        </div>
        <Stepper
          label="Fréquence maximale"
          value={`${n.maxPerDay} par jour`}
          size={28}
          minusLabel="Une de moins"
          plusLabel="Une de plus"
          onMinus={() => n.maxPerDay > 2 && set({ maxPerDay: n.maxPerDay - 1 })}
          onPlus={() => n.maxPerDay < 8 && set({ maxPerDay: n.maxPerDay + 1 })}
        />
        <div className="flex flex-col gap-2">
          <span className="libelle">Plage silencieuse</span>
          {(
            [
              ["De", "quietFrom"],
              ["À", "quietTo"],
            ] as const
          ).map(([l, k]) => (
            <div key={k} className="flex items-center gap-3">
              <span className="w-8 text-texte-2">{l}</span>
              <div className="flex-1">
                <Stepper value={formatTime(n[k])} size={28} minusLabel={`${l} : 30 minutes plus tôt`} plusLabel={`${l} : 30 minutes plus tard`} onMinus={() => set({ [k]: shift(n[k], -30) })} onPlus={() => set({ [k]: shift(n[k], 30) })} />
              </div>
            </div>
          ))}
          <span className="text-[13px] text-texte-2">Une relance qui tombe dedans ne part pas. Pour une séance du matin, le rappel part la veille à 20 h.</span>
        </div>
        <div className="flex flex-col gap-2">
          <span className="libelle">Jours sans notification</span>
          <div className="flex gap-1.5" role="group" aria-label="Jours sans notification">
            {(["L", "M", "M", "J", "V", "S", "D"] as const).map((l, d) => {
              const on = n.mutedWeekdays.includes(d as Weekday);
              return (
                <button
                  key={d}
                  type="button"
                  className="chip flex-1 p-0"
                  aria-pressed={on}
                  aria-label={capitalize(DAY_LONG[d]!)}
                  onClick={() => set({ mutedWeekdays: on ? n.mutedWeekdays.filter((x) => x !== d) : [...n.mutedWeekdays, d as Weekday] })}
                >
                  {l}
                </button>
              );
            })}
          </div>
          <span className="text-[13px] text-texte-2">
            {n.mutedWeekdays.length ? `Aucune relance le ${n.mutedWeekdays.slice().sort().map((d) => DAY_LONG[d]).join(", le ")}.` : "Aucun jour coupé."}
          </span>
        </div>
        <Chips
          label="Ton des notifications"
          items={[{ key: null, label: "Celui du coach" }, ...TONES.map(([k, l]) => ({ key: k, label: l }))]}
          value={n.tone}
          onChange={(v) => v !== n.tone && set({ tone: v })}
        />
        <section className="flex flex-col">
          <h2 className="libelle m-0">Bilans</h2>
          <Toggle label="Bilan de séance" sub="Après une séance confirmée ou en cours." on={n.sessionRecap} onToggle={() => set({ sessionRecap: !n.sessionRecap })} />
          <Toggle label="Bilan du dimanche" sub="Le dimanche à 19 h." on={n.sundayRecap} onToggle={() => set({ sundayRecap: !n.sundayRecap })} />
        </section>
      </fieldset>
      <section className="flex flex-col gap-2.5">
        <h2 className="libelle m-0">Test</h2>
        <div className="flex items-center gap-3 rounded-[22px] bg-surface-2 p-3.5">
          <Monogram size={40} />
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="text-[15px] font-semibold">Tu pars quand ?</span>
            <span className="text-sm text-texte/85">{testBody}</span>
          </span>
        </div>
        <Button
          variant="secondary"
          onClick={() => {
            if (n.permission === "denied") toast("Permission refusée : le test ne peut pas partir.");
            else if (!n.enabled) toast("Relances coupées. Rallume-les pour tester.");
            else useApp.setState({ banner: { title: "Tu pars quand ?", body: testBody, to: "none" } });
          }}
        >
          Envoyer un test
        </Button>
      </section>
    </div>
  );
}

function Verification() {
  const v = useApp((s) => s.verification);
  const gym = useApp((s) => s.profile.gym);
  const [hasCoords, setHasCoords] = useState(() => !!readGymCoords());
  const [busy, setBusy] = useState(false);

  const calibrateGym = async () => {
    setBusy(true);
    const res = await requestPosition();
    setBusy(false);
    if (!res.ok) {
      if (res.denied) {
        saved((s) => ({ verification: { ...s.verification, gps: false } }), "Localisation refusée : la vérification GPS se coupe, la validation manuelle reste.");
      } else {
        toast("Position indisponible pour l'instant.");
      }
      return;
    }
    saveGymCoords(res.coords);
    setHasCoords(true);
    toast(`Position de ${gym} enregistrée sur cet appareil.`);
  };

  return (
    <div className="flex flex-col gap-5">
      <Badge icon={ChevronDown} label="Optionnel · désactivé par défaut" tone="neutre" />
      <Toggle
        label="Preuve photo"
        sub="Facultatif : prise de vue ou import, associée à la séance. Une photo importée est signalée comme telle. Reste uniquement sur cet appareil."
        on={v.photo}
        onToggle={() => saved((s) => ({ verification: { ...s.verification, photo: !v.photo } }), v.photo ? "Preuve photo désactivée." : "Preuve photo activée.")}
      />
      <Toggle
        label="Présence GPS"
        sub={`Facultatif : position demandée une seule fois, quand tu touches « J'arrive à la salle », dans un rayon de 150 m autour de ${gym}. Hors zone, la séance reste validable sans preuve GPS.`}
        on={v.gps}
        onToggle={() => saved((s) => ({ verification: { ...s.verification, gps: !v.gps } }), v.gps ? "Présence GPS désactivée." : "Présence GPS activée.")}
      />
      {v.gps && (
        <div className="flex flex-col gap-2.5 rounded-carte bg-surface-1 p-4">
          <span className="libelle">Position de ta salle · appareil uniquement</span>
          <span className="text-sm text-texte-2">
            {hasCoords ? `Position de ${gym} enregistrée sur cet appareil.` : `Enregistre la position quand tu es à ${gym} pour activer le rayon de 150 m.`}
          </span>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" disabled={busy} onClick={() => void calibrateGym()}>
              {busy ? "Localisation…" : hasCoords ? "Mettre à jour la position" : "Enregistrer ma position actuelle"}
            </Button>
            {hasCoords && (
              <Button
                variant="tertiary"
                size="sm"
                onClick={() => {
                  clearGymCoords();
                  setHasCoords(false);
                  toast("Position de la salle effacée de cet appareil.");
                }}
              >
                Effacer
              </Button>
            )}
          </div>
        </div>
      )}
      <div className="flex flex-col gap-2 rounded-carte bg-surface-1 p-4">
        <span className="libelle">Limites, sans détour</span>
        <span className="affiche text-2xl">Le GPS prouve que tu étais près de la salle, pas que tu t'es entraîné.</span>
        <span className="text-[13px] text-texte-2">
          Ta position exacte ne quitte jamais cet appareil et ne part jamais au modèle d'IA. Seul le résultat « à la salle : oui ou non » est gardé. Localisation refusée : la vérification GPS se coupe, la validation manuelle reste.
        </span>
      </div>
    </div>
  );
}

/** Formulaire de pause : motif, début et reprise (onglet Paramètres et feuille ouverte par le coach). */
export function PauseForm() {
  const now = useApp((s) => s.now);
  const paused = useApp((s) => !!s.pause);
  const today = instantDate(now);
  const [motive, setMotive] = useState<(typeof PAUSE_MOTIVES)[number] | null>(null);
  const [wait, setWait] = useState(0);
  const [days, setDays] = useState(14);
  const health = motive === "Blessure" || motive === "Maladie";
  const from = addDays(today, wait);
  return (
    <div className="flex flex-col gap-5">
      <p className="m-0 text-texte-2">
        Séances et relances suspendues. Les semaines en pause ne comptent ni dans l'assiduité ni dans la série. Je t'écris une seule fois : la veille de la reprise.
      </p>
      <Chips label="Motif" items={PAUSE_MOTIVES.map((m) => ({ key: m, label: m }))} value={motive ?? undefined} onChange={setMotive} />
      {!paused && (
        <Stepper
          label="Début"
          value={wait ? capitalize(formatDate(from)) : "Aujourd'hui"}
          size={28}
          minusLabel="Commencer un jour plus tôt"
          plusLabel="Commencer un jour plus tard"
          onMinus={() => setWait(Math.max(0, wait - 1))}
          onPlus={() => setWait(Math.min(90, wait + 1))}
        />
      )}
      <Stepper
        label="Reprise"
        value={capitalize(formatDate(addDays(from, days)))}
        size={28}
        minusLabel="Un jour plus tôt"
        plusLabel="Un jour plus tard"
        onMinus={() => setDays(Math.max(1, days - 1))}
        onPlus={() => setDays(Math.min(60, days + 1))}
      />
      <span className="-mt-3 text-[13px] text-texte-2">
        {days} jour{days > 1 ? "s" : ""} de pause
      </span>
      {health && <Note>Santé d'abord. Repos, et un professionnel de santé si ça dure. Je ne te pousserai pas.</Note>}
      <Button disabled={!motive} onClick={() => motive && setPause(motive, from, addDays(from, days - 1))}>
        {wait ? "Prévoir la pause" : "Mettre en pause"}
      </Button>
    </div>
  );
}

function PauseSection() {
  const pause = useApp((s) => s.pause);
  const pauses = useApp((s) => s.pauses);
  const now = useApp((s) => s.now);
  const planned = plannedPauses(pauses, instantDate(now));
  return (
    <div className="flex flex-col gap-6">
      {pause && (
        <div className="flex flex-col gap-4 rounded-carte border border-tension bg-surface-1 p-4">
          <Badge icon={Pause} label="En pause" tone="tension" />
          <span className="affiche text-[40px]">Jusqu'au {formatDate(pause.until)}</span>
          <span className="text-texte-2">Motif : {pause.motive.toLowerCase()}. Je t'écris la veille de la reprise, pas avant.</span>
          <Button onClick={resumeNow}>Reprendre maintenant</Button>
        </div>
      )}
      {planned.map((p) => (
        <div key={p.from} className="flex flex-col gap-3 rounded-carte border border-contour bg-surface-1 p-4">
          <Badge icon={Pause} label="Pause prévue" tone="neutre" />
          <span className="affiche text-[30px]">
            {capitalize(formatDate(p.from))} – {formatDate(p.to)}
          </span>
          <span className="text-texte-2">
            Motif : {p.motive.toLowerCase()}. Reprise le {endDot(formatDate(resumeDay(p)))}
          </span>
          <Button variant="secondary" onClick={() => cancelPause(p.from)}>
            Annuler cette pause
          </Button>
        </div>
      ))}
      {!pause && <PauseForm />}
    </div>
  );
}

function Confidentialite() {
  const v = useApp((s) => s.verification);
  const photos = usePhotos() ?? [];
  useEffect(() => void loadPhotos(), []);
  const [exp, setExp] = useState<"idle" | "busy" | ReturnType<typeof exportData>>("idle");
  // Le fichier préparé vit en mémoire : libéré quand un autre le remplace ou qu'on quitte l'écran.
  useEffect(
    () => () => {
      if (typeof exp === "object") URL.revokeObjectURL(exp.url);
    },
    [exp],
  );
  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-0.5">
        <h2 className="libelle m-0">Ce que je garde, et combien de temps</h2>
        <Rows
          rows={[
            { k: "Séances et excuses", v: "Tant que le compte existe." },
            { k: "Conversations avec le coach", v: "12 mois, puis effacées." },
            { k: "Mémoire du coach", v: "Tant que le compte existe. Tu la corriges quand tu veux." },
            { k: "Photos de séance (optionnel)", v: v.photoRetention === "30" ? "Sur cet appareil, supprimées après 30 jours." : "Jamais conservées." },
            { k: "Poids et mensurations (optionnel)", v: "Sur ton compte, tant qu'il existe. Jamais envoyés à l'IA." },
            { k: "Photos du physique (optionnel)", v: "Sur cet appareil seulement, jusqu'à ce que tu les effaces. Ni serveur, ni IA." },
            { k: "Position (optionnel)", v: "Jamais envoyée ni stockée en base. Seul le résultat « à la salle : oui ou non » est gardé." },
          ]}
        />
      </section>
      <Chips
        label="Photos de séance"
        items={[
          { key: "30", label: "30 jours" },
          { key: "jamais", label: "Jamais conservées" },
        ]}
        value={v.photoRetention}
        onChange={(k) => {
          if (k === v.photoRetention) return;
          if (k === "jamais") void clearLocalPhotos();
          saved((s) => ({ verification: { ...s.verification, photoRetention: k as "30" | "jamais" } }));
        }}
      />
      {photos.length > 0 && (
        <div className="flex flex-col gap-2">
          <span className="text-sm text-texte-2">Les photos du physique restent ici après une déconnexion. L'app ne les montre qu'avec ton compte.</span>
          <Button
            variant="secondary"
            onClick={() =>
              askConfirm({
                title: "Effacer tes photos du physique ?",
                body: "Elles n'existent que sur cet appareil. Pas de retour possible.",
                okLabel: "Tout effacer",
                danger: true,
                onOk: () => void erasePhotos().then(() => toast("Photos effacées de cet appareil.")),
              })
            }
          >
            Effacer les photos du physique · {photos.length}
          </Button>
        </div>
      )}
      <section className="flex flex-col gap-2">
        <h2 className="libelle m-0">Export</h2>
        <span className="text-sm text-texte-2">Un fichier avec toutes tes données : séances, excuses, conversations, mémoire, mesures, réglages. Les photos du physique n'y sont pas : elles restent sur cet appareil.</span>
        {exp === "idle" && (
          <Button
            variant="secondary"
            onClick={() => {
              setExp("busy");
              setTimeout(() => setExp(exportData()), 1200);
            }}
          >
            Exporter mes données
          </Button>
        )}
        {exp === "busy" && (
          <Button variant="secondary" disabled aria-label="Préparation de l'export">
            Préparation de l'export
          </Button>
        )}
        {typeof exp === "object" && (
          <div className="flex flex-col gap-2">
            <span className="text-sm">
              {exp.name} · {exp.size} · prêt
            </span>
            <a className="btn btn-p" href={exp.url} download={exp.name} onClick={() => toast("Fichier téléchargé. Toutes tes données, en clair.")}>
              Télécharger le fichier
            </a>
          </div>
        )}
      </section>
      <section className="flex flex-col gap-2">
        <h2 className="libelle m-0">Suppression</h2>
        <span className="text-sm text-texte-2">Tout part : séances, excuses, conversations, mémoire, mesures et photos. Pas de retour possible.</span>
        <DeleteButton label="Supprimer mon compte" />
      </section>
    </div>
  );
}

function Ia() {
  const cond = useApp((s) => s.conditions);
  const [live, setLive] = useState<{ used: number; limit: number } | null>(null);
  useEffect(() => {
    if (demoMode) return;
    let alive = true;
    void fetchAiUsage().then((res) => {
      if (alive && res) setLive(res);
    });
    return () => {
      alive = false;
    };
  }, []);
  const st = iaStatus(cond);
  const used = cond.limit ? aiUsage.limit : aiUsage.used;
  const pct = live ? Math.min(100, Math.round((live.used / Math.max(1, live.limit)) * 100)) : 0;
  return (
    <div className="flex flex-col gap-5">
      <Badge icon={st.icon} label={st.label} tone={st.tone} />
      <p className="m-0 text-texte-2">{st.sub}</p>
      {demoMode ? (
        <>
          <Rows
            rows={[
              { k: "Modèle utilisé", v: aiUsage.model },
              { k: "Messages ce mois-ci", v: `${used.toLocaleString("fr-FR")} sur ${aiUsage.limit.toLocaleString("fr-FR")}` },
              { k: "Répliques de secours", v: "Prêtes" },
            ]}
          />
          <div className="h-2 overflow-hidden rounded bg-surface-2" role="img" aria-label={`${Math.round((used / aiUsage.limit) * 100)} % du quota utilisé`}>
            <div className={cn("h-2", cond.limit ? "bg-tension" : "bg-accent")} style={{ width: `${Math.round((used / aiUsage.limit) * 100)}%` }} />
          </div>
        </>
      ) : (
        <>
          <Rows
            rows={[
              { k: "Modèle utilisé", v: (import.meta.env.VITE_AI_MODEL_LABEL as string | undefined) ?? "GLM 5.3 · NanoGPT" },
              {
                k: live ? "Messages aujourd'hui" : "Consommation",
                v: live ? `${live.used.toLocaleString("fr-FR")} sur ${live.limit.toLocaleString("fr-FR")}` : "Dans ton abonnement NanoGPT",
              },
              { k: "Répliques de secours", v: "Prêtes" },
            ]}
          />
          {live && (
            <div className="h-2 overflow-hidden rounded bg-surface-2" role="img" aria-label={`${pct} % du quota du jour utilisé`}>
              <div className={cn("h-2", pct >= 90 ? "bg-tension" : "bg-accent")} style={{ width: `${pct}%` }} />
            </div>
          )}
        </>
      )}
      <Note>Aucune clé d'accès ne s'affiche ici : elle reste sur le serveur. Séances, planning et relances marchent sans l'IA.</Note>
    </div>
  );
}

function Compte() {
  const email = useApp((s) => s.profile.email);
  const navigate = useNavigate();
  return (
    <div className="flex flex-col gap-5">
      <Rows
        rows={[
          { k: "E-mail", v: email },
          { k: "Connexion", v: "Code à 6 chiffres" },
          { k: "Version", v: VERSION },
        ]}
      />
      <Button
        variant="secondary"
        onClick={() =>
          askConfirm({
            title: "Te déconnecter ?",
            body: "Tes données restent. Pour revenir : ton e-mail, puis un code à 6 chiffres.",
            okLabel: "Me déconnecter",
            onOk: () => {
              logout();
              navigate("/parametres");
            },
          })
        }
      >
        Me déconnecter
      </Button>
      <DeleteButton />
    </div>
  );
}
