import { Pause, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Motion } from "@/api/motions";
import type { Joint } from "@/data/anatomy";
import { cn } from "@/lib/utils";
import { useApp } from "@/store/app";
import { thumbUrl } from "./3d/files";
import type { Angle, ExercisePlayer, JointTag, Layer } from "./3d/player";
import { useSex } from "./useSex";

/**
 * La scène 3D : le mouvement qui tourne, à faire pivoter au doigt. L'image fixe reste dessous le temps que tout arrive, et
 * à la place si la 3D n'est pas possible (pas de réseau au premier passage, vieux téléphone). Le moteur n'est chargé qu'ici.
 */

const reduced = () => typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
const hasGL = () => {
  try {
    return typeof WebGL2RenderingContext !== "undefined";
  } catch {
    return false;
  }
};

export interface StageProps {
  motion: string;
  data: Motion | null | undefined;
  /** Dit au lecteur d'écran ce qu'on voit. */
  label: string;
  layer?: Layer;
  /** Numéro du muscle mis en avant, 0 pour tous. */
  muscle?: number;
  angle?: Angle;
  speed?: number;
  mistake?: { id: string; region: string } | null;
  /** L'erreur, ou le bon geste vu du même endroit. */
  wrong?: boolean;
  /** Montré quand ni la 3D ni son image ne sont là (hors ligne, jamais ouvert). */
  fallback?: React.ReactNode;
  /** Réglages de l'animation : seulement quand elle tourne. */
  controls?: React.ReactNode;
  className?: string;
  children?: React.ReactNode;
}

