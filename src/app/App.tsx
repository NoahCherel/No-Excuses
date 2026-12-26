import { useEffect, useState } from "react";
import { BrowserRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { Analytics } from "@vercel/analytics/react";
import { Monogram } from "@/components/Monogram";
import { brand } from "@/config/brand";
import { DemoPanel, DemoPill, demoEnabled } from "@/demo/DemoPanel";
import { Accueil } from "@/features/accueil/Accueil";
import { isStandalone } from "@/features/entree/state";
import { DeletedScreen, SessionGate } from "./Gates";
import { MomentHost } from "./MomentHost";
import { demoMode } from "@/api/mode";
import { tickReal, tickSecond, useApp } from "@/store/app";
import { bootAccount, refreshAccount } from "@/store/account";
import { useEntree } from "@/features/entree/state";
import { Layout } from "./Layout";
import { useWarmMedia } from "./warmMedia";
import { BilanHebdo, Coach, Connexion, Historique, Installation, Interpellation, LockScreen, Onboarding, Parametres, preloadPages, Recap, Relances, Seances, SheetHost, Signature, Workout } from "./pages";
import { BannerHost, ConfirmHost, ConfrontationHost, ToastHost } from "./Overlays";

/** Horloge : simulée en démo (une minute par minute réelle), réelle sur un vrai compte. */
function useClock() {
  useEffect(() => {
    const t = setInterval(() => {
      const s = useApp.getState();
      if (demoMode) {
        if (!s.demoOpen) tickSecond();
      } else if (s.account === "ok") tickReal();
    }, 1000);
    // Retour au premier plan (ou toucher d'une notification) : l'état du serveur est rechargé.
    const back = () => {
      if (document.visibilityState === "visible") void refreshAccount();
    };
    document.addEventListener("visibilitychange", back);
    window.addEventListener("online", back);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("online", back);
    };
  }, []);
}

/** Lancement : monogramme bleu sur fond sombre, puis chargement des données. */
function useBoot() {
  const [phase, setPhase] = useState<"launch" | "ready">("launch");
  useEffect(() => {
    let alive = true;
    const started = Date.now();
    bootAccount().then((r) => {
      if (!alive) return;
      if (r.email) useEntree.setState({ email: r.email });
      const wait = Math.max(0, 700 - (Date.now() - started));
      setTimeout(() => alive && setPhase("ready"), wait);
    });
    return () => {
      alive = false;
    };
  }, []);
  return phase;
}

const iosSafari = () => {
  const ua = navigator.userAgent;
  return /iPhone|iPod/.test(ua) && /Safari/.test(ua) && !/CriOS|FxiOS/.test(ua);
};

/**
 * Sans compte connecté : l'entrée (le guide d'installation d'abord dans Safari sur iPhone).
 * Compte créé mais pas encore rempli : l'onboarding.
 */
function AccountGuard() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const account = useApp((s) => s.account);
  useEffect(() => {
    if (account === "anonyme" && !pathname.startsWith("/entree")) navigate(iosSafari() && !isStandalone() ? "/entree/installation" : "/entree/connexion", { replace: true });
    // Déjà connecté (copie locale, session encore valide) : pas d'écran de connexion.
    if (account === "ok" && ["/entree/connexion", "/entree/installation"].includes(pathname)) navigate("/", { replace: true });
    if (account === "onboarding" && !["/entree/inscription", "/entree/signature", "/entree/relances"].includes(pathname)) navigate("/entree/inscription", { replace: true });
  }, [account, pathname, navigate]);
  return null;
}

function ScrollTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

export function App() {
  const phase = useBoot();
  useClock();
  useWarmMedia(phase === "ready");
  if (phase === "launch") {
    return (
      <div className="fixed inset-0 z-[55] flex items-center justify-center bg-fond">
        <Monogram size={120} tile={false} label={brand.name} />
      </div>
    );
  }
  return (
    <BrowserRouter>
      <AppShell />
    </BrowserRouter>
  );
}

/** Les feuilles modales : leur code n'est demandé qu'à la première ouverture (ou d'avance, après l'accueil). */
function Sheets() {
  const open = useApp((s) => !!s.sheet);
  return open ? <SheetHost /> : null;
}

/** Routes et couches communes (feuilles, modales, bandeau, confirmations). Réutilisé par les tests de parcours. */
export function AppShell() {
  useEffect(() => {
    // Hors connexion ou en échec : chaque écran réessaiera quand on l'ouvrira.
    const t = setTimeout(() => void preloadPages().catch(() => {}), 1200);
    return () => clearTimeout(t);
  }, []);
  return (
    <>
      <ScrollTop />
      <AccountGuard />
      <a href="#contenu" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[80] focus:rounded-bouton focus:bg-texte focus:px-3 focus:py-2 focus:text-fond">
        Aller au contenu
      </a>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Accueil />} />
          <Route path="seances" element={<Seances />} />
          <Route path="coach" element={<Coach />} />
          <Route path="historique" element={<Historique />} />
          <Route path="parametres" element={<Parametres />} />
          <Route path="parametres/:section" element={<Parametres />} />
        </Route>
        <Route path="interpellation" element={<Interpellation />} />
        <Route path="verrouille" element={<LockScreen />} />
        <Route path="seance/:id" element={<Workout />} />
        <Route path="recap/:id" element={<Recap />} />
        <Route path="bilan-hebdo" element={<BilanHebdo />} />
        <Route path="entree/installation" element={<Installation />} />
        <Route path="entree/connexion" element={<Connexion />} />
        <Route path="entree/inscription" element={<Onboarding />} />
        <Route path="entree/signature" element={<Signature />} />
        <Route path="entree/relances" element={<Relances />} />
        <Route path="*" element={<Accueil />} />
      </Routes>
      <Sheets />
      <ConfrontationHost />
      <ConfirmHost />
      <BannerHost />
      <ToastHost />
      <MomentHost />
      <SessionGate />
      <DeletedScreen />
      {demoEnabled() && (
        <>
          <DemoPill />
          <DemoPanel />
        </>
      )}
      <Analytics />
    </>
  );
}
