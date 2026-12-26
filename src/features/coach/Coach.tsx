import { CoachText } from "@/components/CoachText";
import { ArrowUp, Bookmark, CalendarDays, Check, ChevronLeft, CircleAlert, MessagesSquare, Search, Trash2, X } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { quickReplies } from "@/coach/intents";
import { NOTICE } from "@/coach/replies";
import { Badge } from "@/components/Badge";
import { statusIcon, statusText } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { plain } from "@/domain/content";
import { conversations, threadOf, type Conversation } from "@/domain/conversations";
import { WeekCases } from "@/components/WeekCases";
import { addDays, instantDate, instantTime, weekStart } from "@/domain/dates";
import { countOnWeekday, excuseLocker } from "@/domain/excuses";
import { capitalize, DAY_LONG, formatDate, formatDateYear, formatPercent, formatTime, typo } from "@/domain/format";
import type { ThreadItem } from "@/domain/types";
import { cn } from "@/lib/utils";
import { askConfirm, markRead, openSheet, setConditions, useApp } from "@/store/app";
import { answerProposal, canUndo, chat, deleteConversation, newConversation, openConversation, retry, sendDraft, undoCard } from "@/store/coach";
import { useStats, type Stats } from "@/store/derived";
import { useHomeTop } from "../accueil/useHomeTop";
import { LinkCard } from "./LinkCard";
import { PlanCard } from "./PlanCard";
import { useCoachUi } from "./ui";

const PERSO = { lucide: "Le Lucide", sergent: "Le Sergent", mentor: "Le Mentor" } as const;
const TONE = { pose: "Posé", direct: "Direct", sansfiltre: "Sans filtre" } as const;

/**
 * Le coach : le fil principal (« Suivi », groupé par jour, avec les réponses rapides au-dessus du champ)
 * et des conversations à part pour une question (un exercice, une technique), ouvertes depuis l'en-tête.
 */
