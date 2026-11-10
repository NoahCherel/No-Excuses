import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { authApi } from "@/api";
import { Field } from "@/components/Field";
import { Button } from "@/components/ui/button";
import { setConditions, toast, useApp } from "@/store/app";
import { resetAll } from "@/store/demo";
import { demoMode } from "@/api/mode";

/** Session expirée (ou déconnexion) : reconnexion par code, puis retour à l'écran en cours. */
export function SessionGate() {
  const cond = useApp((s) => s.conditions);
  const email = useApp((s) => s.profile.email);
  const demo = useApp((s) => s.demoOpen);
  const [code, setCode] = useState("");
  const [err, setErr] = useState<string | null>(null);
  if (!cond.expired || demo) return null;
  const check = async () => {
    if (code.length !== 6) return setErr("Il faut les 6 chiffres. Ni plus, ni moins.");
    const r = await authApi.verify(code, email);
    if (r === "expire") return setErr("Ce code a expiré. Demande-en un autre.");
    if (r === "faux") return setErr("Ce code ne marche pas. Vérifie le dernier e-mail reçu.");
    setCode("");
    setConditions({ expired: false, loggedOut: false });
    toast("Reconnecté. Tu es revenu où tu étais.");
  };
  return (
    <div role="dialog" aria-modal="true" aria-label={cond.loggedOut ? "Déconnecté" : "Session expirée"} className="anim-in fixed inset-0 z-50 overflow-y-auto bg-fond">
      <div className="mx-auto flex max-w-[430px] flex-col gap-4 px-5 pt-[78px] pb-[34px]">
        <span className="libelle">{cond.loggedOut ? "Déconnecté" : "Session expirée"}</span>
        <h1 className="affiche m-0 text-[56px]">{cond.loggedOut ? "Reviens quand tu veux. Je t'attends." : "Reconnecte-toi. Je garde ta place."}</h1>
        <p className="m-0 text-texte-2">
          Code à 6 chiffres envoyé à {email}.{cond.loggedOut ? "" : " Tu reviens ensuite là où tu étais."}
        </p>
        <Field
          label="Code"
          big
          inputMode="numeric"
          autoComplete="one-time-code"
          placeholder="000000"
          maxLength={6}
          value={code}
          onChange={(v) => {
            setCode(v.replace(/\D/g, "").slice(0, 6));
            setErr(null);
          }}
          onEnter={check}
          error={err}
        />
        <span className="text-[13px] text-texte-2">Démo : 123456 passe, 000000 a expiré, le reste est faux.</span>
        <Button onClick={check}>Valider le code</Button>
        <Button variant="tertiary" onClick={() => toast("Code renvoyé. Il expire dans 10 minutes.")}>
          Renvoyer le code
        </Button>
      </div>
    </div>
  );
}

/** Compte supprimé : tout est effacé. */
export function DeletedScreen() {
  const deleted = useApp((s) => s.deleted);
  const navigate = useNavigate();
  if (!deleted) return null;
  return (
    <div className="anim-in fixed inset-0 z-[60] bg-fond">
      <div className="mx-auto flex h-full max-w-[430px] flex-col gap-4 px-5 pt-[78px] pb-[34px]">
        <span className="libelle">Compte supprimé</span>
        <h1 className="affiche m-0 text-[56px]">C'est effacé. Tout.</h1>
        <p className="m-0 text-texte-2">Séances, excuses, conversations et mémoire du coach sont supprimées. Aucune copie gardée.</p>
        <div className="flex-1" />
        <Button
          onClick={() => {
            if (demoMode) resetAll();
            useApp.setState({ deleted: false });
            navigate(demoMode ? "/entree/installation" : "/entree/connexion");
          }}
        >
          Recommencer à zéro
        </Button>
      </div>
    </div>
  );
}
