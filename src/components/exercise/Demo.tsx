import { RotateCw } from "lucide-react";
import { useId, useState } from "react";
import type { Motion, Role } from "@/api/motions";
import type { Exercise } from "@/domain/types";
import { cn } from "@/lib/utils";
import { BodyMap } from "./BodyMap";
import { ExerciseMedia } from "./ExerciseMedia";
import { Stage } from "./Stage";
import { useMotion } from "./useMotion";

/**
 * Démonstration complète d'un exercice, sur sa fiche : le mouvement en 3D, puis trois façons de le lire.
 * Muscles : ce qui travaille, un par un. Articulations : ce qui bouge, et de combien. Erreurs : le mauvais geste, puis le bon.
 */

type Tab = "muscles" | "articulations" | "erreurs";
const TABS: { key: Tab; label: string }[] = [
  { key: "muscles", label: "Muscles" },
  { key: "articulations", label: "Articulations" },
  { key: "erreurs", label: "Erreurs" },
];
const ANGLES = [
  { key: "auto", label: "Vue libre" },
  { key: "face", label: "Face" },
  { key: "profil", label: "Profil" },
  { key: "dos", label: "Dos" },
] as const;
const ROLES: Record<Role, string> = { principal: "Fait le travail", aide: "Aide", stabilise: "Tient la position" };

export function Demo({ exercise }: { exercise: Exercise }) {
  const data = useMotion(exercise.motion);
  const [tab, setTab] = useState<Tab>("muscles");
  const [muscle, setMuscle] = useState(0);
  const [angle, setAngle] = useState(0);
  const [slow, setSlow] = useState(false);
  const [picked, setPicked] = useState(0);
  const [wrong, setWrong] = useState(true);
  const panel = useId();

  if (!exercise.motion)
    return (
      <div className="flex justify-center rounded-carte bg-surface-2 py-3">
        <BodyMap main={exercise.muscle} secondary={exercise.secondary} label={`Carte du corps. Muscle principal : ${exercise.muscle}.`} width={210} />
      </div>
    );
  const mistake = tab === "erreurs" ? (data?.mistakes[picked] ?? null) : null;
  const tabs = TABS.filter((t) => (t.key === "erreurs" ? data?.mistakes.length !== 0 : t.key === "articulations" ? data?.joints.length !== 0 : true));
  return (
    <div className="flex flex-col gap-3">
      <Stage
        motion={exercise.motion}
        data={data}
        label={`Démonstration en 3D : ${exercise.name}. Glisse de côté pour tourner autour.`}
        layer={tab === "articulations" ? "articulations" : "muscles"}
        muscle={tab === "muscles" ? muscle : 0}
        angle={ANGLES[angle]!.key}
        speed={slow ? 0.4 : 1}
        mistake={mistake}
        wrong={wrong}
        className="h-[300px] lg:h-[340px]"
        fallback={<BodyMap main={exercise.muscle} secondary={exercise.secondary} width={210} bare />}
        controls={
          <div className="absolute right-2 bottom-2 flex gap-1.5">
            <button type="button" className="h-11 min-w-11 rounded-full bg-fond/70 px-3.5 text-[13px] font-semibold" aria-pressed={slow} aria-label="Ralenti" onClick={() => setSlow(!slow)}>
              {slow ? "Ralenti" : "1×"}
            </button>
            <button
              type="button"
              className="flex h-11 items-center gap-1.5 rounded-full bg-fond/70 px-3.5 text-[13px] font-semibold"
              aria-label={`Angle : ${ANGLES[angle]!.label.toLowerCase()}. Toucher pour changer.`}
              onClick={() => setAngle((angle + 1) % ANGLES.length)}
            >
              <RotateCw size={15} aria-hidden="true" />
              {ANGLES[angle]!.label}
            </button>
          </div>
        }
      >
        {mistake && (
          <span className={cn("absolute top-3 left-3 rounded-full px-3 py-1 text-[13px] font-bold text-sur-accent", wrong ? "bg-echec" : "bg-accent")}>{wrong ? "À éviter" : "Le bon geste"}</span>
        )}
      </Stage>

      <div role="tablist" aria-label="Ce que montre la démonstration" className="segments">
        {tabs.map((t) => (
          <button key={t.key} type="button" role="tab" id={`${panel}-${t.key}`} aria-controls={panel} aria-selected={tab === t.key} onClick={() => setTab(t.key)}>
            {t.label}
          </button>
        ))}
      </div>

      <div role="tabpanel" id={panel} aria-labelledby={`${panel}-${tab}`} className="flex flex-col gap-2">
        {data === undefined ? (
          <span className="sk h-24" aria-label="Chargement" />
        ) : !data ? (
          <p className="m-0 text-sm text-texte-2">
            Travaille surtout : {exercise.muscle.toLowerCase()}.{exercise.secondary.length ? ` Aide aussi : ${exercise.secondary.join(", ").toLowerCase()}.` : ""}
          </p>
        ) : tab === "muscles" ? (
          <Muscles data={data} value={muscle} onChange={setMuscle} />
        ) : tab === "articulations" ? (
          <Joints data={data} />
        ) : (
          <Mistakes
            data={data}
            value={picked}
            wrong={wrong}
            onPick={(i) => {
              setPicked(i);
              setWrong(true);
            }}
            onSide={setWrong}
          />
        )}
      </div>
    </div>
  );
}

