"use client";
import { useEffect, useState } from "react";
import {
  Bell,
  BookOpen,
  CalendarDays,
  ChartNoAxesColumnIncreasing,
  ChevronLeft,
  Columns3,
  Ellipsis,
  KeyRound,
  Menu,
  Moon,
  Plus,
  RefreshCw,
  Sprout,
  Sun,
  SunMedium,
  X,
  type LucideIcon,
} from "lucide-react";

// The two colour themes. Midnight: Midnight Navy, Powder Blue and Sunflower Yellow.
// Oat: Oat Milk, Forest Green and Tomato Red. Each uses the 60 / 30 / 10 rule. Oat is the default.
export type GroveTheme = "midnight" | "oat";
export const THEME_KEY = "habit-grove-theme";
const COLLAPSE_KEY = "habit-grove-sidebar-collapsed";

type Item = {
  id: string;
  label: string;
  icon: LucideIcon;
  badge?: number;
  tone?: "accent";
  active: boolean;
  go: () => void;
};

export type SidebarProps = {
  tab: string;
  /** Follow-ups to chase today, shown as a count. */
  followUps: number;
  today: { done: number; total: number };
  sync: { state: string; waiting: number; failed: number };
  updateAvailable: boolean;
  onTab: (tab: string) => void;
  onAdd: () => void;
  onSound: () => void;
  onJournal: () => void;
  onUpdates: () => void;
};

// The main sections. The phone's bottom bar shows the first four, with Add in the middle.
// "Planner" is the Calendar's section name in the page.
export const mainSections: { id: string; label: string; icon: LucideIcon }[] = [
  { id: "Today", label: "Today", icon: SunMedium },
  { id: "Planner", label: "Calendar", icon: CalendarDays },
  { id: "Follow-ups", label: "Follow-ups", icon: Columns3 },
  { id: "Goal Map", label: "Goal Map", icon: Sprout },
];

const store = {
  get(key: string) {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string) {
    try {
      localStorage.setItem(key, value);
    } catch {
      // Storage can be turned off. The choice then lasts until the page closes.
    }
  },
};

