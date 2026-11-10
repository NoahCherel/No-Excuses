import { cn } from "@/lib/utils";

/** Interrupteur accessible : un vrai bouton avec aria-pressed, cible pleine largeur. */
export function Toggle({
  label,
  sub,
  on,
  onToggle,
  disabled,
}: {
  label: string;
  sub?: string;
  on: boolean;
  onToggle: () => void;
  disabled?: boolean;
}) {
  return (
    <button type="button" aria-pressed={on} disabled={disabled} onClick={onToggle} className="flex min-h-14 w-full items-center gap-3 text-left disabled:opacity-45">
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="font-semibold">{label}</span>
        {sub && <span className="text-[13px] text-texte-2">{sub}</span>}
      </span>
      <span className={cn("tg", on && "on")} aria-hidden="true" />
    </button>
  );
}
