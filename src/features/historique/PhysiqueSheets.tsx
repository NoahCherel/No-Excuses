import { ImagePlus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { exportPhoto, preparePhoto, readPhoto, type PhysiquePhoto, type PreparedPhoto } from "@/api/physiquePhotos";
import { Chips, Note } from "@/components/Choices";
import { Field } from "@/components/Field";
import { useChunks } from "@/components/MoreList";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { instantDate } from "@/domain/dates";
import { capitalize, formatDayMonth } from "@/domain/format";
import { beforeAfter, gapText, measureError, MEASURES, measureSeries, measureText, parseMeasure, photosOf, poseLabel, POSES, type Pose } from "@/domain/physique";
import type { IsoDate, Measure, MeasureKey } from "@/domain/types";
import { askConfirm, closeSheet, openSheet, useApp, type SheetState } from "@/store/app";
import { addPhoto, photoOwner, removePhoto, removeMeasure, saveMeasure, usePhotos } from "@/store/physique";
import { dayText, photoAlt, Shot } from "./Physique";

const isDate = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d);
const plain = (n: number) => String(n).replace(".", ",");

/** Ajouter ou corriger les mesures d'un jour : on ne remplit que ce qu'on suit. */
export function MeasureSheet({ sheet }: { sheet: SheetState }) {
  const measures = useApp((s) => s.measures);
  const today = useApp((s) => instantDate(s.now));
  const [editing] = useState(() => measures.find((m) => m.id === sheet.id));
  const [date, setDate] = useState<IsoDate>(editing?.date ?? today);
  const [raw, setRaw] = useState<Partial<Record<MeasureKey, string>>>(() => Object.fromEntries(Object.entries(editing?.values ?? {}).map(([k, v]) => [k, plain(v)])));
  const [help, setHelp] = useState(false);
  const errors = MEASURES.map((m) => measureError(m.key, raw[m.key] ?? ""));
  const values = Object.fromEntries(MEASURES.map((m) => [m.key, parseMeasure(m.key, raw[m.key] ?? "")] as const).filter(([, v]) => v !== null)) as Measure["values"];
  const dateError = !isDate(date) ? "Choisis une date." : date > today ? "Cette date n'est pas encore passée." : null;
  const same = date !== editing?.date && measures.some((m) => m.date === date);
  return (
    <Sheet open onClose={closeSheet} title={editing ? "Corriger la mesure" : "Mes mesures"}>
      <p className="m-0 text-[15px] text-texte-2">Remplis seulement ce que tu suis.{measures.length > 0 && !editing ? " En gris, ta dernière mesure." : " Le reste peut rester vide."}</p>
      <Field label="Date" type="date" max={today} value={date} onChange={setDate} error={dateError} />
      {same && <Note>Tu as déjà une mesure ce jour-là : je la complète.</Note>}
      <div className="grid grid-cols-2 gap-3">
        {MEASURES.map((m, i) => {
          const last = measureSeries(measures, m.key).at(-1);
          return (
            <Field
              key={m.key}
              label={`${m.label} (${m.unit})`}
              inputMode="decimal"
              autoComplete="off"
              placeholder={last ? plain(last.value) : undefined}
              value={raw[m.key] ?? ""}
              onChange={(v) => setRaw((r) => ({ ...r, [m.key]: v }))}
              error={errors[i]}
            />
          );
        })}
      </div>
      <button type="button" className="tbtn self-start px-0" aria-expanded={help} onClick={() => setHelp(!help)}>
        Où passer le mètre
      </button>
      {help && (
        <ul className="m-0 flex list-none flex-col gap-1.5 p-0 text-[13px]">
          {MEASURES.map((m) => (
            <li key={m.key}>
              <span className="font-semibold">{m.label} : </span>
              <span className="text-texte-2">{m.how}</span>
            </li>
          ))}
        </ul>
      )}
      <Button disabled={!!dateError || errors.some(Boolean) || !Object.keys(values).length} onClick={() => saveMeasure({ date, values }, editing?.id)}>
        Enregistrer
      </Button>
      {editing && (
        <Button variant="tertiary" onClick={() => removeMeasure(editing.id)}>
          Supprimer cette mesure
        </Button>
      )}
    </Sheet>
  );
}

