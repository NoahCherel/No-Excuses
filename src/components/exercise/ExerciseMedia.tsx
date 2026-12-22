import { useMemo } from "react";
import type { Exercise } from "@/domain/types";
import { BODY, FIG, FIGDEF, JN, ZONE, type FigDef } from "./figures";

/**
 * Illustration d'un exercice. Aujourd'hui un pictogramme SVG animé ; demain une photo, une vidéo ou un GIF
 * sous licence (`exercise.media`), sans toucher aux écrans qui l'utilisent.
 */

type Pose = Record<string, [number, number]>;

function pose(str: string): Pose {
  const o: Pose = {};
  str.split(" ").forEach((q, i) => {
    if (q === "-") return;
    const [x, y] = q.split(",").map(Number) as [number, number];
    o[JN[i]!] = [x, y];
  });
  return o;
}

const circ = (x: number, y: number, r: number) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
const line = (q: Pose, keys: string[]) => (keys.every((k) => q[k]) ? "M" + keys.map((k) => q[k]!.join(" ")).join("L") : "M0 0");

function gear(f: FigDef, q: Pose) {
  let d = "";
  for (const c of f.c ?? []) d += `M${c[0]} ${c[1]}L${q[c[2] as string]!.join(" ")}`;
  for (const g of f.g ?? []) {
    const p = q[g[0] as string]!;
    d += circ(p[0], p[1], g[1] as number);
  }
  return d || "M0 0";
}

interface Built {
  props: string[];
  parts: { key: string; a: string; b: string; tone: "T" | "A" | "L"; faint?: boolean }[];
  head: { a: [number, number]; b: [number, number] };
  gear: { a: string; b: string };
  zone: "T" | "A" | "L" | "X";
  dur: number;
}

function build(e: Pick<Exercise, "id" | "muscle">): Built {
  const zone = ZONE[e.muscle] ?? "X";
  const f = FIG[e.id] ?? FIG[FIGDEF[zone]]!;
  const A = pose(f.a);
  const B = pose(f.b);
  const part = (key: string, keys: string[], tone: "T" | "A" | "L", faint?: boolean) => ({ key, a: line(A, keys), b: line(B, keys), tone, faint });
  return {
    props: [...(f.p ?? []).map((l) => `M${l[0]} ${l[1]}L${l[2]} ${l[3]}`), ...(f.o ?? []).map((o) => circ(o[0]!, o[1]!, o[2]!))],
    parts: [
      part("leg2", ["P", "K2", "F2"], "L", true),
      part("arm2", ["S", "E2", "W2"], "A", true),
      part("leg", ["P", "K", "F"], "L"),
      ...(A.T ? [part("foot", ["F", "T"], "L")] : []),
      part("torso", ["S", "P"], "T"),
      part("arm", ["S", "E", "W"], "A"),
    ],
    head: { a: A.H!, b: B.H! },
    gear: { a: gear(f, A), b: gear(f, B) },
    zone,
    dur: f.d ?? 2.6,
  };
}

const prefersReduced = () => typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** Le muscle travaillé est dessiné en vert, le reste du corps en blanc. */
const strokeOf = (zone: Built["zone"], tone: "T" | "A" | "L") => (zone === "X" || zone === tone ? "var(--accent)" : "var(--texte)");

export function ExerciseMedia({
  exercise,
  width = 56,
  animated = false,
  label,
}: {
  exercise: Pick<Exercise, "id" | "muscle" | "name"> & { media?: Exercise["media"] };
  width?: number;
  animated?: boolean;
  label?: string;
}) {
  const b = useMemo(() => build(exercise), [exercise]);
  if (exercise.media?.src && exercise.media.kind !== "illustration") {
    return <img src={exercise.media.src} alt={label ?? ""} width={width} className="rounded-xl bg-surface-2" />;
  }
  const anim = animated && !prefersReduced();
  const spline = { calcMode: "spline", keyTimes: "0;0.42;0.58;1", keySplines: "0.4 0 0.2 1;0 0 1 1;0.4 0 0.2 1", repeatCount: "indefinite", dur: `${b.dur}s` };
  const vals = (a: string, z: string) => [a, z, z, a].join(";");
  return (
    <span aria-hidden={label ? undefined : true} className="flex flex-none rounded-xl bg-surface-2 p-0.5">
      <svg width={width} height={(width * 100) / 120} viewBox="0 0 120 100" role={label ? "img" : undefined} aria-label={label}>
        {b.props.map((d, i) => (
          <path key={i} d={d} fill="none" stroke="var(--contour)" strokeWidth={5} strokeLinecap="round" />
        ))}
        {b.parts.map((p) => (
          <path
            key={p.key}
            d={anim ? p.a : p.b}
            fill="none"
            stroke={strokeOf(b.zone, p.tone)}
            strokeWidth={9}
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity={p.faint ? 0.42 : 1}
          >
            {anim && <animate attributeName="d" values={vals(p.a, p.b)} {...spline} />}
          </path>
        ))}
        <circle cx={anim ? b.head.a[0] : b.head.b[0]} cy={anim ? b.head.a[1] : b.head.b[1]} r={7} fill="var(--texte)">
          {anim && <animate attributeName="cx" values={vals(String(b.head.a[0]), String(b.head.b[0]))} {...spline} />}
          {anim && <animate attributeName="cy" values={vals(String(b.head.a[1]), String(b.head.b[1]))} {...spline} />}
        </circle>
        <path d={anim ? b.gear.a : b.gear.b} fill="var(--texte-2)" stroke="var(--texte-2)" strokeWidth={3} strokeLinecap="round">
          {anim && <animate attributeName="d" values={vals(b.gear.a, b.gear.b)} {...spline} />}
        </path>
      </svg>
    </span>
  );
}

/**
 * Carte du corps : face à gauche, dos à droite. Soit l'intensité par muscle (séries comptées),
 * soit un exercice (muscle principal plein, secondaires atténués).
 */
export function BodyMap({
  counts,
  main,
  secondary = [],
  label,
  width = 156,
}: {
  counts?: Record<string, number>;
  main?: string;
  secondary?: string[];
  label: string;
  width?: number;
}) {
  const fill = (m: string) => {
    if (!m) return "var(--bordure)";
    if (counts) {
      const n = counts[m] ?? 0;
      return n >= 9 ? "var(--accent)" : n >= 4 ? "color-mix(in srgb, var(--accent) 60%, transparent)" : n > 0 ? "color-mix(in srgb, var(--accent) 30%, transparent)" : "var(--bordure)";
    }
    if (main === "Cardio" || m === main) return m === main ? "var(--accent)" : "color-mix(in srgb, var(--accent) 38%, transparent)";
    return secondary.includes(m) ? "color-mix(in srgb, var(--accent) 38%, transparent)" : "var(--bordure)";
  };
  return (
    <div className="flex flex-none flex-col gap-0.5">
      <svg width={width} height={(width * 110) / 120} viewBox="0 0 120 110" role="img" aria-label={label}>
        {BODY.map((z, i) => (
          <rect key={i} x={z[1]} y={z[2]} width={z[3]} height={z[4]} rx={z[5]} style={{ fill: fill(z[0]) }} />
        ))}
      </svg>
      <div className="flex justify-around text-xs text-texte-2" aria-hidden="true">
        <span>Face</span>
        <span>Dos</span>
      </div>
    </div>
  );
}
