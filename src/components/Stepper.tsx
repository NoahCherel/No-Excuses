/** Sélecteur − valeur + (heures, durées, charges). Cibles de 44 px au moins. */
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
}) {
  return (
    <div className="flex flex-col gap-2">
      {label && <span className="libelle">{label}</span>}
      <div className="flex items-center gap-3">
        <button type="button" className="chip w-14 px-0" aria-label={minusLabel ?? (label ? `${label} : moins` : "Moins")} onClick={onMinus}>
          {minusText}
        </button>
        <span className="affiche flex-1 text-center" style={{ fontSize: size }} aria-live="polite">
          {value}
        </span>
        <button type="button" className="chip w-14 px-0" aria-label={plusLabel ?? (label ? `${label} : plus` : "Plus")} onClick={onPlus}>
          {plusText}
        </button>
      </div>
    </div>
  );
}
