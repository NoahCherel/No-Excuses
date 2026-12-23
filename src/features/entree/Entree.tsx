import { ChevronLeft, LoaderCircle } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { authApi } from "@/api";
import { PERSONALITIES, preview, SPORT_GOALS, TONES } from "@/coach/settings";
import { Chips, Options } from "@/components/Choices";
import { Field } from "@/components/Field";
import { Contract, HoldToSign } from "@/components/HoldToSign";
import { Monogram } from "@/components/Monogram";
import { Stepper } from "@/components/Stepper";
import { Toggle } from "@/components/Toggle";
import { Button } from "@/components/ui/button";
import { brand } from "@/config/brand";
import { capitalize, DAY_LONG, formatDateYear, formatDuration, formatTime } from "@/domain/format";
import { minutesToTime, timeToMinutes } from "@/domain/dates";
import { inQuietHours } from "@/domain/reminders";
import { LEVELS } from "@/domain/progression";
import type { Weekday } from "@/domain/types";
import { cn } from "@/lib/utils";
import { toast } from "@/store/app";
import { afterSignIn, takeReturnTo } from "@/store/account";
import { demoMode } from "@/api/mode";
import { enablePush, pushSupported } from "@/api/push";
import { engagementOf, finishEntry, isDesktop, signupDate, timeOf, useEntree } from "./state";

function Screen({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <main className={cn("anim-in scroll mx-auto flex min-h-dvh max-w-[430px] flex-col gap-4 px-5 pt-[max(64px,env(safe-area-inset-top))] pb-[max(34px,env(safe-area-inset-bottom))] lg:my-6 lg:min-h-[820px] lg:rounded-[24px] lg:border lg:border-bordure lg:pt-10", className)}>
      {children}
    </main>
  );
}

/* ---------- 1. Installation (Safari sur iPhone) ---------- */

