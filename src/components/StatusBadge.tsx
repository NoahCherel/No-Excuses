import { ArrowRight, Ban, Check, Circle, CircleCheck, CircleHelp, Minus, Timer, X, type LucideIcon } from "lucide-react";
import { statusMeta, type StatusIcon, type StatusTone } from "@/domain/status";
import type { SessionStatus } from "@/domain/types";
import { cn } from "@/lib/utils";

const ICONS: Record<StatusIcon, LucideIcon> = { Circle, CircleCheck, Timer, CircleHelp, Check, ArrowRight, Ban, X, Minus };

export const TONE_TEXT: Record<StatusTone, string> = {
  neutre: "text-neutre",
  accent: "text-accent",
  tension: "text-tension",
  echec: "text-echec",
};

export function StatusIconGlyph({ status, size = 14, className }: { status: SessionStatus; size?: number; className?: string }) {
  const Icon = ICONS[statusMeta(status).icon];
  return <Icon size={size} strokeWidth={2} aria-hidden="true" className={className} />;
}

/** Badge de statut : couleur, icône et libellé toujours ensemble, identiques partout. */
export function StatusBadge({ status, className }: { status: SessionStatus; className?: string }) {
  const meta = statusMeta(status);
  return (
    <span
      className={cn(
        "inline-flex h-7 items-center gap-1.5 whitespace-nowrap rounded-full border border-current px-2.5 text-[13px] font-semibold",
        TONE_TEXT[meta.tone],
        className,
      )}
    >
      <StatusIconGlyph status={status} />
      <span>{meta.label}</span>
    </span>
  );
}
