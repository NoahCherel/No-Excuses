import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface OptionItem {
  key: string;
  title: string;
  detail?: string;
  selected?: boolean;
  disabled?: boolean;
  onSelect: () => void;
  media?: ReactNode;
}

/** Liste d'options pleine largeur : choix exclusif (aria-pressed) ou actions. */
export function Options({ label, items }: { label?: string; items: OptionItem[] }) {
  return (
    <div className="flex flex-col gap-2" role="group" aria-label={label}>
      {label && <span className="libelle">{label}</span>}
      {items.map((o) => (
        <button
          key={o.key}
          type="button"
          className="opt flex-row items-center justify-start gap-3 disabled:opacity-45"
          disabled={o.disabled}
          aria-pressed={o.selected === undefined ? undefined : o.selected}
          onClick={o.onSelect}
        >
          {o.media}
          <span className="flex min-w-0 flex-col gap-0.5">
            <span className="font-semibold">{o.title}</span>
            {o.detail && <span className="text-[13px] whitespace-pre-line text-texte-2">{o.detail}</span>}
          </span>
        </button>
      ))}
    </div>
  );
}

/** Pastilles à choix (raisons, motifs, filtres). */
export function Chips<T extends string | number | null>({
  label,
  aria = label,
  items,
  value,
  onChange,
  small,
  multi,
  line,
}: {
  label?: string;
  /** Nom du groupe pour le lecteur d'écran, quand le titre ne s'affiche pas. */
  aria?: string;
  items: { key: T; label: string; aria?: string }[];
  value: T | T[] | undefined;
  onChange: (v: T) => void;
  small?: boolean;
  multi?: boolean;
  /** Sur téléphone : une seule ligne qui défile de côté (longs filtres), pour laisser la place à la liste. */
  line?: boolean;
}) {
  const isOn = (k: T) => (multi && Array.isArray(value) ? value.includes(k) : value === k);
  return (
    <div className="flex flex-col gap-2">
      {label && <span className="libelle">{label}</span>}
      <div className={cn("flex", line ? "une-ligne lg:flex-wrap" : "flex-wrap", small ? "gap-1.5" : "gap-2")} role="group" aria-label={aria}>
        {items.map((c) => (
          <button
            key={String(c.key)}
            type="button"
            className={cn("chip", small && "px-3 text-[13px]", line && "flex-none")}
            aria-pressed={isOn(c.key)}
            aria-label={c.aria}
            onClick={() => onChange(c.key)}
          >
            {c.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function Note({ children }: { children: ReactNode }) {
  return <p className="m-0 rounded-bouton bg-surface-2 px-3.5 py-3 text-[13px] text-texte-2">{children}</p>;
}

export function Rows({ rows }: { rows: { k: string; v: string; tone?: string }[] }) {
  return (
    <dl className="m-0 flex flex-col">
      {rows.map((r, i) => (
        <div key={`${r.k}-${i}`} className="flex justify-between gap-4 border-b border-bordure py-3">
          <dt className="text-sm text-texte-2">{r.k}</dt>
          <dd className={cn("m-0 text-right text-sm font-semibold", r.tone ?? "text-texte")}>{r.v}</dd>
        </div>
      ))}
    </dl>
  );
}
