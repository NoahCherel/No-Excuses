import { statusMeta } from "@/domain/status";
import type { SessionStatus } from "@/domain/types";
import { cn } from "@/lib/utils";
import { StatusIconGlyph, TONE_TEXT } from "./StatusBadge";

const CASE: Record<ReturnType<typeof statusMeta>["weekCase"], string> = {
  contour: "border-2 border-current",
  "contour-anime": "border-2 border-current motion-safe:animate-pulse",
  pleine: "border-2 border-current bg-current",
  pointilles: "border-2 border-dashed border-current",
  hachuree: "border-2 border-hachure bg-[repeating-linear-gradient(135deg,var(--hachure)_0_5px,transparent_5px_10px)]",
};

/** Une case de « la semaine en cases ». Version de base : l'animation de remplissage viendra à l'étape 2. */
export function WeekCase({ status, day, note }: { status: SessionStatus; day: string; note?: string }) {
  const meta = statusMeta(status);
  return (
    <div className="flex flex-col gap-1.5" role="img" aria-label={`${day} : ${meta.label}${note ? `, ${note}` : ""}`}>
      <div className="flex items-center justify-between">
        <span className="affiche text-[15px]">{day}</span>
        <StatusIconGlyph status={status} size={15} className={TONE_TEXT[meta.tone]} />
      </div>
      <span className={cn("block h-4 w-full rounded-[5px]", TONE_TEXT[meta.tone], CASE[meta.weekCase])} />
      {note && <span className="text-xs text-tension">{note}</span>}
    </div>
  );
}