function Illustration({ step }: { step: 1 | 2 | 3 }) {
  return (
    <svg width="120" height="90" viewBox="0 0 120 90" aria-hidden="true" className="flex-none rounded-2xl bg-surface-2">
      {step === 1 && (
        <>
          <rect x="14" y="10" width="92" height="36" rx="6" className="fill-surface-1" />
          <path d="M24 20h50M24 28h64M24 36h40" className="stroke-contour" strokeWidth="3" strokeLinecap="round" />
          <rect x="8" y="54" width="104" height="28" rx="8" className="fill-bordure" />
          <path d="M24 63l-4 5 4 5M34 63l4 5-4 5M80 62h9v11h-9zM96 62h8v8h-8z" fill="none" className="stroke-texte-2" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="60" cy="68" r="11" fill="none" className="stroke-accent" strokeWidth="2" />
          <path d="M55 66v7h10v-7M60 60v9M57 63l3-3 3 3" fill="none" className="stroke-accent" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
      {step === 2 && (
        <>
          <rect x="10" y="8" width="100" height="78" rx="10" className="fill-surface-1" />
          <path d="M20 22h44M20 40h52M20 76h38" className="stroke-contour" strokeWidth="3" strokeLinecap="round" />
          <path d="M88 16h10v10H88zM88 34h10v10H88zM88 70h10v10H88z" fill="none" className="stroke-contour" strokeWidth="2" />
          <rect x="14" y="50" width="92" height="16" rx="5" className="fill-accent/15 stroke-accent" strokeWidth="1.5" />
          <path d="M20 58h50" className="stroke-accent" strokeWidth="3" strokeLinecap="round" />
          <path d="M88 53h10v10H88zM93 55.5v5M90.5 58h5" fill="none" className="stroke-accent" strokeWidth="1.8" strokeLinecap="round" />
        </>
      )}
      {step === 3 && (
        <>
          {[
            [18, 12],
            [40, 12],
            [62, 12],
            [84, 12],
            [18, 36],
            [40, 36],
            [84, 36],
            [18, 60],
            [40, 60],
          ].map(([x, y]) => (
            <rect key={`${x}-${y}`} x={x} y={y} width="18" height="18" rx="5" className="fill-bordure" />
          ))}
          <circle cx="71" cy="45" r="15" fill="none" className="stroke-accent" strokeWidth="1.5" opacity=".5" />
          <rect x="62" y="36" width="18" height="18" rx="5" className="fill-accent" />
          <path d="M66 50V40h3l4 6v-6h3v10h-3l-4-6v6z" className="fill-sur-accent" />
        </>
      )}
    </svg>
  );
}

/** Le push iPhone exige l'app sur l'écran d'accueil : le guide montre le menu Partager pas à pas. */
export function Installation() {
  const navigate = useNavigate();
  const [launch, setLaunch] = useState(false);
  useEffect(() => {
    if (!launch) return;
    const t = setTimeout(() => navigate("/entree/connexion"), 900);
    return () => clearTimeout(t);
  }, [launch, navigate]);
  if (launch)
    return (
      <div className="fixed inset-0 z-[55] flex items-center justify-center bg-fond">
        <Monogram size={120} tile={false} label={brand.name} />
      </div>
    );
  const steps: [1 | 2 | 3, string, string][] = [
    [1, "Touche Partager", "En bas de Safari : le carré avec la flèche vers le haut."],
    [2, "« Sur l'écran d'accueil »", "Fais défiler la liste si besoin, puis touche Ajouter."],
    [3, "Ouvre-moi depuis l'icône", "Plus de Safari autour : c'est là que je peux t'écrire."],
  ];
  return (
    <Screen className="gap-5">
      <Monogram size={56} label={brand.name} />
      <div className="flex flex-col gap-2">
        <h1 className="affiche m-0 text-[56px]">Installe-moi d'abord.</h1>
        <p className="m-0 text-texte-2">Sur iPhone, je ne peux te relancer que depuis ton écran d'accueil. Trois gestes, une seule fois.</p>
      </div>
      <ol className="m-0 flex list-none flex-col gap-5 p-0">
        {steps.map(([n, t, d]) => (
          <li key={n} className="flex items-center gap-3.5">
            <Illustration step={n} />
            <div className="flex flex-col gap-0.5">
              <span className="affiche text-[28px] text-accent">{n}</span>
              <span className="font-semibold">{t}</span>
              <span className="text-[13px] text-texte-2">{d}</span>
            </div>
          </li>
        ))}
      </ol>
      <p className="m-0 text-[13px] text-texte-2">Il faut iOS 16.4 ou plus.</p>
      <div className="flex-1" />
      <Button onClick={() => setLaunch(true)}>C'est fait, j'ouvre l'icône</Button>
      <Button variant="tertiary" onClick={() => navigate("/entree/connexion")}>
        Je suis sur ordinateur
      </Button>
    </Screen>
  );
}

/* ---------- 2. Connexion par code ---------- */

/** E-mail, puis code à 6 chiffres. Pas de lien magique : il s'ouvrirait dans Safari, hors de l'app installée. */
export function Connexion() {
  const navigate = useNavigate();
  const email = useEntree((s) => s.email);
  const [step, setStep] = useState<"email" | "code">("email");
  const [err, setErr] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [code, setCode] = useState("");
  const [cerr, setCerr] = useState<string | null>(null);
  const [resendAt, setResendAt] = useState(0);
  const [, tick] = useState(0);
  useEffect(() => {
    if (step !== "code") return;
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [step]);

  const send = async () => {
    const v = email.trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) return setErr(v ? "Ça ne ressemble pas à un e-mail. Vérifie l'arobase et le point." : "Il me faut ton e-mail.");
    setSending(true);
    setErr(null);
    const failed = await trySend(v);
    setSending(false);
    if (failed) return setErr(failed);
    setStep("code");
    setCode("");
    setCerr(null);
    setResendAt(Date.now() + 30000);
  };
  const check = async () => {
    if (code.length !== 6) return setCerr("Il faut les 6 chiffres. Ni plus, ni moins.");
    const r = await authApi.verify(code, email.trim());
    if (r === "expire") return setCerr("Ce code a expiré. Demande-en un autre.");
    if (r === "faux") return setCerr("Ce code ne marche pas. Vérifie le dernier e-mail reçu.");
    const next = await afterSignIn();
    if (next === "ok") return navigate(takeReturnTo() ?? "/", { replace: true });
    useEntree.setState({ step: 1, email: email.trim() });
    navigate("/entree/inscription");
  };
  const wait = Math.max(0, Math.ceil((resendAt - Date.now()) / 1000));

  if (step === "email")
    return (
      <Screen className="pt-[78px]">
        <span className="libelle">Connexion</span>
        <h1 className="affiche m-0 text-[56px]">Ton e-mail. Je t'envoie un code.</h1>
        <p className="m-0 text-texte-2">Pas de mot de passe : un code à 6 chiffres, valable 10 minutes. Ensuite, tu restes connecté.</p>
        <Field
          label="E-mail"
          type="email"
          inputMode="email"
          autoComplete="email"
          placeholder="toi@exemple.fr"
          value={email}
          onChange={(v) => {
            useEntree.setState({ email: v });
            setErr(null);
          }}
          onEnter={send}
          error={err}
        />
        <Button disabled={sending} onClick={send}>
          {sending && <LoaderCircle size={20} className="spin" aria-hidden="true" />}
          <span>{sending ? "Envoi du code" : "Recevoir le code"}</span>
        </Button>
      </Screen>
    );
  return (
    <Screen className="pt-[78px]">
      <button type="button" onClick={() => setStep("email")} className="-mt-6 -ml-2.5 flex min-h-11 items-center gap-0.5 self-start pr-2.5 pl-1 text-[15px] font-semibold">
        <ChevronLeft size={22} aria-hidden="true" />
        <span>Changer d'e-mail</span>
      </button>
      <h1 className="affiche m-0 text-[56px]">Six chiffres. Dans ta boîte mail.</h1>
      <p className="m-0 text-texte-2">Envoyé à {email.trim()}. Regarde aussi dans les indésirables.</p>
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
          setCerr(null);
        }}
        onEnter={check}
        error={cerr}
      />
      <Button onClick={check}>Valider le code</Button>
      <Button
        variant="tertiary"
        disabled={wait > 0}
        onClick={async () => {
          setResendAt(Date.now() + 30000);
          setCode("");
          setCerr(null);
          const failed = await trySend(email.trim());
          if (failed) return setCerr(failed);
          toast("Nouveau code envoyé. Il expire dans 10 minutes.");
        }}
      >
        {wait > 0 ? `Renvoyer le code dans 0:${String(wait).padStart(2, "0")}` : "Renvoyer le code"}
      </Button>
      {demoMode && <p className="m-0 text-[13px] text-texte-2">Démo : 123456 passe, 000000 a expiré, le reste est faux.</p>}
    </Screen>
  );
}

