import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/**
 * Signature par appui long de 2 secondes : signer ne se fait pas d'un toucher distrait.
 * Au clavier, Espace ou Entrée maintenu. Relâcher avant la fin annule.
 */
export function HoldToSign({ onSigned, onHolding }: { onSigned: () => void; onHolding?: (h: boolean) => void }) {
  const [holding, setHolding] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const start = () => {
    if (holding) return;
    setHolding(true);
    onHolding?.(true);
    timer.current = setTimeout(() => {
      setHolding(false);
      onHolding?.(false);
      onSigned();
    }, 2000);
  };
  const stop = () => {
    if (!holding) return;
    clearTimeout(timer.current);
    setHolding(false);
    onHolding?.(false);
  };
  return (
    <div className="flex flex-col gap-3">
      <button
        type="button"
        className={cn("btn btn-s sign min-h-16", holding && "hold")}
        onPointerDown={start}
        onPointerUp={stop}
        onPointerLeave={stop}
        onPointerCancel={stop}
        onKeyDown={(e) => {
          if ((e.key === " " || e.key === "Enter") && !e.repeat) {
            e.preventDefault();
            start();
          }
        }}
        onKeyUp={stop}
        onContextMenu={(e) => e.preventDefault()}
      >
        <span className="fill" aria-hidden="true" />
        <span className="relative" aria-live="polite">
          {holding ? "Maintiens…" : "Maintenir 2 secondes pour signer"}
        </span>
      </button>
      <span className="text-center text-[13px] text-texte-2">Signer, ça ne se fait pas d'un toucher distrait.</span>
    </div>
  );
}

/** L'engagement présenté comme un contrat signé et daté. */
export function Contract({ text, date, name, signed = true, size = 28 }: { text: string; date: string; name: string; signed?: boolean; size?: number }) {
  return (
    <div className="contract flex flex-col gap-3">
      <span className="affiche" style={{ fontSize: size }}>
        « {text} »
      </span>
      <div className="flex items-end justify-between border-t border-bordure pt-2.5">
        <span className="text-[13px] text-texte-2">{date}</span>
        <span className={cn("signature transition-opacity", signed ? "opacity-100" : "opacity-25")}>{name}</span>
      </div>
    </div>
  );
}
