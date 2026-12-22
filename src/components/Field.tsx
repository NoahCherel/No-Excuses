import { useId, type ChangeEvent, type KeyboardEvent } from "react";

/** Champ avec libellé ; l'erreur s'affiche sous le champ, en une phrase. */
export function Field({
  label,
  value,
  onChange,
  error,
  multiline,
  placeholder,
  type = "text",
  autoComplete,
  inputMode,
  onBlur,
  onEnter,
  big,
  maxLength,
  max,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  error?: string | null;
  multiline?: boolean;
  placeholder?: string;
  type?: string;
  autoComplete?: string;
  inputMode?: "numeric" | "decimal" | "email" | "text";
  /** Date la plus tardive acceptée (champ de type date). */
  max?: string;
  onBlur?: () => void;
  onEnter?: () => void;
  big?: boolean;
  maxLength?: number;
}) {
  const id = useId();
  const errId = `${id}-err`;
  const common = {
    id,
    className: big ? "field affiche min-h-[72px] text-[40px] tracking-[.2em]" : "field",
    "aria-invalid": !!error,
    "aria-describedby": error ? errId : undefined,
    value,
    placeholder,
    onBlur,
    onChange: (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onChange(e.target.value),
    onKeyDown: (e: KeyboardEvent) => {
      if (e.key === "Enter" && onEnter && !multiline) onEnter();
    },
  };
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="libelle">
        {label}
      </label>
      {multiline ? (
        <textarea rows={2} {...common} />
      ) : (
        <input type={type} autoComplete={autoComplete} inputMode={inputMode} maxLength={maxLength} max={max} {...common} />
      )}
      {error && (
        <span id={errId} role="alert" className="text-[13px] text-echec">
          {error}
        </span>
      )}
    </div>
  );
}