/** Toutes les mesures, la plus récente en haut : les mêmes chiffres que la courbe, à lire et à corriger. */
export function MeasuresSheet() {
  const measures = useApp((s) => s.measures);
  const now = useApp((s) => s.now);
  const { shown, more } = useChunks([...measures].sort((a, b) => b.date.localeCompare(a.date)), "");
  return (
    <Sheet open onClose={closeSheet} title="Toutes mes mesures">
      {!measures.length && <span className="text-texte-2">Rien de noté pour l'instant.</span>}
      <div className="flex flex-col">
        {shown.map((m) => (
          <button key={m.id} type="button" className="row flex min-h-14 w-full flex-col justify-center gap-0.5 border-b border-bordure py-2.5 text-left" onClick={() => openSheet({ kind: "mesure", id: m.id })}>
            <span className="font-semibold">{capitalize(dayText(m.date, now))}</span>
            <span className="text-[13px] text-texte-2">
              {MEASURES.filter((k) => m.values[k.key] != null)
                .map((k) => `${k.label} ${measureText(k.key, m.values[k.key]!)}`)
                .join(" · ")}
            </span>
          </button>
        ))}
      </div>
      {more}
    </Sheet>
  );
}

/* ---------- Photos ---------- */

/** Choisir une photo, sa pose et sa date. Rien n'est gardé avant « Garder cette photo ». */
export function PhotoAddSheet({ sheet }: { sheet: SheetState }) {
  const today = useApp((s) => instantDate(s.now));
  const input = useRef<HTMLInputElement>(null);
  const [img, setImg] = useState<PreparedPhoto | null>(null);
  const [pose, setPose] = useState<Pose>((sheet.pose as Pose | undefined) ?? "face");
  const [date, setDate] = useState<IsoDate>(today);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dateError = !isDate(date) ? "Choisis une date." : date > today ? "Cette date n'est pas encore passée." : null;

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setError(null);
    const ready = await preparePhoto(file);
    setImg(ready);
    if (!ready) setError("Cette image ne s'ouvre pas ici. Essaie une autre photo.");
    setBusy(false);
  };
  const keep = async () => {
    if (!img) return;
    setBusy(true);
    const ok = await addPhoto({ date, pose }, img);
    setBusy(false);
    if (ok) closeSheet();
    else setError("Pas assez de place sur cet appareil. La photo n'est pas gardée.");
  };

  return (
    <Sheet open onClose={closeSheet} title="Ajouter une photo">
      <p className="m-0 text-[15px] text-texte-2">Même endroit, même lumière, même distance à chaque fois. Elle reste sur cet appareil. Ni serveur, ni IA.</p>
      <input
        ref={input}
        type="file"
        accept="image/*"
        className="hidden"
        aria-label="Photo"
        onChange={(e) => {
          void pick(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {img && <img src={img.thumb} alt="Aperçu de ta photo" className="max-h-72 w-full rounded-bouton bg-surface-2 object-contain" />}
      <Button variant="secondary" disabled={busy} onClick={() => input.current?.click()}>
        <ImagePlus size={18} aria-hidden="true" />
        <span>{busy ? "Préparation…" : img ? "Changer de photo" : "Prendre ou choisir une photo"}</span>
      </Button>
      {error && (
        <span role="alert" className="text-[13px] text-echec">
          {error}
        </span>
      )}
      <Chips label="Pose" items={POSES} value={pose} onChange={setPose} />
      <Field label="Date" type="date" max={today} value={date} onChange={setDate} error={dateError} />
      <Button disabled={!img || busy || !!dateError} onClick={() => void keep()}>
        Garder cette photo
      </Button>
      <Note>Un téléphone peut effacer les données d'une app s'il manque de place, ou si tu la supprimes. Garde aussi ailleurs les photos qui comptent.</Note>
    </Sheet>
  );
}

/** Toutes les photos, par pose. */
export function PhotosSheet() {
  const photos = usePhotos() ?? [];
  const now = useApp((s) => s.now);
  return (
    <Sheet open onClose={closeSheet} title="Toutes mes photos">
      {!photos.length && <span className="text-texte-2">Aucune photo sur cet appareil.</span>}
      {POSES.map((p) => {
        const list = photosOf(photos, p.key).reverse();
        return list.length ? (
          <section key={p.key} className="flex flex-col gap-2">
            <h3 className="libelle m-0">{p.label}</h3>
            <div className="grid grid-cols-3 gap-2">
              {list.map((x) => (
                <button key={x.id} type="button" aria-label={photoAlt(x, now)} className="text-left" onClick={() => openSheet({ kind: "photoVue", id: x.id })}>
                  <Shot photo={x} now={now} />
                </button>
              ))}
            </div>
          </section>
        ) : null;
      })}
    </Sheet>
  );
}

/** La grande image, lue sur l'appareil au moment de l'afficher (la vignette en attendant). */
function useFull(p: PhysiquePhoto | undefined): string | null {
  const [full, setFull] = useState<{ id: string; url: string } | null>(null);
  const id = p?.id;
  useEffect(() => {
    const owner = photoOwner();
    if (!id || !owner) return;
    let alive = true;
    void readPhoto(owner, id).then((url) => {
      if (alive && url) setFull({ id, url });
    });
    return () => {
      alive = false;
    };
  }, [id]);
  return full && full.id === id ? full.url : null;
}

/** Une photo en grand : l'enregistrer ailleurs, ou l'effacer. */
export function PhotoSheet({ sheet }: { sheet: SheetState }) {
  const photos = usePhotos() ?? [];
  const now = useApp((s) => s.now);
  const p = photos.find((x) => x.id === sheet.id);
  const full = useFull(p);
  if (!p) return null;
  return (
    <Sheet open onClose={() => openSheet({ kind: "photos" })} title={poseLabel(p.pose)}>
      <span className="text-[15px] text-texte-2">{capitalize(dayText(p.date, now))}</span>
      <img src={full ?? p.thumb} alt={photoAlt(p, now)} className="max-h-[56dvh] w-full rounded-bouton bg-surface-2 object-contain" />
      <Button disabled={!full} onClick={() => void exportPhoto(full!, `no-excuses-${p.pose}-${p.date}.jpg`)}>
        Enregistrer ailleurs
      </Button>
      <Button
        variant="tertiary"
        className="text-echec decoration-echec"
        onClick={() =>
          askConfirm({
            title: "Effacer cette photo ?",
            body: "Elle n'existe que sur cet appareil. Pas de retour possible.",
            okLabel: "Effacer",
            danger: true,
            onOk: () => {
              openSheet({ kind: "photos" });
              void removePhoto(p.id);
            },
          })
        }
      >
        Effacer cette photo
      </Button>
    </Sheet>
  );
}

/** Deux photos de la même pose, au choix. Par défaut : la première et la dernière. */
export function PhotosCompareSheet({ sheet }: { sheet: SheetState }) {
  const photos = usePhotos() ?? [];
  const now = useApp((s) => s.now);
  const pose = sheet.pose as Pose;
  const list = photosOf(photos, pose);
  const pair = beforeAfter(photos, pose);
  const [ids, setIds] = useState<[string?, string?]>([]);
  const before = list.find((p) => p.id === ids[0]) ?? pair?.before;
  const after = list.find((p) => p.id === ids[1]) ?? pair?.after;
  const fullBefore = useFull(before);
  const fullAfter = useFull(after);
  if (!before || !after) return null;
  const date = (p: PhysiquePhoto) => ({ key: p.id, label: p.date.slice(0, 4) === now.slice(0, 4) ? formatDayMonth(p.date) : `${formatDayMonth(p.date)} ${p.date.slice(0, 4)}` });
  return (
    <Sheet open onClose={closeSheet} title={`${poseLabel(pose)} · ${gapText(before.date, after.date)}`}>
      <div className="grid grid-cols-2 gap-1.5">
        {([[before, fullBefore], [after, fullAfter]] as const).map(([p, full], i) => (
          <span key={i} className="flex min-w-0 flex-col gap-1">
            <img src={full ?? p.thumb} alt={photoAlt(p, now)} className="aspect-[3/4] w-full rounded-bouton bg-surface-2 object-contain" />
            <span className="text-[13px] text-texte-2">{capitalize(dayText(p.date, now))}</span>
          </span>
        ))}
      </div>
      {/* « Avant » reste avant « après » : chaque liste s'arrête à l'autre photo. */}
      {list.length > 2 && (
        <>
          <Chips small line label="Avant" items={list.slice(0, list.indexOf(after)).map(date)} value={before.id} onChange={(id) => setIds([id, after.id])} />
          <Chips small line label="Après" items={list.slice(list.indexOf(before) + 1).map(date)} value={after.id} onChange={(id) => setIds([before.id, id])} />
        </>
      )}
    </Sheet>
  );
}
