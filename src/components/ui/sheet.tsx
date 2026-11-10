import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Feuille modale : monte du bas sur iPhone, modale centrée sur ordinateur.
 * Se ferme par la croix, le fond ou Échap. `side` la place en panneau à droite sur ordinateur.
 */
export function Sheet({
  open,
  onClose,
  title,
  children,
  side = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  side?: boolean;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={(o) => !o && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="anim-in fixed inset-0 z-40 bg-black/65" />
        <Dialog.Content
          aria-describedby={undefined}
          className={cn(
            "anim-up scroll fixed inset-x-0 bottom-0 z-40 mx-auto flex max-h-[91dvh] w-full max-w-[430px] flex-col gap-3.5 overflow-y-auto rounded-t-carte border-t border-bordure bg-surface-1 px-5 pt-2 pb-[max(34px,env(safe-area-inset-bottom))]",
            "lg:top-1/2 lg:bottom-auto lg:max-h-[88dvh] lg:w-[520px] lg:max-w-none lg:-translate-y-1/2 lg:rounded-carte lg:border",
            side && "lg:top-0 lg:right-0 lg:left-auto lg:h-full lg:max-h-none lg:w-[420px] lg:translate-y-0 lg:rounded-none lg:border-0 lg:border-l",
          )}
        >
          <div aria-hidden="true" className="h-1 w-10 self-center rounded-sm bg-contour lg:hidden" />
          <div className="flex items-start justify-between gap-3">
            <Dialog.Title className="affiche m-0 mt-1.5 text-[28px]">{title}</Dialog.Title>
            <Dialog.Close aria-label="Fermer" className="flex size-11 flex-none items-center justify-center rounded-full border border-contour">
              <X size={18} aria-hidden="true" />
            </Dialog.Close>
          </div>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** Modale d'alerte centrée (confirmation destructive, confrontation). */
export function AlertModal({
  open,
  onClose,
  title,
  tone = "neutre",
  titleClassName,
  before,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  tone?: "neutre" | "echec" | "tension";
  /** Classes du titre visible (grand titre d'affiche). */
  titleClassName: string;
  /** Contenu placé avant le titre (pastille). */
  before?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={(o) => !o && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="anim-in fixed inset-0 z-[45] bg-black/80" />
        <Dialog.Content
          role="alertdialog"
          aria-describedby={undefined}
          className={cn(
            "anim-in fixed top-1/2 left-1/2 z-[45] flex w-[calc(100%-40px)] max-w-[480px] -translate-x-1/2 -translate-y-1/2 flex-col gap-3.5 rounded-carte border bg-surface-1 p-5",
            tone === "echec" ? "border-echec" : tone === "tension" ? "border-tension" : "border-bordure",
          )}
        >
          {before}
          <Dialog.Title className={cn("affiche m-0", titleClassName)}>{title}</Dialog.Title>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