export function GroveSidebar(props: SidebarProps) {
  const { tab } = props;
  const [theme, setTheme] = useState<GroveTheme>("oat");
  const [collapsed, setCollapsed] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    // The theme was applied before paint by the script in the layout. Read it back here.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTheme(document.documentElement.dataset.theme === "midnight" ? "midnight" : "oat");
    setCollapsed(store.get(COLLAPSE_KEY) === "1");
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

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
    store.set(THEME_KEY, next);
  };
  const toggleCollapsed = () => {
    setCollapsed((value) => {
      store.set(COLLAPSE_KEY, value ? "0" : "1");
      return !value;
    });
  };
  // Every action from the drawer closes it on a phone.
  const run = (fn: () => void) => () => {
    setOpen(false);
    fn();
  };

  const items: Item[] = [
    ...mainSections.map((section) => ({
      ...section,
      badge: section.id === "Follow-ups" ? props.followUps : undefined,
      tone: section.id === "Follow-ups" ? ("accent" as const) : undefined,
      active: tab === section.id,
      go: run(() => props.onTab(section.id)),
    })),
    {
      id: "Analytics",
      label: "Analytics",
      icon: ChartNoAxesColumnIncreasing,
      active: tab === "Analytics",
      go: run(() => props.onTab("Analytics")),
    },
    { id: "Guide", label: "Guide", icon: BookOpen, active: tab === "Knowledge Book", go: run(() => props.onTab("Knowledge Book")) },
  ];
  const current = items.find((item) => item.active)?.label ?? "Today";
  const percent = props.today.total ? Math.round((props.today.done * 100) / props.today.total) : 0;
  const { state, waiting, failed } = props.sync;
  const syncLabel = failed
    ? failed + (failed === 1 ? " change didn’t sync" : " changes didn’t sync")
    : waiting
      ? waiting + (waiting === 1 ? " change waiting" : " changes waiting")
      : state;
  const syncTone = failed ? "error" : waiting || state !== "Cloud synced" ? "waiting" : "ok";
  const ring = 2 * Math.PI * 17;

  return (
    <>
      <div className="gs-topbar">
        <button type="button" className="gs-topbar-menu" aria-label="Open menu" aria-expanded={open} onClick={() => setOpen(true)}>
          <Menu size={19} />
        </button>
        <button type="button" className="gs-topbar-brand" onClick={() => props.onTab("Today")}>
          {/* eslint-disable-next-line @next/next/no-img-element -- a small SVG; nothing to optimise */}
          <img className="gs-logo" src="/favicon.svg" alt="" />
          Steps
        </button>
        <span className="gs-topbar-where">{current}</span>
      </div>
      <div className="gs-backdrop" data-open={open || undefined} onClick={() => setOpen(false)} aria-hidden="true" />
      <aside
        className="grove-sidebar"
        aria-label="Steps"
        data-collapsed={collapsed || undefined}
        data-open={open || undefined}
      >
        <div className="gs-panel">
          <div className="gs-head">
            {/* eslint-disable-next-line @next/next/no-img-element -- a small SVG; nothing to optimise */}
          <img className="gs-logo" src="/favicon.svg" alt="" />
            <div className="gs-brand">
              <b>Steps</b>
              <small>Personal planner</small>
            </div>
            <button
              type="button"
              className="gs-round gs-collapse"
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              onClick={toggleCollapsed}
            >
              <ChevronLeft size={15} />
            </button>
            <button type="button" className="gs-round gs-close" aria-label="Close menu" onClick={() => setOpen(false)}>
              <X size={15} />
            </button>
          </div>
          <button type="button" className="gs-search" onClick={run(props.onAdd)} title="Add (/)">
            <Plus size={16} aria-hidden="true" />
            <span className="gs-label">Add new…</span>
            <kbd>/</kbd>
          </button>
          <nav className="gs-nav" aria-label="Main views">
            <ul>
              {items.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    className="gs-item"
                    data-active={item.active || undefined}
                    aria-current={item.active ? "page" : undefined}
                    title={collapsed ? item.label : undefined}
                    onClick={item.go}
                  >
                    <item.icon size={18} aria-hidden="true" />
                    <span className="gs-label">{item.label}</span>
                    {item.badge ? (
                      <span className="gs-badge" data-tone={item.tone} aria-label={item.badge + " to chase"}>
                        {item.badge > 99 ? "99+" : item.badge}
                      </span>
                    ) : null}
                  </button>
                </li>
              ))}
            </ul>
          </nav>
          <div className="gs-today">
            <svg width="44" height="44" viewBox="0 0 44 44" role="img" aria-label={`Today ${percent}% done`}>
              <circle cx="22" cy="22" r="17" className="gs-ring-track" />
              <circle
                cx="22"
                cy="22"
                r="17"
                className="gs-ring-value"
                strokeDasharray={ring}
                strokeDashoffset={ring * (1 - percent / 100)}
                transform="rotate(-90 22 22)"
              />
              <text x="22" y="22" textAnchor="middle" dominantBaseline="central">{percent}%</text>
            </svg>
            <div className="gs-label">
              <b>Today</b>
              <small>{props.today.done} of {props.today.total} done</small>
            </div>
            <button type="button" className="gs-cta" onClick={run(() => props.onTab("Today"))}>Check in</button>
          </div>
          <div className="gs-foot">
            <span className="gs-avatar" aria-hidden="true">
              <KeyRound size={16} />
              <i data-tone={syncTone} />
            </span>
            <div className="gs-label">
              <b>My journal</b>
              <small role="status">{syncLabel}</small>
            </div>
            <button type="button" className="gs-more" aria-label="Journal access" onClick={run(props.onJournal)}>
              <Ellipsis size={17} />
            </button>
          </div>
        </div>
        <div className="gs-rail">
          <button type="button" className="gs-rail-main" aria-label="Add a reminder or goal" title="Add" onClick={run(props.onAdd)}>
            <Plus size={19} />
          </button>
          <span className="gs-rail-rule" aria-hidden="true" />
          <button type="button" aria-label="Reminder sound" title="Reminder sound" onClick={run(props.onSound)}>
            <Bell size={17} />
          </button>
          <button type="button" aria-label="Journal access" title="Journal access" onClick={run(props.onJournal)}>
            <KeyRound size={17} />
          </button>
          <button
            type="button"
            aria-label={props.updateAvailable ? "Update available" : "App updates"}
            title={props.updateAvailable ? "Update available" : "App updates"}
            data-dot={props.updateAvailable || undefined}
            onClick={run(props.onUpdates)}
          >
            <RefreshCw size={17} />
          </button>
          <button
            type="button"
            aria-label={theme === "midnight" ? "Switch to the Oat theme" : "Switch to the Midnight theme"}
            title={theme === "midnight" ? "Oat theme" : "Midnight theme"}
            onClick={switchTheme}
          >
            {theme === "midnight" ? <Sun size={17} /> : <Moon size={17} />}
          </button>
          <span className="gs-rail-label" aria-hidden="true">{current}</span>
        </div>
      </aside>
    </>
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
