import { ChartColumn, Dumbbell, House, MessageSquare, SlidersHorizontal, type LucideIcon } from "lucide-react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { Monogram } from "@/components/Monogram";
import { Button } from "@/components/ui/button";
import { brand } from "@/config/brand";
import { cn } from "@/lib/utils";
import { setConditions, useApp } from "@/store/app";
import { useStats } from "@/store/derived";

const TABS: { to: string; label: string; icon: LucideIcon; end?: boolean }[] = [
  { to: "/", label: "Accueil", icon: House, end: true },
  { to: "/seances", label: "Séances", icon: Dumbbell },
  { to: "/coach", label: "Coach", icon: MessageSquare },
  { to: "/historique", label: "Historique", icon: ChartColumn },
  { to: "/parametres", label: "Paramètres", icon: SlidersHorizontal },
];

/**
 * Cadre de l'app : barre du bas sur iPhone (Coach au centre, mis en avant), barre latérale de 240 px
 * à partir de 1024 px, contenu limité à 1200 px.
 */
export function Layout() {
  const unread = useApp((s) => s.unread);
  const update = useApp((s) => s.conditions.update);
  const keyboard = useApp((s) => s.keyboard);
  const { pathname } = useLocation();
  const onCoach = pathname.startsWith("/coach");
  const showDot = unread && !onCoach;

  return (
    <div className="min-h-dvh lg:pl-[240px]">
      <Sidebar showDot={showDot} />
      <main
        id="contenu"
        className={cn(
          "mx-auto w-full max-w-[430px] pt-[max(54px,env(safe-area-inset-top))] lg:max-w-[1200px] lg:px-12 lg:pt-10",
          onCoach ? "pb-0" : "pb-[calc(110px+env(safe-area-inset-bottom))] lg:pb-14",
        )}
      >
        {update && (
          <div role="status" className="mx-5 mb-4 flex items-center gap-2.5 rounded-bouton border border-accent bg-surface-1 py-1.5 pr-1.5 pl-3.5 lg:mx-0">
            <span className="flex-1 text-sm">Nouvelle version disponible. Rien ne se perd.</span>
            <Button className="w-auto px-3.5 text-sm" style={{ minHeight: 44 }} onClick={() => setConditions({ update: false })}>
              Recharger
            </Button>
          </div>
        )}
        <Outlet />
      </main>
      {!keyboard && <BottomNav showDot={showDot} />}
    </div>
  );
}

function BottomNav({ showDot }: { showDot: boolean }) {
  return (
    <nav
      aria-label="Navigation principale"
      className="fixed inset-x-0 bottom-0 z-20 flex h-[calc(64px+max(34px,env(safe-area-inset-bottom)))] items-start border-t border-bordure bg-surface-1 px-2 pt-0 lg:hidden"
    >
      <div className="mx-auto flex h-16 w-full max-w-[430px] items-center">
        {TABS.map((t) =>
          t.to === "/coach" ? (
            <NavLink
              key={t.to}
              to={t.to}
              aria-label={showDot ? "Coach, message non lu" : "Coach"}
              className={({ isActive }) => cn("flex h-16 flex-1 flex-col items-center justify-center gap-0.5", isActive ? "text-texte" : "text-texte-2")}
            >
              <span className="relative -mt-3.5 flex h-10 w-[52px] items-center justify-center rounded-bouton bg-accent text-sur-accent">
                <t.icon size={22} aria-hidden="true" />
                {showDot && <span className="absolute -top-1 -right-1 size-3 rounded-full border-2 border-surface-1 bg-tension" />}
              </span>
              <span className="text-xs font-semibold">{t.label}</span>
            </NavLink>
          ) : (
            <NavLink
              key={t.to}
              to={t.to}
              end={t.end}
              className={({ isActive }) => cn("flex h-16 flex-1 flex-col items-center justify-center gap-1", isActive ? "text-texte" : "text-texte-2")}
            >
              <t.icon size={22} aria-hidden="true" />
              <span className="text-xs font-medium">{t.label}</span>
            </NavLink>
          ),
        )}
      </div>
    </nav>
  );
}

function Sidebar({ showDot }: { showDot: boolean }) {
  const st = useStats();
  const firstName = useApp((s) => s.profile.firstName);
  return (
    <aside aria-label="Navigation principale" className="fixed inset-y-0 left-0 z-20 hidden w-[240px] flex-col gap-6 border-r border-bordure bg-surface-1 px-4 py-6 lg:flex">
      <div className="flex items-center gap-2.5 px-2">
        <Monogram size={32} />
        <span className="affiche text-[22px]">{brand.name}</span>
      </div>
      <nav className="flex flex-col gap-1">
        {TABS.map((t) => (
          <NavLink
            key={t.to}
            to={t.to}
            end={t.end}
            className={({ isActive }) =>
              cn(
                "flex min-h-11 items-center gap-3 rounded-bouton px-3 font-semibold",
                isActive ? "bg-surface-2 text-texte" : t.to === "/coach" ? "text-accent" : "text-texte-2",
              )
            }
          >
            <t.icon size={20} aria-hidden="true" />
            <span className="flex-1">{t.label}</span>
            {t.to === "/coach" && showDot && <span className="size-2.5 rounded-full bg-tension" aria-label="message non lu" />}
          </NavLink>
        ))}
      </nav>
      <div className="mt-auto flex items-center gap-3 px-2">
        <span className="affiche flex size-10 items-center justify-center rounded-full bg-surface-2 text-xl">{firstName.charAt(0).toUpperCase()}</span>
        <span className="flex flex-col">
          <span className="font-semibold">{firstName}</span>
          <span className="text-[13px] text-texte-2">
            Semaine {st.weekNumber} · {st.held} sur {st.goal}
          </span>
        </span>
      </div>
    </aside>
  );
}

/** Onglet qui arrive à une étape suivante. */
export function Stub({ title, message }: { title: string; message: string }) {
  return (
    <div className="flex flex-col gap-4 px-5 lg:px-0">
      <h1 className="affiche m-0 text-[56px]">{title}</h1>
      <p className="m-0 text-texte-2">{message}</p>
    </div>
  );
}