function Muscles({ data, value, onChange }: { data: Motion; value: number; onChange: (n: number) => void }) {
  return (
    <>
      <ul className="m-0 flex list-none flex-col gap-1 p-0">
        {data.muscles.map((m, i) => (
          <li key={m.name}>
            <button
              type="button"
              className={cn("row flex min-h-11 w-full items-center gap-3 rounded-bouton px-3 py-1.5", value === i + 1 ? "bg-surface-2" : value ? "opacity-60" : "")}
              aria-pressed={value === i + 1}
              aria-label={`${m.name} : ${ROLES[m.role].toLowerCase()}. Toucher pour le voir seul.`}
              onClick={() => onChange(value === i + 1 ? 0 : i + 1)}
            >
              <span className="w-[42%] flex-none text-[15px] font-semibold">{m.name}</span>
              <span className="h-2 flex-1 overflow-hidden rounded-full bg-surface-2" aria-hidden="true">
                <span className={cn("block h-full rounded-full", m.role === "principal" ? "bg-accent" : "bg-muscle-aide", m.role === "stabilise" && "opacity-55")} style={{ width: `${Math.round(m.share * 100)}%` }} />
              </span>
            </button>
          </li>
        ))}
      </ul>
      <p className="m-0 flex flex-wrap gap-x-4 gap-y-1 px-3 text-xs text-texte-2" aria-hidden="true">
        <Key className="bg-accent">{ROLES.principal}</Key>
        <Key className="bg-muscle-aide">{ROLES.aide} ou stabilise</Key>
      </p>
    </>
  );
}

const Key = ({ className, children }: { className: string; children: React.ReactNode }) => (
  <span className="inline-flex items-center gap-1.5">
    <span className={cn("size-2 rounded-full", className)} />
    {children}
  </span>
);

/** Celles qui font le mouvement. Poignet, cheville et cou suivent presque toujours. */
const DRIVERS = ["epaule", "coude", "dos", "hanche", "genou"];

function Joints({ data }: { data: Motion }) {
  const drivers = data.joints.filter((j) => DRIVERS.includes(j.id) && j.degrees >= 30);
  return (
    <>
      <p className="m-0 px-3 text-sm text-texte-2">
        {drivers.length > 1
          ? `${drivers.length} articulations travaillent ensemble : exercice polyarticulaire. Beaucoup de muscle d'un coup, à placer en début de séance.`
          : drivers.length === 1
            ? "Une seule articulation fait le mouvement : exercice d'isolation. Bien pour finir un muscle."
            : "Presque rien ne bouge : le travail, c'est de tenir la position."}
      </p>
      <ul className="m-0 flex list-none flex-col gap-1 p-0">
        {data.joints.map((j) => (
          <li key={j.id} className="flex min-h-11 items-center gap-3 px-3">
            <span className="w-[30%] flex-none text-[15px] font-semibold">{j.name}</span>
            <span className="h-2 flex-1 overflow-hidden rounded-full bg-surface-2" aria-hidden="true">
              <span className="block h-full rounded-full bg-texte" style={{ width: `${Math.round((Math.min(j.degrees, 180) / 180) * 100)}%` }} />
            </span>
            <span className="affiche w-12 flex-none text-right text-xl">
              {j.degrees}°<span className="sr-only"> d'amplitude</span>
            </span>
          </li>
        ))}
      </ul>
      <p className="m-0 px-3 text-xs text-texte-2">Sur l'image : l'angle au moment même. Ici : l'amplitude totale du mouvement.</p>
    </>
  );
}

function Mistakes({ data, value, wrong, onPick, onSide }: { data: Motion; value: number; wrong: boolean; onPick: (n: number) => void; onSide: (wrong: boolean) => void }) {
  return (
    <>
      {/* Tout près de la scène : on compare sans la quitter des yeux. */}
      <div className="grid grid-cols-2 gap-1.5" role="group" aria-label="Ce que montre la démonstration">
        <button type="button" className={cn("min-h-11 rounded-bouton text-center text-sm font-bold", wrong ? "bg-echec text-sur-accent" : "bg-surface-2")} aria-pressed={wrong} onClick={() => onSide(true)}>
          L'erreur
        </button>
        <button type="button" className={cn("min-h-11 rounded-bouton text-center text-sm font-bold", !wrong ? "bg-accent text-sur-accent" : "bg-surface-2")} aria-pressed={!wrong} onClick={() => onSide(false)}>
          Le bon geste
        </button>
      </div>
      <div className="flex flex-col gap-1.5" role="group" aria-label="Erreurs fréquentes">
        {data.mistakes.map((x, i) => (
          <button key={x.id} type="button" className={cn("flex min-h-12 w-full flex-col justify-center gap-0.5 rounded-bouton bg-surface-2 px-3.5 py-2.5 text-left", i === value && "ring-2 ring-texte ring-inset")} aria-pressed={i === value} onClick={() => onPick(i)}>
            <span className="text-[15px] font-semibold">{x.title}</span>
            {i === value && <span className="text-sm text-texte-2">{x.fix}</span>}
          </button>
        ))}
      </div>
    </>
  );
}

/** Démonstration sans réglages, pour les écrans où l'on agit : séance en cours, réglage d'un exercice. */
export function DemoMini({ exercise, className, children }: { exercise: Exercise; className?: string; children?: React.ReactNode }) {
  const data = useMotion(exercise.motion);
  if (!exercise.motion) return <ExerciseMedia exercise={exercise} width={150} label={`Carte du corps : ${exercise.muscle}`} className="self-center" />;
  return (
    <Stage motion={exercise.motion} data={data} label={`Démonstration en 3D : ${exercise.name}`} className={cn("h-[210px]", className)} fallback={<BodyMap main={exercise.muscle} secondary={exercise.secondary} width={128} bare />}>
      {children}
    </Stage>
  );
}