/** Envoie le code ; renvoie le message à afficher si l'envoi échoue (limite d'e-mails, réseau). */
async function trySend(email: string): Promise<string | null> {
  try {
    await authApi.sendCode(email);
    return null;
  } catch (e) {
    const err = e as { status?: number; message?: string };
    if (err.status === 429 || /rate limit|security purposes/i.test(err.message ?? ""))
      return "Trop de codes demandés d'un coup. Attends quelques minutes et réessaie.";
    return "Le code n'est pas parti. Vérifie ta connexion et réessaie.";
  }
}

/* ---------- 3. Onboarding en sept étapes ---------- */

const step30 = (m: number, d: number) => Math.max(360, Math.min(1380, m + d));

/** Sept étapes, moins de deux minutes, avec barre de progression et retour possible. */
export function Onboarding() {
  const navigate = useNavigate();
  const o = useEntree();
  const [err, setErr] = useState(false);
  const set = useEntree.setState;
  const st = o.step;
  const next = () => {
    setErr(false);
    set({ step: st + 1 });
  };
  const n = o.days.length;
  let q = "";
  let sub: string | undefined;
  let body: ReactNode = null;
  let nextLabel = "Continuer";
  let nextOff = false;
  let onNext = next;

  if (st === 1) {
    q = "Je ne vais pas te motiver. Je vais vérifier que tu fais ce que tu dis.";
    sub = "Sept questions, moins de deux minutes. Ensuite, tu signes.";
    nextLabel = "Commencer";
  } else if (st === 2) {
    q = "Ton prénom ?";
    sub = "Je m'en sers pour te parler. Et pour ta signature.";
    onNext = () => (o.firstName.trim() ? next() : setErr(true));
    body = (
      <Field
        label="Prénom"
        autoComplete="given-name"
        value={o.firstName}
        onChange={(v) => {
          set({ firstName: v });
          setErr(false);
        }}
        onEnter={onNext}
        error={err ? "Il me faut un prénom. Même un surnom." : null}
      />
    );
  } else if (st === 3) {
    q = "Tu viens chercher quoi ?";
    sub = "Une seule réponse. Tu pourras la changer.";
    nextOff = !o.goal;
    // L'étape « objectif » passe seule à la suivante après le choix.
    body = (
      <Options
        items={SPORT_GOALS.map((g) => ({
          key: g,
          title: g,
          selected: o.goal === g,
          onSelect: () => {
            set({ goal: g });
            setTimeout(() => useEntree.getState().step === 3 && set({ step: 4 }), 260);
          },
        }))}
      />
    );
  } else if (st === 4) {
    q = "Quels jours tu y vas ?";
    sub = "Ton programme habituel. L'objectif s'en déduit.";
    nextOff = !n;
    body = (
      <>
        <Chips
          label="Jours"
          multi
          items={([0, 1, 2, 3, 4, 5, 6] as Weekday[]).map((d) => ({ key: d, label: capitalize(DAY_LONG[d]!) }))}
          value={o.days}
          onChange={(d) => set({ days: o.days.includes(d) ? o.days.filter((x) => x !== d) : [...o.days, d] })}
        />
        <span className={cn("affiche text-[40px]", n ? "text-accent" : "text-texte-2")} aria-live="polite">
          {n ? `${n} séance${n > 1 ? "s" : ""} par semaine` : "Aucun jour"}
        </span>
        {n > 5 && <p className="m-0 text-sm text-tension">Plus de cinq par semaine pour reprendre : c'est ambitieux. Tu tiendras ?</p>}
        {n === 1 && <p className="m-0 text-sm text-tension">Une seule par semaine : c'est un début. Je la surveillerai.</p>}
      </>
    );
  } else if (st === 5) {
    q = "À quelle heure ?";
    sub = "Une heure précise, pas « en fin de journée ». Je te relance en fonction.";
    const days = o.days.slice().sort((a, b) => a - b);
    body = (
      <>
        <Toggle label="Même heure tous les jours" on={o.sameTime} onToggle={() => set({ sameTime: !o.sameTime })} />
        {o.sameTime ? (
          <Stepper label="Heure" value={formatTime(minutesToTime(o.time))} onMinus={() => set({ time: step30(o.time, -30) })} onPlus={() => set({ time: step30(o.time, 30) })} />
        ) : (
          days.map((d) => (
            <Stepper
              key={d}
              label={capitalize(DAY_LONG[d]!)}
              value={formatTime(minutesToTime(timeOf(o, d)))}
              onMinus={() => set({ times: { ...o.times, [d]: step30(timeOf(o, d), -30) } })}
              onPlus={() => set({ times: { ...o.times, [d]: step30(timeOf(o, d), 30) } })}
            />
          ))
        )}
        <Stepper label="Durée habituelle" value={formatDuration(o.duration)} onMinus={() => set({ duration: Math.max(30, o.duration - 15) })} onPlus={() => set({ duration: Math.min(180, o.duration + 15) })} />
      </>
    );
  } else if (st === 6) {
    q = "Ta salle, ton niveau ?";
    sub = "Le niveau règle tes charges de départ. Ta première séance les corrige.";
    onNext = () => (o.gym.trim() ? next() : setErr(true));
    body = (
      <>
        <Field
          label="Nom de la salle"
          autoComplete="organization"
          value={o.gym}
          onChange={(v) => {
            set({ gym: v });
            setErr(false);
          }}
          onEnter={onNext}
          error={err ? "Le nom de ta salle, même approximatif." : null}
        />
        <Options label="Niveau" items={LEVELS.map(([k, t, d]) => ({ key: k, title: t, detail: d, selected: o.level === k, onSelect: () => set({ level: k }) }))} />
      </>
    );
  } else {
    q = "Ton coach. Choisis comment il te parle.";
    const first = minutesToTime(timeOf(o, o.days.slice().sort((a, b) => a - b)[0] ?? 0));
    nextLabel = "Voir mon engagement";
    onNext = () => navigate("/entree/signature");
    body = (
      <>
        <Options label="Personnalité" items={PERSONALITIES.map(([k, t, d]) => ({ key: k, title: t, detail: d, selected: o.personality === k, onSelect: () => set({ personality: k }) }))} />
        <Chips label="Ton" items={TONES.map(([k, l]) => ({ key: k, label: l }))} value={o.tone} onChange={(t) => set({ tone: t })} />
        <div className="flex flex-col gap-2 rounded-carte bg-surface-2 p-4" aria-live="polite">
          <span className="libelle">Aperçu · relance de {formatTime(minutesToTime(timeToMinutes(first) - 90))}</span>
          <span className="affiche text-[28px]">{preview(o.personality, o.tone, { time: first, mondays: { reported: 0, total: 0 } })}</span>
        </div>
      </>
    );
  }

  return (
    <main className="anim-in mx-auto flex h-dvh max-w-[430px] flex-col gap-4 px-5 pt-[max(54px,env(safe-area-inset-top))] pb-[max(34px,env(safe-area-inset-bottom))] lg:my-6 lg:h-[820px] lg:rounded-[24px] lg:border lg:border-bordure lg:pt-8">
      <div className="flex items-center gap-2.5">
        <button
          type="button"
          aria-label="Étape précédente"
          disabled={st === 1}
          onClick={() => {
            setErr(false);
            set({ step: Math.max(1, st - 1) });
          }}
          className="flex size-11 flex-none items-center justify-center rounded-full border border-contour disabled:invisible"
        >
          <ChevronLeft size={22} aria-hidden="true" />
        </button>
        <div role="progressbar" aria-label="Progression de l'inscription" aria-valuemin={1} aria-valuemax={7} aria-valuenow={st} className="flex flex-1 gap-1">
          {[1, 2, 3, 4, 5, 6, 7].map((i) => (
            <span key={i} className={cn("h-1 flex-1 rounded-sm", i <= st ? "bg-accent" : "bg-bordure")} />
          ))}
        </div>
        <span className="libelle whitespace-nowrap">{st} sur 7</span>
      </div>
      <div className="scroll flex flex-1 flex-col gap-5 overflow-y-auto pt-2">
        <h1 className="affiche m-0 [text-wrap:balance]" style={{ fontSize: q.length > 50 ? 40 : 46 }}>
          {q}
        </h1>
        {sub && <p className="m-0 text-texte-2">{sub}</p>}
        {body}
      </div>
      <Button disabled={nextOff} onClick={onNext}>
        {nextLabel}
      </Button>
    </main>
  );
}

/* ---------- 4. Signature ---------- */

export function Signature() {
  const navigate = useNavigate();
  const o = useEntree();
  const [holding, setHolding] = useState(false);
  const done = () => {
    if (isDesktop()) {
      // Sur ordinateur : ni guide d'installation ni demande de notifications.
      finishEntry(false);
      navigate("/coach");
    } else navigate("/entree/relances");
  };
  return (
    <Screen className="pt-[max(54px,env(safe-area-inset-top))]">
      <button type="button" onClick={() => navigate("/entree/inscription")} className="-ml-2.5 flex min-h-11 items-center gap-0.5 self-start pr-2.5 pl-1 text-[15px] font-semibold">
        <ChevronLeft size={22} aria-hidden="true" />
        <span>Retour</span>
      </button>
      <span className="libelle">Ton engagement</span>
      <h1 className="affiche m-0 text-[46px]">Signe. Je te le ressortirai.</h1>
      <Contract text={engagementOf(o)} date={`Daté du ${formatDateYear(signupDate())}`} name={o.firstName.trim()} signed={holding} />
      <div className="flex flex-col gap-2">
        <span className="libelle">Compléter, si tu veux</span>
        <button type="button" className="chip self-start" aria-pressed={o.extra} onClick={() => useEntree.setState({ extra: !o.extra })}>
          Pas de négociation le soir même.
        </button>
        <Field label="Ta phrase à toi" placeholder="Ex. : le sac est prêt la veille" maxLength={80} value={o.own} onChange={(v) => useEntree.setState({ own: v })} />
      </div>
      <div className="flex-1" />
      <HoldToSign onSigned={done} onHolding={setHolding} />
    </Screen>
  );
}

/* ---------- 5. Permission des relances ---------- */

/** Un écran explique, puis un bouton déclenche la demande système (elle doit suivre un toucher). */
export function Relances() {
  const navigate = useNavigate();
  const o = useEntree();
  const [prompt, setPrompt] = useState(false);
  const [denied, setDenied] = useState(false);
  const [unsupported, setUnsupported] = useState(false);
  const T = o.sameTime ? o.time : timeOf(o, o.days[0] ?? 0);
  const done = (refused: boolean) => {
    finishEntry(refused);
    navigate("/coach");
  };
  const ask = async () => {
    // Vrai compte : la vraie demande du système, puis l'abonnement de l'appareil. Démo : sa reproduction fidèle.
    if (!demoMode && pushSupported()) {
      const r = await enablePush();
      if (r === "granted") done(false);
      else setDenied(true);
    } else if (!demoMode) setUnsupported(true);
    else setPrompt(true);
  };
  const rows: [number, string, string][] = [
    [-90, "Rappel", "Toujours d'actualité ?"],
    [-30, "Confirmation", "Tu pars quand ?"],
    [0, "Si tu n'as rien dit", "Ta séance commence."],
    [90, "Bilan", "Valide ta séance : 5 secondes."],
  ];
  // Séance du matin : ce qui tomberait la nuit ne part pas, la veille à 20 h le remplace.
  const silent = (off: number) => inQuietHours(minutesToTime(T + off), "22:00", "08:00");
  const shown: [string, string, string][] = [
    ...(silent(-90) ? ([["20 h", "La veille", "Ton sac est prêt ?"]] as [string, string, string][]) : []),
    ...rows.filter(([off]) => !silent(off)).map(([off, t, d]) => [formatTime(minutesToTime(T + off)), t, d] as [string, string, string]),
  ];
  return (
    <Screen className="gap-[18px]">
      <span className="libelle">Relances</span>
      <h1 className="affiche m-0 text-[46px]">Je t'écris avant chaque séance. Rien d'autre.</h1>
      <div className="flex flex-col">
        <span className="pb-1 text-[13px] text-texte-2">Pour une séance à {formatTime(minutesToTime(T))} :</span>
        {shown.map(([at, t, d]) => (
          <div key={t} className="flex items-baseline gap-3.5 border-b border-bordure py-2.5">
            <span className="affiche w-[84px] flex-none text-2xl">{at}</span>
            <span className="flex flex-col">
              <span className="font-semibold">{t}</span>
              <span className="text-[13px] text-texte-2">{d}</span>
            </span>
          </div>
        ))}
      </div>
      <p className="m-0 text-[13px] text-texte-2">6 relances par jour au maximum. Jamais entre 22 h et 8 h. Tout se règle dans Paramètres.</p>
      {denied && (
        <div role="status" className="flex flex-col gap-1.5 rounded-bouton border border-tension bg-surface-1 p-3.5">
          <span className="font-semibold">Refusé. L'app marche, mais je ne pourrai pas te relancer.</span>
          <span className="text-sm text-texte-2">Pour changer d'avis : Réglages, Notifications, {brand.name}, puis « Autoriser les notifications ».</span>
        </div>
      )}
      {unsupported && (
        <div role="status" className="flex flex-col gap-1.5 rounded-bouton border border-tension bg-surface-1 p-3.5">
          <span className="font-semibold">Ce navigateur ne reçoit pas les notifications.</span>
          <span className="text-sm text-texte-2">Sur iPhone : ajoute l'app à l'écran d'accueil (iOS 16.4 ou plus), puis active les relances dans Paramètres. En attendant, je te relance dans l'app.</span>
        </div>
      )}
      <div className="flex-1" />
      {denied ? (
        <Button onClick={() => done(true)}>Continuer sans relances</Button>
      ) : unsupported ? (
        <Button onClick={() => done(false)}>Continuer</Button>
      ) : (
        <Button onClick={ask}>Activer les relances</Button>
      )}
      {prompt && (
        <div className="fixed inset-0 z-[5] flex items-center justify-center bg-black/45">
          <div role="alertdialog" aria-modal="true" aria-label="Autorisation des notifications" className="w-[270px] overflow-hidden rounded-bouton bg-surface-2 text-center font-[system-ui]">
            <div className="flex flex-col gap-1 px-4 pt-[18px] pb-3.5">
              <span className="text-[17px] leading-tight font-semibold">« {brand.name} » souhaite vous envoyer des notifications</span>
              <span className="text-[13px] leading-snug">Les notifications peuvent inclure des alertes, des sons et des pastilles d'icônes. Vous pouvez les configurer dans Réglages.</span>
            </div>
            <div className="flex border-t border-contour">
              <button
                type="button"
                className="min-h-11 flex-1 border-r border-contour text-[17px] text-accent"
                onClick={() => {
                  setPrompt(false);
                  setDenied(true);
                }}
              >
                Ne pas autoriser
              </button>
              <button type="button" className="min-h-11 flex-1 text-[17px] font-semibold text-accent" onClick={() => done(false)}>
                Autoriser
              </button>
            </div>
          </div>
        </div>
      )}
    </Screen>
  );
}
