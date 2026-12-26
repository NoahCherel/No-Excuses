import { BODY_LAYERS } from "@/data/anatomy";
import { plain } from "@/domain/content";
import { cn } from "@/lib/utils";
import { bodyUrl } from "./3d/files";
import { useSex } from "./useSex";

const fileOf = (muscle: string) => plain(muscle).replace(/ /g, "-");

/** Séries d'un muscle → force de la couleur : le même seuil que le trait des 10 séries. */
const strength = (sets: number) => (sets >= 9 ? 1 : sets >= 4 ? 0.7 : sets > 0 ? 0.4 : 0);

/**
 * Carte du corps : l'écorché de face puis de dos, le même que dans les démonstrations. Soit l'intensité par muscle
 * (séries comptées), soit un exercice (muscle principal plein, muscles d'appoint dans leur couleur).
 */
export function BodyMap({
  counts,
  main,
  secondary = [],
  label,
  width = 156,
  bare = false,
  className,
}: {
  counts?: Record<string, number>;
  main?: string;
  secondary?: string[];
  /** Absent : simple décor, masqué au lecteur d'écran. */
  label?: string;
  width?: number;
  /** Sans la légende « Face, Dos » : petite image. */
  bare?: boolean;
  className?: string;
}) {
  const sex = useSex();
  const layers: [file: string, color: string, opacity: number][] = counts
    ? Object.entries(counts).map(([m, n]) => [fileOf(m), "var(--accent)", strength(n)])
    : main === "Cardio"
      ? Object.keys(BODY_LAYERS).map((f) => [f, "var(--accent)", 0.45])
      : [[fileOf(main ?? ""), "var(--accent)", 1], ...secondary.map((m): [string, string, number] => [fileOf(m), "var(--muscle-aide)", 0.85])];
  return (
    <div className={cn("flex flex-none flex-col gap-1", className)}>
      <div role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true} className="corps" style={{ width, height: Math.round((width * 720) / 680) }}>
        <img src={bodyUrl(sex, "base")} alt="" decoding="async" />
        {layers
          .filter(([file, , opacity]) => opacity > 0 && file in BODY_LAYERS)
          .map(([file, background, opacity]) => {
            const mask = `url("${bodyUrl(sex, file)}")`;
            return <span key={file} style={{ background, opacity, maskImage: mask, WebkitMaskImage: mask }} />;
          })}
      </div>
      {!bare && (
        <div className="flex justify-around text-xs text-texte-2" aria-hidden="true">
          <span>Face</span>
          <span>Dos</span>
        </div>
      )}
    </div>
  );
}
