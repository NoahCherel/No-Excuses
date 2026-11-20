import { useState } from "react";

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
  minusText = "−",
  plusText = "+",
  size = 40,
  raw,
  onType,
  compact = false,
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
  /** Deux sélecteurs côte à côte (mode séance) : boutons plus étroits. */
  compact?: boolean;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    const n = Number((draft ?? "").replace(",", ".").trim());
    if (draft?.trim() && Number.isFinite(n)) onType?.(n);
    setDraft(null);
  };
  return (
    <div className="flex flex-col gap-2">
      {label && <span className="libelle">{label}</span>}
      <div className={compact ? "flex items-center gap-1" : "flex items-center gap-3"}>
        <button type="button" className={compact ? "chip w-11 flex-none p-0" : "chip w-14 px-0"} aria-label={minusLabel ?? (label ? `${label} : moins` : "Moins")} onClick={onMinus}>
          {minusText}
        </button>
        {onType ? (
          <input
            type="text"
            inputMode="decimal"
            enterKeyHint="done"
            aria-label={label ? `${label} : saisir` : "Saisir la valeur"}
            className="affiche min-h-11 w-0 min-w-0 flex-1 rounded-bouton bg-transparent text-center focus:bg-surface-2"
            style={{ fontSize: size }}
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
          <span className={compact ? "affiche min-w-0 flex-1 text-center whitespace-nowrap" : "affiche flex-1 text-center"} style={{ fontSize: size }} aria-live="polite">
            {value}
          </span>
        )}
        <button type="button" className={compact ? "chip w-11 flex-none p-0" : "chip w-14 px-0"} aria-label={plusLabel ?? (label ? `${label} : plus` : "Plus")} onClick={onPlus}>
          {plusText}
        </button>
      </div>
    </div>
  );
}
