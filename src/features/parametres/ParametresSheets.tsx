import { useState } from "react";
import { commitmentText } from "@/coach/settings";
import { Chips, Note } from "@/components/Choices";
import { Contract, HoldToSign } from "@/components/HoldToSign";
import { Field } from "@/components/Field";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { instantDate } from "@/domain/dates";
import { formatDate } from "@/domain/format";
import type { MemoryCategory } from "@/domain/types";
import { closeSheet, useApp, type SheetState } from "@/store/app";
import { saveMemory, signGoal } from "@/store/settings";
import { PauseForm } from "./Parametres";

const CATEGORIES: MemoryCategory[] = ["Habitudes", "Excuses", "Ce qui marche", "Contraintes"];

export function MemoryEditSheet({ sheet }: { sheet: SheetState }) {
  const m = useApp((s) => s.memories.find((x) => x.id === sheet.memoryId));
  const [cat, setCat] = useState<MemoryCategory>(m?.category ?? "Habitudes");
  const [text, setText] = useState(m?.text ?? "");
  const [err, setErr] = useState(false);
  return (
    <Sheet open onClose={closeSheet} title={m ? "Modifier l'observation" : "Ajouter une observation"}>
      <p className="m-0 text-[15px] text-texte-2">{m ? "Corrige-moi. Je m'en sers dès la prochaine relance." : "Tu la déclares, je m'en sers."}</p>
      <Chips label="Catégorie" items={CATEGORIES.map((c) => ({ key: c, label: c }))} value={cat} onChange={setCat} />
      <Field
        label="Observation"
        multiline
        value={text}
        onChange={(v) => {
          setText(v);
          setErr(false);
        }}
        error={err ? "Une phrase, au moins. Je ne retiens pas le vide." : null}
      />
      <Button onClick={() => (text.trim() ? saveMemory(m?.id ?? null, cat, text.trim()) : setErr(true))}>Enregistrer</Button>
      <Button variant="tertiary" onClick={closeSheet}>
        Annuler
      </Button>
    </Sheet>
  );
}

/** Nouvel engagement : changer l'objectif se signe, par appui long. */
export function EngageSheet({ sheet }: { sheet: SheetState }) {
  const n = sheet.goal as number;
  const now = useApp((s) => s.now);
  const firstName = useApp((s) => s.profile.firstName);
  const days = useApp((s) => s.program.length);
  const [holding, setHolding] = useState(false);
  return (
    <Sheet open onClose={closeSheet} title="Nouvel engagement">
      <p className="m-0 text-[15px] text-texte-2">Ton objectif change à partir de lundi prochain. Ta signature aussi.</p>
      <Contract text={commitmentText(n)} date={`Daté du ${formatDate(instantDate(now))} ${now.slice(0, 4)}`} name={firstName} signed={holding} />
      <HoldToSign onSigned={() => signGoal(n)} onHolding={setHolding} />
      {n !== days && (
        <Note>
          Ton programme compte {days} jour{days > 1 ? "s" : ""}. Ajuste-le, ou ajoute des séances pour en tenir {n}.
        </Note>
      )}
      <Button variant="tertiary" onClick={closeSheet}>
        Annuler
      </Button>
    </Sheet>
  );
}

export function PauseSheet() {
  return (
    <Sheet open onClose={closeSheet} title="Mode pause">
      <PauseForm />
    </Sheet>
  );
}
