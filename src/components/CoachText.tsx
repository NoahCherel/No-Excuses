import type { ReactNode } from "react";
import { typo } from "@/domain/format";

/**
 * Texte du coach mis en forme : paragraphes, listes à puces ou numérotées, mots en gras.
 * Le coach écrit du texte simple (« - » en début de ligne, **gras**) ; rien d'autre n'est interprété.
 */

type Block = { kind: "p"; text: string } | { kind: "ul" | "ol"; items: string[] };

/** Découpe le texte en paragraphes et en listes. Exporté pour les tests. */
export function blocksOf(text: string): Block[] {
  const blocks: Block[] = [];
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    const bullet = /^[-•]\s+(.*)$/.exec(line);
    const number = /^\d{1,2}[.)]\s+(.*)$/.exec(line);
    const kind = bullet ? "ul" : number ? "ol" : "p";
    const content = (bullet ?? number)?.[1] ?? line;
    const last = blocks.at(-1);
    if (kind !== "p" && last?.kind === kind) last.items.push(content);
    else if (kind === "p") blocks.push({ kind: "p", text: content });
    else blocks.push({ kind, items: [content] });
  }
  return blocks;
}

/** **gras** → <strong>. Une étoile seule ou une paire non fermée reste du texte. */
function inline(text: string): ReactNode[] {
  return typo(text).split(/(\*\*[^*]+\*\*)/g).map((part, i) => (/^\*\*[^*]+\*\*$/.test(part) ? <strong key={i}>{part.slice(2, -2)}</strong> : part));
}

export function CoachText({ text }: { text: string }) {
  const blocks = blocksOf(text);
  if (blocks.length === 1 && blocks[0]!.kind === "p") return <span>{inline(blocks[0]!.text)}</span>;
  return (
    <div className="flex flex-col gap-2">
      {blocks.map((b, i) =>
        b.kind === "p" ? (
          <p key={i} className="m-0">
            {inline(b.text)}
          </p>
        ) : b.kind === "ul" ? (
          <ul key={i} className="m-0 flex list-none flex-col gap-1.5 p-0">
            {b.items.map((x, k) => (
              <li key={k} className="flex gap-2">
                <span aria-hidden="true" className="mt-[9px] size-1.5 flex-none rounded-full bg-accent" />
                <span>{inline(x)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <ol key={i} className="m-0 flex list-none flex-col gap-1.5 p-0">
            {b.items.map((x, k) => (
              <li key={k} className="flex gap-2">
                <span aria-hidden="true" className="affiche w-5 flex-none text-accent">
                  {k + 1}
                </span>
                <span>{inline(x)}</span>
              </li>
            ))}
          </ol>
        ),
      )}
    </div>
  );
}
