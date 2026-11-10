import { ArrowRight, Ban, Check, Circle, CircleCheck, CircleHelp, Minus, Timer, X, type LucideIcon } from "lucide-react";
import { statusMeta, type StatusIcon } from "@/domain/status";
import type { SessionStatus } from "@/domain/types";
import { Badge, TONE_TEXT } from "./Badge";

export const STATUS_ICONS: Record<StatusIcon, LucideIcon> = { Circle, CircleCheck, Timer, CircleHelp, Check, ArrowRight, Ban, X, Minus };

export const statusIcon = (status: SessionStatus): LucideIcon => STATUS_ICONS[statusMeta(status).icon];
export const statusText = (status: SessionStatus) => TONE_TEXT[statusMeta(status).tone];

export function StatusIconGlyph({ status, size = 14, className }: { status: SessionStatus; size?: number; className?: string }) {
  const Icon = statusIcon(status);
  return <Icon size={size} strokeWidth={2} aria-hidden="true" className={className} />;
}

/** Badge de statut : couleur, icône et libellé toujours ensemble, identiques partout. */
export function StatusBadge({ status, suffix, small, className }: { status: SessionStatus; suffix?: string; small?: boolean; className?: string }) {
  const meta = statusMeta(status);
  return <Badge icon={statusIcon(status)} label={suffix ? `${meta.label} · ${suffix}` : meta.label} tone={meta.tone} small={small} className={className} />;
}
