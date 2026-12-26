import { Minus, Plus } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";

/**
 * Sélecteur − valeur + (heures, durées, charges). Cibles de 44 px au moins.
 * Avec `onType`, la valeur se touche aussi pour la saisir au clavier (« 62,5 ») ; l'appelant borne le nombre.
 */
export function Stepper({
  label,
  value,
  onMinus,
  onPlus,
  minusLabel,
  plusLabel,
  minusText,
  plusText,
  size = 40,
  raw,
  onType,
  compact = false,
  wide = false,
}: {
  label?: string;
  value: string | number;
  onMinus: () => void;
  onPlus: () => void;
  minusLabel?: string;
  plusLabel?: string;
  minusText?: string;
  plusText?: string;
  size?: number;
  /** Valeur brute proposée à la saisie (le nombre derrière « 62,5 kg »). */
  raw?: number;
  onType?: (n: number) => void;
  /** Mode séance : une seule pastille, le libellé dedans ; deux tiennent côte à côte. */
  compact?: boolean;
  /** À côté d'un autre : prend un peu plus de place (« 102,5 kg »). */
  wide?: boolean;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    const n = Number((draft ?? "").replace(",", ".").trim());
    if (draft?.trim() && Number.isFinite(n)) onType?.(n);
    setDraft(null);
  };
  const minus = minusLabel ?? (label ? `${label} : moins` : "Moins");
  const plus = plusLabel ?? (label ? `${label} : plus` : "Plus");
  const field = onType ? (
    <input
      type="text"
      inputMode="decimal"
      enterKeyHint="done"
      aria-label={label ? `${label} : saisir` : "Saisir la valeur"}
      className={cn("affiche w-0 min-w-0 flex-1 rounded-bouton bg-transparent text-center", compact ? "h-full pt-4 focus:outline-none" : "min-h-11 focus:bg-surface-2")}
      style={{ fontSize: compact ? 26 : size }}
      value={draft ?? String(value)}
      onFocus={(e) => {
        setDraft(raw != null ? String(raw).replace(".", ",") : "");
        const el = e.currentTarget;
        requestAnimationFrame(() => el.select());
      }}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
      }}
    />
  ) : (
    <span className={cn("affiche min-w-0 flex-1 text-center", compact && "pt-4 whitespace-nowrap")} style={{ fontSize: compact ? 26 : size }} aria-live="polite">
      {value}
    </span>
  );
  if (compact)
    return (
      <div className={cn("relative flex h-[62px] min-w-0 items-center rounded-bouton bg-surface-2 focus-within:ring-2 focus-within:ring-texte focus-within:ring-inset", wide ? "flex-[1.35]" : "flex-1")}>
        <button type="button" className="flex h-full w-11 flex-none items-center justify-center rounded-bouton active:opacity-60" aria-label={minus} onClick={onMinus}>
          <Minus size={20} aria-hidden="true" />
        </button>
        {label && (
          <span className="pointer-events-none absolute inset-x-11 top-2 text-center text-xs font-semibold text-texte-2" aria-hidden="true">
            {label}
          </span>
        )}
        {field}
        <button type="button" className="flex h-full w-11 flex-none items-center justify-center rounded-bouton active:opacity-60" aria-label={plus} onClick={onPlus}>
          <Plus size={20} aria-hidden="true" />
        </button>
      </div>
    );
  return (
    <div className="flex flex-col gap-2">
      {label && <span className="libelle">{label}</span>}
      <div className="flex items-center gap-3">
        <button type="button" className="chip w-14 px-0" aria-label={minus} onClick={onMinus}>
          {minusText ?? <Minus size={20} aria-hidden="true" />}
        </button>
        {field}
        <button type="button" className="chip w-14 px-0" aria-label={plus} onClick={onPlus}>
          {plusText ?? <Plus size={20} aria-hidden="true" />}
        </button>
      </div>
    </div>
  );
}
