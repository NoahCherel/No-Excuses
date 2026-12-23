import { useEffect, useState } from "react";
import { Chips } from "@/components/Choices";
import { Button } from "@/components/ui/button";
import type { PhysiquePhoto } from "@/api/physiquePhotos";
import { addDays, dayNumber, instantDate } from "@/domain/dates";
import { capitalize, formatDate, formatDateYear, formatDayMonth } from "@/domain/format";
import { beforeAfter, gapText, measureSeries, measureText, measureTrend, MEASURES, photosOf, poseLabel, POSES, type MeasurePoint, type Pose } from "@/domain/physique";
import type { IsoDate, MeasureKey } from "@/domain/types";
import { openSheet, useApp } from "@/store/app";
import { loadPhotos, usePhotos } from "@/store/physique";
import { LineChart, Nav } from "./charts";

/** Mesures et photos : facultatif, sans jugement. Les mesures vont sur le compte, les photos restent sur l'appareil. */
export function Physique() {
  return (
    <>
      <Mesures />
      <Photos />
    </>
  );
}

/** « lun. 2 nov. », avec l'année si ce n'est pas celle d'aujourd'hui. */
export const dayText = (date: IsoDate, now: string) => (date.slice(0, 4) === now.slice(0, 4) ? formatDate(date) : formatDateYear(date));

type Span = "90" | "365" | "all";
const SPANS: { key: Span; label: string }[] = [
  { key: "90", label: "3 mois" },
  { key: "365", label: "1 an" },
  { key: "all", label: "Tout" },
];

