import type { LucideIcon } from "lucide-react";
import type { StatusTone } from "@/domain/status";
import { cn } from "@/lib/utils";

export type Tone = StatusTone | "texte";

const TONE_FILL: Record<Tone, string> = {
  neutre: "bg-surface-2",
  accent: "bg-accent/12",
  tension: "bg-tension/14",
  echec: "bg-echec/14",
  texte: "bg-surface-2",
};

export const TONE_TEXT: Record<Tone, string> = {
  neutre: "text-neutre",
  accent: "text-accent",
  tension: "text-tension",
  echec: "text-echec",
  texte: "text-texte",
};

/** Pastille : icône et libellé toujours ensemble, jamais la couleur seule. */
export function Badge({
  icon: Icon,
  label,
  tone,
  small = false,
  className,
}: {
  icon: LucideIcon;
  label: string;
  tone: Tone;
  small?: boolean;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 self-start rounded-full font-semibold whitespace-nowrap",
        small ? "h-6 px-2 text-xs" : "h-7 px-2.5 text-[13px]",
        TONE_FILL[tone],
        TONE_TEXT[tone],
        className,
      )}
    >
      <Icon size={small ? 12 : 14} strokeWidth={2} aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}
