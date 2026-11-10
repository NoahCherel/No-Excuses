import { X } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { demoMode, leaveDemo, supabaseConfigured } from "@/api/mode";
import { instantTime } from "@/domain/dates";
import { formatTime } from "@/domain/format";
import { STATUS_ORDER, statusMeta } from "@/domain/status";
import { currentSession } from "@/domain/today";
import { toast, useApp } from "@/store/app";
import {
  conditionOn,
  DEMO_TIMES,
  demoCondition,
  demoInterp,
  demoSituation,
  demoStatus,
  demoTime,
  preset,
  resetAll,
  type Condition,
  type Situation,
} from "@/store/demo";
import { demoScreens } from "./screens";

/** Le panneau n'apparaît qu'en démo (?demo=1, ou sans compte Supabase configuré). */
export function demoEnabled(): boolean {
  return demoMode;
}

/** Pastille discrète en haut de l'écran : heure simulée, et accès au panneau. */
export function DemoPill() {
  const now = useApp((s) => s.now);
  return (
    <button
      type="button"
      aria-label="Panneau de démo"
      onClick={() => useApp.setState({ demoOpen: true })}
      className="fixed top-[max(4px,env(safe-area-inset-top))] left-1/2 z-[70] flex h-11 -translate-x-1/2 items-center px-2 lg:left-[calc(50%+120px)]"
    >
      <span className="flex h-[26px] items-center gap-1.5 rounded-full border border-bordure bg-surface-2 px-3 text-xs font-semibold text-texte-2">
        <span className="size-1.5 rounded-full bg-accent" aria-hidden="true" />
        <span>Démo · {formatTime(instantTime(now))}</span>
      </span>
    </button>
  );
}

function Group({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <span className="libelle">{label}</span>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

function Chip({ label, on, run }: { label: string; on?: boolean; run: () => void }) {
  return (
    <button type="button" className="chip" aria-pressed={!!on} onClick={run}>
      {label}
    </button>
  );
}

const PARCOURS: [number, string][] = [
  [1, "1 · Premier lancement"],
  [2, "2 · Séance tenue"],
  [3, "3 · Report"],
  [4, "4 · Silence"],
  [5, "5 · Malade"],
  [6, "6 · Planning"],
];

const SITUATIONS: [Situation, string][] = [
  ["repos", "Jour de repos"],
  ["objectif", "Objectif atteint"],
  ["compromise", "Semaine compromise"],
  ["pause", "Mode pause"],
  ["premier", "Premier jour"],
  ["sansprog", "Sans programme"],
];

const CONDITIONS: [Condition, string][] = [
  ["ia", "IA indisponible"],
  ["offline", "Hors ligne"],
  ["notifOff", "Notifications refusées"],
  ["expired", "Session expirée"],
  ["limit", "Limite d'usage"],
  ["update", "Mise à jour"],
  ["loading", "Chargement"],
  ["error", "Erreur"],
];

export function DemoPanel() {
  const open = useApp((s) => s.demoOpen);
  const state = useApp();
  const navigate = useNavigate();
  if (!open) return null;
  const close = () => useApp.setState({ demoOpen: false });
  const go = (path: string) => {
    close();
    navigate(path);
  };
  const guide = (m: string) => toast(m, false, 9000);
  const cur = currentSession(state.sessions, state.now.slice(0, 10));
  const time = instantTime(state.now);

  const parcours = (k: number) => {
    if (k === 1) return go("/entree/installation");
    if (k === 2) {
      preset({}, { now: "2026-11-09T18:00" });
      go("/verrouille");
      guide("Parcours 2 : touche la relance de 18 h, puis « J'y vais ».");
    }
    if (k === 3) {
      preset();
      go("/");
      guide("Parcours 3 : « Je reporte », « Demain 19 h 30 », Fatigue.");
    }
    if (k === 4) {
      preset({}, { now: "2026-11-09T20:35" });
      go("/verrouille");
      guide("Parcours 4 : ne réponds pas. Dans la démo, passe à 21 h 05, puis au lendemain 9 h.");
    }
    if (k === 5) {
      preset({ coachDraft: "Je suis malade" });
      go("/coach");
      guide("Parcours 5 : envoie le message déjà écrit.");
    }
    if (k === 6) {
      preset();
      go("/seances");
      guide("Parcours 6 : touche lundi, « Déplacer », « Toutes les suivantes », mardi.");
    }
  };

  return (
    <div role="dialog" aria-modal="true" aria-label="Panneau de démo" className="anim-in scroll fixed inset-0 z-[65] overflow-y-auto bg-fond">
      <div className="mx-auto flex max-w-[640px] flex-col gap-[18px] px-5 pt-14 pb-[34px]">
        <div className="flex items-center justify-between">
          <h2 className="affiche m-0 text-[28px]">Panneau de démo</h2>
          <button type="button" aria-label="Fermer le panneau" onClick={close} className="flex size-11 items-center justify-center rounded-full border border-contour">
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <Group label="Parcours de bout en bout">
          {PARCOURS.map(([k, l]) => (
            <Chip key={k} label={l} run={() => parcours(k)} />
          ))}
        </Group>
        <Group label="Heure simulée">
          {DEMO_TIMES.map(([t, l]) => (
            <Chip key={t} label={l} on={time === t} run={() => demoTime(t)} />
          ))}
          <Chip label="Lendemain 9 h" run={() => demoTime("next")} />
        </Group>
        <Group label="Séance du jour">
          {STATUS_ORDER.map((k) => (
            <Chip
              key={k}
              label={statusMeta(k).label}
              on={!!cur && cur.status === k && !state.pause && !state.firstDay}
              run={() => {
                demoStatus(k);
                go("/");
              }}
            />
          ))}
        </Group>
        <Group label="Situation">
          {SITUATIONS.map(([k, l]) => (
            <Chip
              key={k}
              label={l}
              run={() => {
                demoSituation(k);
                go(k === "sansprog" ? "/seances" : "/");
              }}
            />
          ))}
        </Group>
        <Group label="Conditions">
          {CONDITIONS.map(([k, l]) => (
            <Chip key={k} label={l} on={conditionOn(k, state)} run={() => demoCondition(k)} />
          ))}
        </Group>
        <Group label="Écrans hors navigation">
          <Chip label="Interpellation · avant" run={() => (demoInterp("avant"), go("/interpellation"))} />
          <Chip label="Interpellation · commencée" run={() => (demoInterp("commencee"), go("/interpellation"))} />
          <Chip label="Interpellation · bilan" run={() => (demoInterp("bilan"), go("/interpellation"))} />
          <Chip label="Interpellation · déjà traitée" run={() => (demoInterp("traitee"), go("/interpellation"))} />
          <Chip label="Écran verrouillé" run={() => go("/verrouille")} />
          {demoScreens.map((d) => (
            <Chip key={d.label} label={d.label} run={() => go(d.prepare())} />
          ))}
        </Group>
        {supabaseConfigured && (
          <Button variant="tertiary" onClick={leaveDemo}>
            Quitter la démo et revenir à mon compte
          </Button>
        )}
        <p className="m-0 text-[13px] text-texte-2">IA indisponible : les répliques de secours prennent le relais. Sur l'accueil, rien ne change, c'est voulu.</p>
        <Button
          variant="secondary"
          onClick={() => {
            resetAll();
            navigate("/");
          }}
        >
          Remise à zéro · lun. 9 nov., 18 h 12
        </Button>
      </div>
    </div>
  );
}
