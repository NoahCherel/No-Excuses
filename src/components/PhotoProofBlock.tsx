import { Camera, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { compressPhotoFile, readLocalPhoto, saveLocalPhoto } from "@/api/localVerification";
import { Button } from "@/components/ui/button";
import type { Session } from "@/domain/types";
import { isPhotoImported, photoProofLabel } from "@/domain/verification";
import { attachPhotoProof, removePhotoProof, toast, useApp } from "@/store/app";

/** Preuve photo optionnelle : visible uniquement si activée dans Paramètres > Vérification (ou déjà jointe). */
export function PhotoProofBlock({ session }: { session: Session }) {
  const v = useApp((s) => s.verification);
  const inputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    if (!session.photoProof || v.photoRetention === "jamais") {
      setPreview(null);
      return;
    }
    void readLocalPhoto(session.id).then((url) => {
      if (alive) setPreview(url);
    });
    return () => {
      alive = false;
    };
  }, [session.id, session.photoProof, v.photoRetention]);

  if (!v.photo && !session.photoProof) return null;

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    const imported = isPhotoImported(file.lastModified);
    let stored = false;
    if (v.photoRetention === "30") {
      const dataUrl = await compressPhotoFile(file);
      if (dataUrl) {
        await saveLocalPhoto(session.id, dataUrl);
        setPreview(dataUrl);
        stored = true;
      }
    }
    attachPhotoProof(session.id, imported);
    // On ne dit « enregistrée » que si l'image l'est vraiment.
    toast(
      v.photoRetention === "jamais"
        ? imported
          ? "Photo importée associée (non conservée)."
          : "Photo associée à la séance (non conservée)."
        : !stored
          ? "Photo associée, mais l'image n'a pas pu être gardée sur cet appareil."
          : imported
            ? "Photo importée associée à la séance."
            : "Photo enregistrée sur cet appareil.",
    );
    setBusy(false);
  };

  return (
    <div className="flex flex-col gap-2 rounded-carte border border-bordure bg-surface-1 p-3.5">
      <div className="flex items-center justify-between gap-2">
        <span className="libelle">Preuve photo · facultatif</span>
        {session.photoProof && (
          <button
            type="button"
            className="flex min-h-11 items-center gap-1 px-2 text-xs font-semibold text-texte-2"
            onClick={() => {
              removePhotoProof(session.id);
              setPreview(null);
              toast("Preuve photo retirée.");
            }}
          >
            <Trash2 size={14} aria-hidden="true" />
            <span>Retirer</span>
          </button>
        )}
      </div>
      {preview && <img src={preview} alt="Preuve de séance" className="max-h-48 w-full rounded-bouton object-cover" />}
      {session.photoProof ? (
        <span className="text-[13px] text-texte-2">
          {photoProofLabel(session.photoProof)}
          {v.photoRetention === "jamais" ? " · image non conservée" : " · gardée 30 jours sur cet appareil"}
        </span>
      ) : (
        <>
          <input
            ref={inputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              void onFile(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <Button variant="secondary" size="sm" disabled={busy} onClick={() => inputRef.current?.click()}>
            <Camera size={16} aria-hidden="true" />
            <span>{busy ? "Préparation…" : "Joindre une photo"}</span>
          </Button>
          <span className="text-xs text-texte-2">Reste uniquement sur cet appareil. Jamais envoyée sur le serveur ni à l'IA.</span>
        </>
      )}
    </div>
  );
}