export function Stage({ motion, data, label, layer = "muscles", muscle = 0, angle = "auto", speed = 1, mistake = null, wrong = true, fallback, controls, className, children }: StageProps) {
  const sex = useSex();
  const canvas = useRef<HTMLCanvasElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const tags = useRef<Partial<Record<Joint, HTMLSpanElement | null>>>({});
  const [player, setPlayer] = useState<ExercisePlayer | null>(null);
  const [ready, setReady] = useState<string | null>(null);
  const [state, setState] = useState<"attente" | "ok" | "absent">(hasGL() ? "attente" : "absent");
  const [playing, setPlaying] = useState(false);
  const key = `${motion} ${sex}`;
  const [blank, setBlank] = useState<string | null>(null);
  const [tries, setTries] = useState(0);

  // Le moteur, une fois pour toutes : changer d'exercice ne le recrée pas.
  useEffect(() => {
    if (!hasGL() || !canvas.current) return;
    let made: ExercisePlayer | null = null;
    let on = true;
    void import("./3d/player").then(
      ({ ExercisePlayer }) => {
        if (!on || !canvas.current) return;
        const css = getComputedStyle(document.documentElement);
        const color = (name: string) => css.getPropertyValue(name).trim();
        try {
          made = new ExercisePlayer(canvas.current, {
            palette: { main: color("--muscle"), help: color("--muscle-aide"), good: color("--accent"), bad: color("--tension"), joint: color("--accent") },
            quiet: reduced(),
            onPlaying: setPlaying,
            onFrame: (frame, frames) => {
              if (bar.current) bar.current.style.transform = `scaleX(${frames ? frame / frames : 0})`;
            },
            onJoints: (list) => place(tags.current, list),
          });
          setPlayer(made);
        } catch {
          setState("absent");
        }
      },
      () => on && setState("absent"),
    );
    return () => {
      on = false;
      made?.dispose();
    };
  }, []);

  useEffect(() => {
    if (!player || !data) return;
    let on = true;
    setState("attente");
    player.load(motion, sex, data.muscles.map((m) => m.share), data.joints.map((j) => j.id), data.side).then(
      (shown) => {
        if (!on || !shown) return;
        setReady(key);
        setState("ok");
      },
      (e: unknown) => {
        if (!on || (e instanceof DOMException && e.name === "AbortError")) return;
        setState("absent");
      },
    );
    return () => {
      on = false;
    };
  }, [player, data, motion, sex, key, tries]);

  // Le réseau revient : on réessaie tout seul.
  const missing = !!player && state === "absent";
  useEffect(() => {
    if (!missing) return;
    const again = () => {
      setBlank(null);
      setTries((n) => n + 1);
    };
    window.addEventListener("online", again);
    return () => window.removeEventListener("online", again);
  }, [missing]);

  const on = ready === key;
  useEffect(() => {
    if (player) player.speed = speed;
  }, [player, speed]);
  useEffect(() => {
    if (on) player?.show(layer);
  }, [player, on, layer]);
  useEffect(() => {
    if (on) player?.select(muscle);
  }, [player, on, muscle]);
  useEffect(() => {
    if (on) player?.look3d(angle);
  }, [player, on, angle]);
  const [id, region] = [mistake?.id, mistake?.region];
  useEffect(() => {
    if (on) player?.compare(id && region ? { id, region } : null, wrong);
  }, [player, on, id, region, wrong]);

  // Hors de l'écran, sous une feuille, ou app en arrière-plan : plus rien ne tourne.
  const sheet = useApp((s) => !!s.sheet);
  useEffect(() => {
    if (!player || !canvas.current) return;
    let away = sheet && !canvas.current.closest("[role=dialog]");
    if (away) return player.sleep(true);
    const update = () => player.sleep(away || document.hidden);
    const seen = new IntersectionObserver(([e]) => {
      away = !e!.isIntersecting;
      update();
    });
    seen.observe(canvas.current);
    document.addEventListener("visibilitychange", update);
    return () => {
      seen.disconnect();
      document.removeEventListener("visibilitychange", update);
    };
  }, [player, sheet]);

  return (
    <div className={cn("scene relative flex-none overflow-hidden rounded-carte", className)}>
      <img
        src={thumbUrl(motion, sex)}
        alt={state === "absent" ? label : ""}
        className={cn("absolute inset-0 h-full w-full object-contain p-3 transition-opacity duration-200", on && "opacity-0")}
        style={blank === key ? { visibility: "hidden" } : undefined}
        onError={() => setBlank(key)}
      />
      {/* Toujours là, même vide : le moteur garde ce canvas d'un exercice à l'autre. */}
      {hasGL() && (
        <canvas
          ref={canvas}
          role="img"
          aria-label={label}
          aria-hidden={state === "absent" || undefined}
          className={cn("absolute inset-0 h-full w-full transition-opacity duration-200", !on && "opacity-0")}
        />
      )}
      <div className="pointer-events-none absolute inset-0" aria-hidden="true">
        {data?.joints.map((j) => (
          <span
            key={j.id}
            ref={(el) => {
              tags.current[j.id] = el;
            }}
            hidden
            className="affiche absolute top-0 left-0 rounded-full bg-fond/85 px-2 py-0.5 text-[15px] text-texte"
          />
        ))}
      </div>
      {on && (
        <button
          type="button"
          className="absolute bottom-2 left-2 flex size-11 items-center justify-center rounded-full bg-fond/70"
          aria-label={playing ? "Mettre la démonstration en pause" : "Lancer la démonstration"}
          onClick={() => (playing ? player?.pause() : player?.play())}
        >
          {playing ? <Pause size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}
        </button>
      )}
      {state === "absent" && blank === key && <div className="absolute inset-0 flex items-center justify-center pt-8">{fallback}</div>}
      {on && controls}
      {children}
      {on && (
        <div className="absolute inset-x-0 bottom-0 h-[3px] bg-bordure" aria-hidden="true">
          <div ref={bar} className="h-full w-full origin-left bg-accent" style={{ transform: "scaleX(0)" }} />
        </div>
      )}
      {state === "absent" && hasGL() && (
        <p role="status" className="absolute top-2 left-1/2 m-0 w-max max-w-[calc(100%-1rem)] -translate-x-1/2 rounded-full bg-fond/85 px-3 py-1 text-center text-[13px] text-texte-2">
          Première ouverture : il faut du réseau.
        </p>
      )}
    </div>
  );
}

/** Place les angles à côté de leur articulation, trente fois par seconde : sans passer par React. */
function place(spans: Partial<Record<Joint, HTMLSpanElement | null>>, list: JointTag[]) {
  const shown = new Set<string>();
  // De haut en bas, chacun au moins 22 px sous le précédent du même côté.
  const last = { left: -Infinity, right: -Infinity };
  for (const t of [...list].sort((a, b) => a.y - b.y)) {
    const el = spans[t.id];
    if (!el) continue;
    shown.add(t.id);
    const width = el.parentElement?.clientWidth ?? 0;
    const side = t.x > width / 2 ? "right" : "left";
    const y = Math.max(t.y - 12, last[side] + 24);
    last[side] = y;
    el.hidden = false;
    el.textContent = `${Math.round(t.angle)}°`;
    const w = el.offsetWidth;
    const x = side === "right" ? Math.min(t.x + 16, width - w - 4) : Math.max(t.x - 16 - w, 4);
    el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
  }
  for (const [id, el] of Object.entries(spans)) if (el && !shown.has(id)) el.hidden = true;
}