function Mesures() {
  const measures = useApp((s) => s.measures);
  const now = useApp((s) => s.now);
  const today = instantDate(now);
  const [key, setKey] = useState<MeasureKey>("poids");
  const [span, setSpan] = useState<Span | null>(null);
  const [sel, setSel] = useState<number | null>(null);
  const kinds = MEASURES.filter((m) => measures.some((x) => x.values[m.key] != null));
  const kind = kinds.find((m) => m.key === key) ?? kinds[0];
  if (!kind)
    return (
      <section className="flex flex-col gap-3">
        <h2 className="libelle m-0">Mes mesures</h2>
        <span className="text-[15px]">Poids, tour de taille, bras : note ce que tu veux suivre, quand tu veux. La courbe se dessine toute seule.</span>
        <span className="text-[13px] text-texte-2">Facultatif. Sur ton compte, jamais envoyé à l'IA.</span>
        <AddMeasure />
      </section>
    );
  const within = (s: Span) => measureSeries(measures, kind.key, s === "all" ? "" : addDays(today, -Number(s)));
  const all = within("all");
  // Par défaut, la plus courte période qui dessine une courbe.
  const shown = span ?? SPANS.find((s) => within(s.key).length > 1)?.key ?? "all";
  const points = within(shown);
  const trend = measureTrend(kind.key, points);
  const old = all[0]!.date < addDays(today, -90);
  const i = sel !== null && sel < points.length ? sel : points.length - 1;
  return (
    <section className="flex flex-col gap-3">
      <h2 className="libelle m-0">Mes mesures</h2>
      {kinds.length > 1 && (
        <Chips
          small
          line
          items={kinds.map((m) => ({ key: m.key, label: m.label }))}
          value={kind.key}
          onChange={(k) => {
            setKey(k);
            setSel(null);
          }}
        />
      )}
      <div className="flex flex-col gap-0.5">
        <span className="font-semibold">{kind.label}</span>
        <span className="affiche text-[40px]">{measureText(kind.key, all.at(-1)!.value)}</span>
        <span className="text-[13px] text-texte-2">{trend ?? (all.length > 1 ? "Une seule mesure sur cette période." : `Le ${dayText(all[0]!.date, now)} Encore une, et la courbe démarre.`)}</span>
      </div>
      {points.length > 1 && (
        <>
          <Curve kind={kind.key} label={kind.label} points={points} at={i} />
          <Nav
            label="Point"
            read={`${capitalize(dayText(points[i]!.date, now))} : ${measureText(kind.key, points[i]!.value)}`}
            onPrev={() => setSel(Math.max(0, i - 1))}
            onNext={() => setSel(Math.min(points.length - 1, i + 1))}
            prevOff={i === 0}
            nextOff={i === points.length - 1}
          />
        </>
      )}
      {old && (
        <Chips
          small
          items={SPANS}
          value={shown}
          onChange={(s) => {
            setSpan(s);
            setSel(null);
          }}
        />
      )}
      {kind.key === "poids" && points.length > 1 && <span className="text-[13px] text-texte-2">Le poids bouge d'un jour à l'autre. C'est la pente qui compte, pas le chiffre du matin.</span>}
      <AddMeasure />
      <button type="button" className="tbtn self-center" onClick={() => openSheet({ kind: "mesures" })}>
        Toutes mes mesures · {measures.length}
      </button>
    </section>
  );
}

const AddMeasure = () => (
  <Button variant="secondary" onClick={() => openSheet({ kind: "mesure" })}>
    Ajouter une mesure
  </Button>
);

/** La courbe suit le vrai temps : deux mesures à un mois d'écart sont loin, à deux jours, proches. */
function Curve({ kind, label, points, at }: { kind: MeasureKey; label: string; points: MeasurePoint[]; at: number }) {
  const values = points.map((p) => p.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  // Au moins 2 kg ou 2 cm de haut : quelques centaines de grammes ne doivent pas ressembler à une montagne.
  const span = Math.max(2, max - min);
  const mid = (min + max) / 2;
  const first = dayNumber(points[0]!.date);
  const days = Math.max(1, dayNumber(points.at(-1)!.date) - first);
  return (
    <div className="flex flex-col gap-1">
      <LineChart
        height={100}
        bands={false}
        highlight={at}
        points={points.map((p, k) => ({ x: (dayNumber(p.date) - first) / days, y: Math.round(50 - ((p.value - mid) / span) * 76), tone: k === points.length - 1 ? "accent" : "texte" }))}
        aria={`${label} : de ${measureText(kind, values[0]!)} à ${measureText(kind, values.at(-1)!)}, entre ${measureText(kind, min)} et ${measureText(kind, max)}.`}
      />
      <div aria-hidden="true" className="flex justify-between text-xs text-texte-2">
        <span>{formatDayMonth(points[0]!.date)}</span>
        <span>{formatDayMonth(points.at(-1)!.date)}</span>
      </div>
    </div>
  );
}

/* ---------- Photos ---------- */

export const photoAlt = (p: PhysiquePhoto, now: string) => `${poseLabel(p.pose)}, ${dayText(p.date, now)}`;

function Photos() {
  const photos = usePhotos();
  const now = useApp((s) => s.now);
  const [pose, setPose] = useState<Pose | null>(null);
  useEffect(() => void loadPhotos(), []);
  if (!photos) return null;
  const poses = POSES.filter((p) => photos.some((x) => x.pose === p.key));
  // La pose choisie, sinon la première qui a de quoi comparer.
  const cur = poses.find((p) => p.key === pose)?.key ?? poses.find((p) => beforeAfter(photos, p.key))?.key ?? poses[0]?.key;
  const pair = cur ? beforeAfter(photos, cur) : null;
  const only = cur && !pair ? photosOf(photos, cur)[0] : null;
  return (
    <section className="flex flex-col gap-3">
      <h2 className="libelle m-0">Avant, après</h2>
      {!cur && (
        <>
          <span className="text-[15px]">Une photo aujourd'hui, une autre dans deux mois, même pose, même lumière. C'est là que ça se voit.</span>
          <span className="text-[13px] text-texte-2">Facultatif. Elles restent sur cet appareil : ni serveur, ni IA.</span>
        </>
      )}
      {poses.length > 1 && <Chips small items={poses} value={cur} onChange={setPose} />}
      {pair && (
        <>
          <button type="button" aria-label={`Comparer les photos : ${poseLabel(cur!)}`} className="grid grid-cols-2 gap-2.5 text-left" onClick={() => openSheet({ kind: "photosCompare", pose: cur })}>
            {[pair.before, pair.after].map((p) => (
              <Shot key={p.id} photo={p} now={now} />
            ))}
          </button>
          <span className="affiche text-2xl">{gapText(pair.before.date, pair.after.date)} d'écart</span>
        </>
      )}
      {only && (
        <div className="grid grid-cols-2 items-center gap-2.5">
          <Shot photo={only} now={now} />
          <span className="text-[15px]">Ton point de départ. Reprends la même pose dans quelques semaines, et tu compares.</span>
        </div>
      )}
      <Button variant="secondary" onClick={() => openSheet({ kind: "photo", pose: cur })}>
        Ajouter une photo
      </Button>
      {photos.length > 0 && (
        <button type="button" className="tbtn self-center" onClick={() => openSheet({ kind: "photos" })}>
          Toutes mes photos · {photos.length}
        </button>
      )}
    </section>
  );
}

/** Une vignette et sa date. */
export function Shot({ photo, now }: { photo: PhysiquePhoto; now: string }) {
  return (
    <span className="flex min-w-0 flex-col gap-1">
      <img src={photo.thumb} alt={photoAlt(photo, now)} className="aspect-[3/4] w-full rounded-bouton bg-surface-2 object-cover" />
      <span className="text-[13px] text-texte-2">{capitalize(dayText(photo.date, now))}</span>
    </span>
  );
}
