import { useEffect, useState, type ComponentType } from "react";
import { Button } from "@/components/ui/button";

/**
 * Écran chargé à la demande : son code arrive au premier passage, ou d'avance (`preload`). Une fois chargé, il
 * s'affiche sans attente. Hors ligne, il vient de la copie gardée par le service worker, comme le reste de l'app.
 */
export function lazyPage<P extends object>(load: () => Promise<ComponentType<P>>) {
  let Loaded: ComponentType<P> | null = null;
  let pending: Promise<void> | null = null;
  const preload = () =>
    (pending ??= load().then(
      (c) => {
        Loaded = c;
      },
      (err: unknown) => {
        pending = null;
        throw err;
      },
    ));

  function Page(props: P) {
    const [, setReady] = useState(!!Loaded);
    const [tries, setTries] = useState(0);
    const [failed, setFailed] = useState(false);
    useEffect(() => {
      if (Loaded) return;
      let alive = true;
      setFailed(false);
      preload().then(
        () => alive && setReady(true),
        // Deux échecs de suite, réseau présent : une version plus récente est en ligne, on repart d'elle.
        () => alive && (tries > 0 && navigator.onLine ? window.location.reload() : setFailed(true)),
      );
      return () => {
        alive = false;
      };
    }, [tries]);
    if (Loaded) return <Loaded {...props} />;
    if (!failed) return null;
    return (
      <div role="alert" className="fixed inset-x-5 top-1/3 z-[70] mx-auto flex max-w-[390px] flex-col gap-3 rounded-carte border border-contour bg-surface-1 p-5">
        <span className="font-semibold">Cet écran n'a pas pu se charger.</span>
        <span className="text-sm text-texte-2">Vérifie le réseau, puis réessaie. Rien n'est perdu.</span>
        <Button onClick={() => setTries((n) => n + 1)}>Réessayer</Button>
      </div>
    );
  }
  return Object.assign(Page, { preload });
}

const entree = () => import("@/features/entree/Entree");
const seance = () => import("@/features/workout/Workout");

export const Seances = lazyPage(() => import("@/features/seances/Seances").then((m) => m.Seances));
export const Coach = lazyPage(() => import("@/features/coach/Coach").then((m) => m.Coach));
export const Historique = lazyPage(() => import("@/features/historique/Historique").then((m) => m.Historique));
export const BilanHebdo = lazyPage(() => import("@/features/historique/BilanHebdo").then((m) => m.BilanHebdo));
export const Parametres = lazyPage(() => import("@/features/parametres/Parametres").then((m) => m.Parametres));
export const Workout = lazyPage(() => seance().then((m) => m.Workout));
export const Recap = lazyPage(() => import("@/features/workout/Recap").then((m) => m.Recap));
export const Interpellation = lazyPage(() => import("@/features/interpellation/Interpellation").then((m) => m.Interpellation));
export const LockScreen = lazyPage(() => import("@/features/interpellation/LockScreen").then((m) => m.LockScreen));
export const Installation = lazyPage(() => entree().then((m) => m.Installation));
export const Connexion = lazyPage(() => entree().then((m) => m.Connexion));
export const Onboarding = lazyPage(() => entree().then((m) => m.Onboarding));
export const Signature = lazyPage(() => entree().then((m) => m.Signature));
export const Relances = lazyPage(() => entree().then((m) => m.Relances));
export const SheetHost = lazyPage(() => import("@/features/sheets/SessionSheets").then((m) => m.SheetHost));

/** Tout le reste de l'app, une fois l'accueil affiché : la navigation n'attend plus, et l'app est complète si le réseau tombe. */
export const preloadPages = () =>
  Promise.all([SheetHost, Workout, Seances, Coach, Recap, Interpellation, Historique, BilanHebdo, Parametres, LockScreen, Installation, Connexion, Onboarding, Signature, Relances].map((p) => p.preload())).then(() => {});
