import { Options } from "@/components/Choices";
import { Sheet } from "@/components/ui/sheet";
import { instantDate } from "@/domain/dates";
import { capitalize, formatDate } from "@/domain/format";
import { closeSheet, useApp, type SheetState } from "@/store/app";
import { forgetMemoryItem } from "@/store/coach";
import { useCoachUi } from "./ui";

/** « Aller à une date » : le fil est continu, on saute à un jour. */
export function DatesSheet() {
  const thread = useApp((s) => s.thread);
  const days: string[] = [];
  for (const it of thread) {
    const d = instantDate(it.at);
    if (!days.includes(d)) days.push(d);
  }
  return (
    <Sheet open onClose={closeSheet} title="Aller à une date">
      <p className="m-0 text-[15px] text-texte-2">Le fil est continu. Choisis un jour.</p>
      <Options
        label="Jours du fil"
        items={days.map((d) => {
          const n = thread.filter((x) => instantDate(x.at) === d && (x.kind === "coach" || x.kind === "me")).length;
          return {
            key: d,
            title: capitalize(formatDate(d)),
            detail: `${n} message${n > 1 ? "s" : ""}`,
            onSelect: () => {
              closeSheet();
              useCoachUi.setState({ search: false, query: "" });
              setTimeout(() => document.getElementById(`jour-${d}`)?.scrollIntoView({ block: "start" }), 80);
            },
          };
        })}
      />
    </Sheet>
  );
}

/** Corriger une observation retenue par le coach. */
export function MemoryFixSheet({ sheet }: { sheet: SheetState }) {
  const item = useApp((s) => s.thread.find((x) => x.id === (sheet.itemId as string)));
  if (!item || item.kind !== "memory") return null;
  return (
    <Sheet open onClose={closeSheet} title="Corriger">
      <p className="m-0 text-[15px] text-texte-2">« {item.text} »</p>
      <Options
        label="C'est exact ?"
        items={[
          {
            key: "no",
            title: "C'est faux, oublie-la",
            detail: "Je la retire de ma mémoire.",
            onSelect: () => {
              forgetMemoryItem(item.id);
              closeSheet();
            },
          },
          { key: "ok", title: "C'est juste, garde-la", detail: "Je m'en resservirai.", onSelect: closeSheet },
        ]}
      />
    </Sheet>
  );
}
