"use client";
import { useEffect, useState } from "react";
import {
  BookOpen,
  CalendarDays,
  ChartNoAxesColumnIncreasing,
  Columns3,
  KeyRound,
  Moon,
  Plus,
  RefreshCw,
  Sprout,
  Sun,
  SunMedium,
  type LucideIcon,
} from "lucide-react";

// The two colour themes. Midnight: Midnight Navy, Powder Blue and Sunflower Yellow.
// Oat: Oat Milk, Forest Green and Tomato Red. Each uses the 60 / 30 / 10 rule. Oat is the default.
export type GroveTheme = "midnight" | "oat";
export const THEME_KEY = "habit-grove-theme";

// The main sections. The phone's bottom bar shows the first four, with Add in the middle.
// "Planner" is the Calendar's section name in the page.
export const mainSections: { id: string; label: string; icon: LucideIcon }[] = [
  { id: "Today", label: "Today", icon: SunMedium },
  { id: "Planner", label: "Calendar", icon: CalendarDays },
  { id: "Follow-ups", label: "Follow-ups", icon: Columns3 },
  { id: "Goal Map", label: "Goal Map", icon: Sprout },
];

export type TopBarProps = {
  tab: string;
  /** Follow-ups to chase today, shown as a count. */
  followUps: number;
  sync: { state: string; waiting: number; failed: number };
  updateAvailable: boolean;
  onTab: (tab: string) => void;
  onAdd: () => void;
  onJournal: () => void;
  onUpdates: () => void;
};

// The bar along the top of every page. On a phone it holds what the bottom bar
// doesn't: Analytics, Journal, Updates, Guide and the theme. Wider screens have
// no bottom bar, so the main sections and Add sit here too.
export function TopBar(props: TopBarProps) {
  const { tab } = props;
  const [theme, setTheme] = useState<GroveTheme>("oat");

  useEffect(() => {
    // The theme was applied before paint by the script in the layout. Read it back here.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTheme(document.documentElement.dataset.theme === "midnight" ? "midnight" : "oat");
  }, []);

  useEffect(() => {
    // "/" opens Add, unless the person is typing somewhere.
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) return;
      if ((event.target as HTMLElement | null)?.closest("input, textarea, select, [contenteditable]") ||
          document.querySelector("dialog[open]")) return;
      event.preventDefault();
      props.onAdd();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const switchTheme = () => {
    const next: GroveTheme = theme === "midnight" ? "oat" : "midnight";
    setTheme(next);
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {
      // Storage can be turned off. The choice then lasts until the page closes.
    }
  };

  const { state, waiting, failed } = props.sync;
  const syncLabel = failed
    ? failed + (failed === 1 ? " change didn’t sync" : " changes didn’t sync")
    : waiting
      ? waiting + (waiting === 1 ? " change waiting" : " changes waiting")
      : state;
  const syncTone = failed ? "error" : waiting || state !== "Cloud synced" ? "waiting" : "ok";
  const page = (id: string) => ({
    "aria-current": tab === id ? ("page" as const) : undefined,
    onClick: () => props.onTab(id),
  });

  return (
    <header className="gs-topbar">
      <button type="button" className="gs-topbar-brand" aria-label="Steps, go to Today" onClick={() => props.onTab("Today")}>
        {/* eslint-disable-next-line @next/next/no-img-element -- a small SVG; nothing to optimise */}
        <img className="gs-logo" src="/favicon.svg" alt="" />
        <span>Steps</span>
      </button>
      <nav className="gs-topbar-sections" aria-label="Main views">
        {mainSections.map((section) => (
          <button key={section.id} type="button" className="gs-top-item" {...page(section.id)}>
            <span className="gs-bottom-icon">
              <section.icon size={19} aria-hidden="true" />
              {section.id === "Follow-ups" && props.followUps > 0 && (
                <i aria-label={props.followUps + " to chase"}>{props.followUps > 9 ? "9+" : props.followUps}</i>
              )}
            </span>
            {section.label}
          </button>
        ))}
        <button type="button" className="gs-topbar-add" title="Add (/)" onClick={props.onAdd}>
          <Plus size={18} aria-hidden="true" /> Add
        </button>
      </nav>
      <div className="gs-topbar-tools" role="group" aria-label="More">
        <button type="button" className="gs-top-item" {...page("Analytics")}>
          <ChartNoAxesColumnIncreasing size={19} aria-hidden="true" />
          Analytics
        </button>
        <button type="button" className="gs-top-item" aria-label={"Journal, " + syncLabel} title={syncLabel} onClick={props.onJournal}>
          <span className="gs-top-icon"><KeyRound size={19} aria-hidden="true" /><i data-tone={syncTone} /></span>
          Journal
        </button>
        <button type="button" className="gs-top-item" aria-label={props.updateAvailable ? "Updates, new version available" : "Updates"} onClick={props.onUpdates}>
          <span className="gs-top-icon"><RefreshCw size={19} aria-hidden="true" />{props.updateAvailable && <i data-tone="new" />}</span>
          Updates
        </button>
        <button type="button" className="gs-top-item" {...page("Knowledge Book")}>
          <BookOpen size={19} aria-hidden="true" />
          Guide
        </button>
        <button type="button" className="gs-top-item" aria-label={theme === "midnight" ? "Switch to the Oat theme" : "Switch to the Midnight theme"} onClick={switchTheme}>
          {theme === "midnight" ? <Sun size={19} aria-hidden="true" /> : <Moon size={19} aria-hidden="true" />}
          Theme
        </button>
      </div>
    </header>
  );
}

// The phone's main navigation, along the bottom of the screen.
export function BottomBar({ tab, followUps, onTab, onAdd }: {
  tab: string;
  followUps: number;
  onTab: (tab: string) => void;
  onAdd: () => void;
}) {
  const button = (section: (typeof mainSections)[number]) => (
    <button key={section.id} type="button" className="gs-bottom-item" aria-current={tab === section.id ? "page" : undefined}
      onClick={() => onTab(section.id)}>
      <span className="gs-bottom-icon">
        <section.icon size={22} aria-hidden="true" />
        {section.id === "Follow-ups" && followUps > 0 && <i aria-label={followUps + " to chase"}>{followUps > 9 ? "9+" : followUps}</i>}
      </span>
      {section.label}
    </button>
  );
  return (
    <nav className="gs-bottom" aria-label="Main">
      {mainSections.slice(0, 2).map(button)}
      <button type="button" className="gs-bottom-add" aria-label="Add a reminder, goal, learning or follow-up" onClick={onAdd}>
        <Plus size={26} aria-hidden="true" />
      </button>
      {mainSections.slice(2).map(button)}
    </nav>
  );
}
