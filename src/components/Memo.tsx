import { Bookmark } from "lucide-react";
import { capitalize } from "@/domain/format";
import { cn } from "@/lib/utils";

/** Pense-bête d'une séance, demandé au coach : « Prendre ta ceinture ». */
export function Memo({ text, className }: { text: string; className?: string }) {
  return (
    <span className={cn("flex items-start gap-2 text-sm font-medium", className)}>
      <Bookmark size={17} aria-hidden="true" className="mt-0.5 flex-none text-accent" />
      <span>
        <span className="sr-only">Pense-bête : </span>
        {capitalize(text)}
      </span>
    </span>
  );
}