export function Coach() {
  const st = useStats();
  const all = useApp((s) => s.thread);
  const conv = useApp((s) => s.conv);
  const thread = useMemo(() => threadOf(all, conv), [all, conv]);
  const list = useMemo(() => conversations(all), [all]);
  const [picking, setPicking] = useState(false);
  const cond = useApp((s) => s.conditions);
  const coach = useApp((s) => s.coach);
  const typing = useApp((s) => s.typing);
  const suggestions = useApp((s) => s.suggestions);
  const draft = useApp((s) => s.coachDraft);
  const pause = useApp((s) => s.pause);
  const firstDay = useApp((s) => s.firstDay);
  const { search, setSearch, query, setQuery } = useCoachUi();
  const scroller = useRef<HTMLDivElement>(null);
  const q = plain(query.trim());

  useEffect(() => {
    markRead();
  }, [thread.length]);

  const streaming = thread.some((x) => x.kind === "coach" && x.shown !== undefined);
  const notice = cond.offline ? NOTICE.offline : !cond.ia ? NOTICE.ia : cond.limit ? NOTICE.limit : "";
  const items = q ? thread.filter((x) => (x.kind === "coach" || x.kind === "me") && plain(x.text).includes(q)) : thread;
  const silent = !thread.some((x) => x.kind === "me");
  // Les réponses rapides de séance n'existent que dans le suivi ; une conversation à part garde ses suggestions.
  const chips =
    typing || streaming || cond.loading || cond.error || q
      ? []
      : (suggestions ??
        (conv ? [] : quickReplies({ current: st.current, missedYesterday: st.missedYesterday, paused: !!pause, firstDay, silent, hasPlan: hasPlanFor(st) })));
  // Les réponses rapides arrivent après le message et réduisent le fil : on redescend, l'heure du dernier message reste visible.
  const keyboard = useApp((s) => s.keyboard);
  useLayoutEffect(() => {
    if (search) return;
    const el = scroller.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [thread, typing, search, chips.length, keyboard, notice]);
  const title = conv ? (list.find((c) => c.id === conv)?.title ?? "Nouvelle conversation") : "Coach";
  const ask = (text: string) => {
    useApp.setState({ coachDraft: text });
    sendDraft();
  };

  return (
    <div className="fixed inset-x-0 top-0 bottom-[calc(64px+max(34px,env(safe-area-inset-bottom)))] z-[5] flex flex-col bg-fond pt-[max(54px,env(safe-area-inset-top))] data-[kbd=true]:bottom-0 lg:bottom-0 lg:left-[240px] lg:pt-6 xl:right-[360px]" data-kbd={keyboard}>
      <div className="mx-auto flex w-full max-w-[760px] flex-1 flex-col overflow-hidden">
        <div className="flex items-center gap-1 border-b border-bordure pr-3 pb-2 pl-5">
          {conv && (
            <button type="button" aria-label="Revenir au suivi" onClick={() => openConversation(null)} className="-ml-3 flex size-11 flex-none items-center justify-center rounded-full">
              <ChevronLeft size={22} aria-hidden="true" />
            </button>
          )}
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <h1 className={cn("affiche m-0 truncate", conv ? "text-[20px]" : "text-[28px]")}>{title}</h1>
            <span className={cn("text-[13px]", notice ? "text-tension" : "text-texte-2")}>{notice ? "Indisponible" : conv ? "Conversation à part" : `${PERSO[coach.personality]} · ${TONE[coach.tone]}`}</span>
          </div>
          <button type="button" aria-label={`Conversations : ${list.length - 1} à part`} onClick={() => setPicking(true)} className="relative flex size-11 items-center justify-center rounded-full">
            <MessagesSquare size={20} aria-hidden="true" />
            {list.length > 1 && <span className="absolute top-1 right-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-surface-2 px-1 text-[11px] font-bold">{list.length - 1}</span>}
          </button>
          <button
            type="button"
            aria-label="Rechercher dans le fil"
            aria-pressed={search}
            onClick={() => {
              setSearch(!search);
              setQuery("");
            }}
            className={cn("flex size-11 items-center justify-center rounded-full", search ? "text-accent" : "text-texte")}
          >
            <Search size={20} aria-hidden="true" />
          </button>
          {!conv && (
            <button type="button" aria-label="Aller à une date" onClick={() => openSheet({ kind: "dates" })} className="flex size-11 items-center justify-center rounded-full">
              <CalendarDays size={20} aria-hidden="true" />
            </button>
          )}
        </div>

        {search && (
          <div className="flex flex-col gap-1.5 border-b border-bordure px-5 py-2">
            <input
              className="field"
              type="search"
              aria-label="Rechercher dans le fil"
              placeholder="Un mot, une excuse, une date"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              autoFocus
            />
            <span className="text-[13px] text-texte-2" aria-live="polite">
              {q ? `${items.length} ${items.length > 1 ? "messages trouvés" : "message trouvé"}` : "Je cherche dans tout le fil."}
            </span>
          </div>
        )}

        {notice && (
          <div role="status" className="mx-5 mt-2 rounded-bouton border border-tension bg-surface-1 px-3.5 py-2.5 text-[13px]">
            {notice}
          </div>
        )}

        <div ref={scroller} className="scroll flex flex-1 flex-col gap-2.5 overflow-y-auto px-5 py-3" aria-live="polite" aria-relevant="additions">
          {cond.loading ? (
            <div aria-busy="true" aria-label="Chargement" className="flex flex-col gap-2.5">
              <div className="sk h-16 w-[70%] rounded-carte" />
              <div className="sk h-11 w-[46%] self-end rounded-carte" />
              <div className="sk h-[72px] w-full rounded-bouton" />
              <div className="sk h-[84px] w-[80%] rounded-carte" />
            </div>
          ) : cond.error ? (
            <div role="alert" className="flex flex-col gap-2.5 rounded-carte border border-echec bg-surface-1 p-4">
              <span className="affiche text-[28px]">Le fil ne charge pas.</span>
              <span className="text-sm text-texte-2">La conversation est indisponible. Les réponses rapides et les boutons de séance marchent toujours.</span>
              <Button variant="secondary" onClick={() => setConditions({ error: false })}>
                Réessayer
              </Button>
            </div>
          ) : (
            <>
              {q && !items.length && <span className="py-3 text-sm text-texte-2">Rien pour cette recherche. Pourtant, je n'oublie pas grand-chose.</span>}
              {conv && !thread.length && !typing && (
                <div className="flex flex-col gap-3 py-6">
                  <span className="affiche text-[34px]">Pose ta question.</span>
                  <span className="text-sm text-texte-2">Un exercice, une technique, une séance à composer. Cette conversation reste à part de ton suivi.</span>
                  <div className="flex flex-col gap-2">
                    {STARTERS.map((x) => (
                      <button key={x} type="button" className="row flex min-h-12 items-center rounded-bouton border border-contour px-3.5 text-left" disabled={!!notice} onClick={() => ask(x)}>
                        {x}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <ThreadList items={items} searching={!!q} stats={st} />
              {typing && (
                <div role="status" aria-label="Le coach écrit" className="flex gap-[5px] self-start rounded-[20px_20px_20px_6px] bg-surface-1 p-4">
                  <span className="dot" />
                  <span className="dot [animation-delay:.15s]" />
                  <span className="dot [animation-delay:.3s]" />
                </div>
              )}
            </>
          )}
        </div>

        <div className="flex flex-col gap-2 border-t border-bordure bg-surface-1 px-3 pt-2 pb-2.5">
          {chips.length > 0 && (
            // Une réponse attendue se voit en entier ; les réponses rapides, elles, tiennent sur une rangée qui défile.
            <div className={cn("flex gap-2", suggestions ? "flex-wrap" : "une-ligne lg:flex-wrap")}>
              {chips.map((k) => (
                <button key={k.label} type="button" className={cn("chip flex-none", suggestions ? "border-texte" : "border-contour")} onClick={() => chat(k.label, k.intent)}>
                  {k.label}
                </button>
              ))}
            </div>
          )}
          <form
            className="flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              sendDraft();
            }}
          >
            <input
              className="field flex-1 rounded-full px-[18px]"
              type="text"
              aria-label="Message au coach"
              placeholder={cond.limit ? "Limite du jour atteinte. Retour à minuit." : "Écris au coach"}
              value={draft}
              disabled={cond.limit}
              onChange={(e) => useApp.setState({ coachDraft: e.target.value })}
              onFocus={() => useApp.setState({ keyboard: true })}
              onBlur={() => setTimeout(() => useApp.setState({ keyboard: false }), 200)}
            />
            <button
              type="submit"
              aria-label="Envoyer"
              disabled={!draft.trim()}
              className="flex size-12 flex-none items-center justify-center rounded-full bg-accent text-sur-accent disabled:opacity-35"
            >
              <ArrowUp size={22} aria-hidden="true" />
            </button>
          </form>
        </div>
      </div>
      <ContextPanel stats={st} />
      <ConversationsSheet open={picking} onClose={() => setPicking(false)} list={list} current={conv} />
    </div>
  );
}

const STARTERS = ["Tu sais faire quoi ?", "Comment bien faire un squat ?", "Propose-moi une séance pour les épaules", "Fais le bilan de mon dernier mois"];

/** Les conversations : le suivi, les questions à part, et une nouvelle conversation. */
function ConversationsSheet({ open, onClose, list, current }: { open: boolean; onClose: () => void; list: Conversation[]; current: string | null }) {
  const go = (id: string | null) => {
    openConversation(id);
    onClose();
  };
  return (
    <Sheet open={open} onClose={onClose} title="Conversations">
      <Button
        onClick={() => {
          newConversation();
          onClose();
        }}
      >
        Nouvelle conversation
      </Button>
      <div className="flex flex-col">
        {list.map((c) => (
          <div key={c.id ?? "suivi"} className="flex items-center gap-1 border-t border-bordure">
            <button type="button" aria-current={c.id === current ? "true" : undefined} onClick={() => go(c.id)} className="row flex min-h-[60px] min-w-0 flex-1 flex-col justify-center gap-0.5 py-2 text-left">
              <span className={cn("truncate font-semibold", c.id === current && "text-accent")}>{c.title}</span>
              <span className="truncate text-[13px] text-texte-2">{c.id === null ? c.preview || "Relances, réponses et séances." : `${capitalize(formatDate(instantDate(c.at)))} · ${c.preview}`}</span>
            </button>
            {c.id !== null && (
              <button
                type="button"
                aria-label={`Supprimer la conversation « ${c.title} »`}
                onClick={() => askConfirm({ title: "Supprimer cette conversation ?", body: `« ${c.title} ». Ses messages disparaissent. Les changements faits sur tes séances restent.`, okLabel: "Supprimer", danger: true, onOk: () => deleteConversation(c.id!) })}
                className="flex size-11 flex-none items-center justify-center rounded-full text-texte-2"
              >
                <Trash2 size={18} aria-hidden="true" />
              </button>
            )}
          </div>
        ))}
      </div>
    </Sheet>
  );
}

function hasPlanFor(st: Stats) {
  return !!st.current?.templateId && ["prevue", "confirmee"].includes(st.current.status);
}

function ThreadList({ items, searching, stats }: { items: ThreadItem[]; searching: boolean; stats: Stats }) {
  let lastDay = "";
  return (
    <>
      {items.map((it) => {
        const day = instantDate(it.at);
        const sep = !searching && day !== lastDay;
        lastDay = day;
        return (
          <div key={it.id} className="contents">
            {sep && (
              <span id={`jour-${day}`} className="libelle self-center pt-2 pb-0.5">
                {capitalize(formatDate(day))}
              </span>
            )}
            <Item it={it} time={searching ? `${capitalize(formatDate(day))} · ${formatTime(instantTime(it.at))}` : formatTime(instantTime(it.at))} stats={stats} />
          </div>
        );
      })}
    </>
  );
}

function Item({ it, time, stats }: { it: ThreadItem; time: string; stats: Stats }) {
  const navigate = useNavigate();
  const commitment = useApp((s) => s.commitment);
  const firstName = useApp((s) => s.profile.firstName);
  const sessions = useApp((s) => s.sessions);
  const now = useApp((s) => s.now);
  const locker = useMemo(() => {
    const monday = weekStart(instantDate(now));
    return excuseLocker(sessions, addDays(monday, -56), addDays(monday, -1));
  }, [sessions, now]);

  switch (it.kind) {
    case "coach":
      return (
        <div className="flex max-w-[88%] flex-col gap-1 self-start">
          <div className="flex flex-col gap-1 rounded-[20px_20px_20px_6px] bg-surface-1 px-3.5 py-3">
            {it.tag && <span className="libelle text-xs text-tension">{it.tag}</span>}
            <CoachText text={it.shown !== undefined ? it.text.slice(0, it.shown) : it.text} />
          </div>
          <span className="pl-1.5 text-xs text-texte-2">{time}</span>
        </div>
      );
    case "me":
      return (
        <div className="flex max-w-[88%] flex-col items-end gap-1 self-end">
          <div className={cn("rounded-[20px_20px_6px_20px] bg-texte px-3.5 py-3 font-medium text-fond", it.failed && "opacity-60")}>{typo(it.text)}</div>
          {it.failed ? (
            <span className="flex items-center gap-1 text-[13px] text-echec">
              <CircleAlert size={14} aria-hidden="true" />
              <span>Non envoyé</span>
              <button type="button" className="tbtn text-texte" onClick={() => retry(it.id)}>
                Réessayer
              </button>
            </span>
          ) : (
            <span className="pr-1.5 text-xs text-texte-2">{time}</span>
          )}
        </div>
      );
    case "action": {
      const Icon = statusIcon(it.status);
      const tone = statusText(it.status);
      const border = tone.replace("text-", "border-");
      return (
        <div className={cn("flex flex-col gap-1.5 rounded-bouton border bg-surface-1 py-2.5 pr-1.5 pl-3.5", border)}>
          <div className="flex items-center gap-3">
            <Icon size={20} aria-hidden="true" className={cn(tone, "flex-none")} />
            <div className="flex min-w-0 flex-1 flex-col gap-px py-0.5">
              <span className={cn("font-semibold", it.undone && "line-through")}>{it.title}</span>
              <span className="text-[13px] text-texte-2">{typo(it.detail)}</span>
            </div>
            {canUndo(it.id) && !it.undone && (
              <button type="button" className="tbtn" onClick={() => undoCard(it.id)}>
                Annuler
              </button>
            )}
            {it.undone && <span className="pr-2.5 text-[13px] text-texte-2">Annulée</span>}
          </div>
          {it.lines && (
            <ul className={cn("m-0 flex list-none flex-col gap-1 p-0 pr-2 pl-8 text-sm", it.undone && "text-texte-2 line-through")}>
              {it.lines.map((l, k) => (
                <ChangeLine key={k} line={l} />
              ))}
            </ul>
          )}
        </div>
      );
    }
    case "contract":
      return (
        <div className="flex flex-col gap-2 rounded-[4px] border border-dashed border-texte-2 p-3.5">
          <span className="libelle">Ton engagement</span>
          <span className="affiche text-2xl">« {commitment.text} »</span>
          <div className="flex items-end justify-between">
            <span className="text-[13px] text-texte-2">Signé le {formatDateYear(commitment.signedAt)}</span>
            <span className="signature">{firstName}</span>
          </div>
        </div>
      );
    case "graph":
      return (
        <button
          type="button"
          onClick={() => navigate("/historique")}
          aria-label={`Assiduité : ${stats.attendance8.rate === null ? "—" : formatPercent(stats.attendance8.rate)} sur 8 semaines. Ouvrir l'historique.`}
          className="flex w-full flex-col gap-2.5 rounded-carte bg-surface-1 p-3.5"
        >
          <span className="flex items-baseline justify-between">
            <span className="libelle">Assiduité · 8 semaines</span>
            <span className="affiche text-[28px]">{stats.attendance8.rate === null ? "—" : formatPercent(stats.attendance8.rate)}</span>
          </span>
          <span className="flex gap-2" aria-hidden="true">
            {stats.last8.map((w) => (
              <span key={w.label} className="flex flex-1 flex-col gap-[3px]">
                <span className="flex flex-col-reverse gap-[3px]">
                  {Array.from({ length: w.held }, (_, i) => <span key={`t${i}`} className="block h-3 rounded bg-accent" />)}
                  {Array.from({ length: w.excused }, (_, i) => <span key={`e${i}`} className="hatch block h-3 rounded" />)}
                  {Array.from({ length: w.failed }, (_, i) => <span key={`r${i}`} className="block h-3 rounded bg-echec" />)}
                </span>
                <span className="text-center text-xs text-texte-2">{w.label}</span>
              </span>
            ))}
          </span>
        </button>
      );
    case "tally": {
      const top = locker.rows[0];
      return (
        <div className="flex flex-col gap-2 rounded-carte bg-surface-2 p-3.5">
          <span className="libelle">Tes excuses · 8 dernières semaines</span>
          {locker.rows.map((r) => (
            <div key={r.reason} className="flex items-center gap-2.5">
              <span className="flex-1 text-sm font-semibold">{r.reason}</span>
              <Sticks n={r.count} />
              <span className="affiche w-4 text-right text-xl">{r.count}</span>
            </div>
          ))}
          {top && top.worstWeekday !== null && (
            <span className="text-[13px] text-texte-2">
              {top.reason} : {countOnWeekday(top, top.worstWeekday)} fois sur {top.count}, un {DAY_LONG[top.worstWeekday]}.
            </span>
          )}
        </div>
      );
    }
    case "proposal":
      return (
        <div className="flex flex-col gap-2.5 rounded-carte border border-contour bg-surface-1 p-4">
          <span className="libelle">Proposition</span>
          <span className="affiche text-[28px]">{it.title}</span>
          <span className="text-sm text-texte-2">{typo(it.body)}</span>
          {it.lines && (
            <ul className="m-0 flex list-none flex-col gap-1 p-0 text-sm">
              {it.lines.map((l, k) => (
                <ChangeLine key={k} line={l} />
              ))}
            </ul>
          )}
          {!it.state ? (
            <div className="flex gap-2">
              <Button className="min-h-12" onClick={() => answerProposal(it.id, true)}>
                Accepter
              </Button>
              <Button variant="secondary" onClick={() => answerProposal(it.id, false)}>
                Refuser
              </Button>
            </div>
          ) : (
            <Badge icon={it.state === "ok" ? Check : X} label={it.state === "ok" ? "Acceptée" : it.state === "old" ? "Remplacée" : "Refusée"} tone={it.state === "ok" ? "accent" : "neutre"} />
          )}
        </div>
      );
    case "memory":
      return (
        <div className="flex items-center gap-2.5 py-1 pl-1">
          <Bookmark size={16} aria-hidden="true" className="text-texte-2" />
          <div className="flex min-w-0 flex-1 flex-col">
            <span className="text-xs text-texte-2">{it.removed ? "Observation retirée" : "Mémoire mise à jour"}</span>
            <span className={cn("text-[13px]", it.removed && "line-through")}>{it.text}</span>
          </div>
          {!it.removed && (
            <>
              <button type="button" className="tbtn" onClick={() => navigate("/parametres/memoire")}>
                Voir
              </button>
              <button type="button" className="tbtn" onClick={() => openSheet({ kind: "memfix", itemId: it.id })}>
                Corriger
              </button>
            </>
          )}
        </div>
      );
    case "plan":
      return <PlanCard sessionId={it.sessionId} />;
    case "link":
      return <LinkCard link={it} />;
    case "sys":
      return <span className="self-center text-center text-[13px] text-texte-2">{it.text}</span>;
  }
}

/** Bâtons de comptage : un tous les cinq barre les quatre précédents. */
export function Sticks({ n, tall = false }: { n: number; tall?: boolean }) {
  return (
    <span aria-hidden="true" className="flex gap-1">
      {Array.from({ length: n }, (_, i) => (
        <span
          key={i}
          className={cn("block w-[3px] rounded-[1px] bg-texte", tall ? "h-6" : "h-[18px]")}
          style={{ transform: (i + 1) % 5 === 0 ? "rotate(-62deg) scaleY(1.7)" : "rotate(5deg)", marginLeft: (i + 1) % 5 === 0 ? -22 : 0 }}
        />
      ))}
    </span>
  );
}

/** Sur ordinateur : la séance du jour, la semaine en cases et la mémoire du coach, à droite du fil. */
function ContextPanel({ stats }: { stats: Stats }) {
  const top = useHomeTop(stats);
  const memories = useApp((s) => s.memories);
  const navigate = useNavigate();
  return (
    <aside aria-label="Contexte de la conversation" className="fixed inset-y-0 right-0 hidden w-[360px] flex-col gap-7 overflow-y-auto border-l border-bordure bg-surface-1 px-6 py-8 xl:flex">
      <div className="flex flex-col gap-2">
        <span className="libelle">Séance du jour</span>
        <Badge {...top.badge} />
        <span className="affiche text-[40px]">{top.figure}</span>
        <span className="text-[13px] text-texte-2">{top.caption}</span>
        <Button onClick={top.primary.run}>{top.primary.label}</Button>
      </div>
      <div className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between">
          <span className="libelle">Semaine {stats.weekNumber}</span>
          <span className="affiche text-2xl">
            {stats.held} sur {stats.goal}
          </span>
        </div>
        <WeekCases sessions={stats.week} today={stats.today} onOpen={(s) => openSheet({ kind: "fiche", id: s.id })} />
      </div>
      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between">
          <span className="libelle">Ce que je sais de toi</span>
          <button type="button" className="tbtn" onClick={() => navigate("/parametres/memoire")}>
            Gérer
          </button>
        </div>
        {!memories.length && <span className="text-sm text-texte-2">Je ne sais encore rien de toi. Ça viendra vite.</span>}
        {memories.slice(0, 4).map((m) => (
          <div key={m.id} className="flex flex-col gap-0.5 border-t border-bordure py-2.5">
            <span className="text-sm">{m.text}</span>
            <span className="text-xs text-texte-2">
              {m.category} · {m.origin.toLowerCase()}
            </span>
          </div>
        ))}
      </div>
    </aside>
  );
}

/** « Squat : 4 × 8 · 70 kg → 3 × 8 · 62,5 kg » : le nom au-dessus, le changement dessous, sans coupure au milieu d'une dose. */
function ChangeLine({ line }: { line: string }) {
  const cut = line.indexOf(" : ");
  // Contenu d'une nouvelle séance : en retrait sous son nom.
  if (line.startsWith("- ")) return <li className="ml-3 text-texte-2">{typo(line.slice(2))}</li>;
  if (cut < 0 || !line.includes("→")) return <li>{typo(line)}</li>;
  return (
    <li className="flex flex-col">
      <span className="text-[13px] text-texte-2">{line.slice(0, cut)}</span>
      <span className="whitespace-nowrap">{line.slice(cut + 3)}</span>
    </li>
  );
}
