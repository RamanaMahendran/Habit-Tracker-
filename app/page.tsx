"use client";
import {
  useState,
  useEffect,
  useMemo,
  useRef,
  useCallback,
  type FormEvent,
} from "react";
import {
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Leaf,
  Bell,
  CalendarPlus,
  Download,
  SkipForward,
  ChevronDown,
  ChevronUp,
  Target,
  X,
  Ellipsis,
  SquarePen,
  CloudCheck,
  NotebookPen,
  Flame,
  GraduationCap,
  Columns3,
  type LucideIcon,
} from "lucide-react";
import {
  isTask,
  isInboxTask,
  isTracked,
  validQuantity,
  type Measurement,
  indiaDay,
  indiaTime,
  moveDay,
  displayDay,
  displayTime,
  dateObj,
  blank,
  indexJournal,
  isOverdue,
  advanceReminderAt,
  reminderAt,
  reminderDay,
  DEFAULT_DURATION,
  NEXT_STEP_LIMIT,
  wantsLog,
  durationLabel,
  type Row,
  type Habit,
  type Session,
  SESSION_LIMIT,
  FOLLOW_UP_LOG_LIMIT,
} from "@/lib/habits";
import { comparisonRanges, periodBounds, type ProgressPeriod } from "@/lib/progress-period";
import {
  productivityAreas,
  productivityArea,
  type ProductivityArea,
} from "@/lib/productivity";
import { ProgressDashboard } from "@/components/daily-progress";
import { GoalMap } from "@/components/goal-map";
import { CalendarView } from "@/components/calendar-view";
import { AgendaView, MonthView } from "@/components/calendar-month";
import { countGoalCheckIns, goalAreas, goalMapEnd, goalMapStart, goalMapYear, readGoalMap, type GoalArea, type GoalMapChange } from "@/lib/goal-map";
import { AndroidUpdate } from "@/components/android-update";
import { classification } from "@/lib/categories";
import {
  audioReadyEvent,
  ring,
  soundEnabled,
  useAudioUnlock,
} from "@/components/reminder-sound";
import release from "../public/version.json";
import { workbook, saveFile, calendar } from "@/lib/downloads";

import { CheckInButtons } from "@/components/check-in-buttons";
import { checkInLabel } from "@/lib/check-in-labels";
import { JournalAccess } from "@/components/journal-access";
import { JournalBackup } from "@/components/journal-backup";
import { onJournalSwitch } from "@/lib/journal-key";
import { notificationActionsPreference, syncNotificationActions } from "@/lib/notification-actions";
import { useJournal } from "@/lib/use-journal";
import type { Change } from "@/lib/journal-storage";
import { useAndroidBridge, useAndroidReminderSync } from "@/lib/android-bridge";
import { isMinuteUnit, isWalkingHabit, walkingGoalProgress } from "@/components/walking-performance";
import { DAILY_STEP_TARGET, isStepUnit } from "@/lib/steps";
import { savedHealth, savedReport } from "@/lib/health-log";
import { useHealthSync } from "@/lib/use-health-sync";
import { useBackLayers } from "@/lib/use-back-layers";
import { DayList } from "@/components/day-list";
import { BottomBar, TopBar } from "@/components/grove-nav";
import { TodayView, type FollowUpSummary, type GoalProgress } from "@/components/today-view";
import { FollowUps, type FollowUpItem } from "@/components/follow-ups";
import { ItemDetail, kindOf } from "@/components/item-detail";
import { SoundSettings } from "@/components/reminder-sound";
import { Badge, Fields, Modal, TimelineBadge, validHabitDetails } from "@/components/plan-editor";
import { habitStreaks, weekStart, weekTotals } from "@/lib/streaks";

type CalendarMode = "Day" | "Week" | "Month" | "Agenda";
const calendarModes: CalendarMode[] = ["Day", "Week", "Month", "Agenda"];
type PlannerView = "Calendar" | "Board" | "Timeline" | "Scheduled" | "All habits" | "Tasks" | "Inbox" | "Journal";
type InstallPromptEvent = Event & { prompt: () => Promise<unknown> };
// When a reminder alerts: 10 minutes early, and at its time.
function alertMoments(row: Row) {
  const early = advanceReminderAt(row);
  return early === undefined ? [] : [early, reminderAt(row)];
}
export default function App() {
  useAudioUnlock();
  const android = useAndroidBridge();
  const {
    events,
    snapshot,
    resolvePending,
    refresh,
    save,
    error,
    state,
    busy,
    legacyAvailable,
    importPrevious,
  } = useJournal();
  const [access, setAccess] = useState(false);
  const [chooser, setChooser] = useState(false), [soundOpen, setSoundOpen] = useState(false);
  // An item's own page, opened from Today or Follow-ups. log opens its session or visit form.
  const [detail, setDetail] = useState<{ id: string; log?: boolean } | null>(null);
  useEffect(() => {
    if (new URLSearchParams(location.search).get("previous") === "1")
      // Reads browser-only state after hydration, so the server render stays identical.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setAccess(true);
    window.addEventListener("storage", onJournalSwitch);
    return () => window.removeEventListener("storage", onJournalSwitch);
  }, []);
  const journal = useMemo(() => indexJournal(events), [events]);
  const healthSaved = useMemo(() => savedHealth(events), [events]);
  const tasks = useMemo(() => journal.taskRows(), [journal]);
  const inbox = journal.current.filter((item) => !item.archived && isInboxTask(item)).reverse();
  const openTasks = tasks.filter((row) => row.status === "Pending");
  const closedTasks = tasks.filter((row) => row.status !== "Pending").reverse();
  const [tab, setTab] = useState("Today"),
    [day, setDay] = useState(indiaDay),
    [now, setNow] = useState(() => new Date()),
    [view, setView] = useState<PlannerView>("Calendar"),
    [calendarMode, setCalendarMode] = useState<CalendarMode>("Day"),
    [skipAsk, setSkipAsk] = useState(false),
    [habitScope, setHabitScope] = useState<{ row: Row; patch: Partial<Habit>; text: string } | null>(null),
    [logAsk, setLogAsk] = useState<Row | null>(null),
    [logLearned, setLogLearned] = useState(""),
    [logNext, setLogNext] = useState(""),
    [logRating, setLogRating] = useState(0),
    [logAddTask, setLogAddTask] = useState(true),
    [logDate, setLogDate] = useState(""),
    [calendarOpen, setCalendarOpen] = useState<string | null>(null),
    [draft, setDraft] = useState<Habit | null>(null),
    [draftGoal, setDraftGoal] = useState<GoalArea | null>(null),
    [taskActions, setTaskActions] = useState<{ id: string; day: string } | null>(null),
    [laterDate, setLaterDate] = useState<string | null>(null),
    [laterFailed, setLaterFailed] = useState(false),
    [editing, setEditing] = useState(false),
    [toast, setToast] = useState(""),
    [undo, setUndo] = useState<{ message: string; run: () => Promise<boolean> } | null>(null),
    [dashboardDay, setDashboardDay] = useState(indiaDay),
    [dashboardPeriod, setDashboardPeriod] = useState<ProgressPeriod>("1 week"),
    [dashboardCustom, setDashboardCustom] = useState<{ start: string; end: string } | undefined>(undefined),
    [area, setArea] = useState<ProductivityArea | "All">("All"),
    [activityHabit, setActivityHabit] = useState(""),
    [goalFocus, setGoalFocus] = useState<GoalArea | "">(""),
    [logOpen, setLogOpen] = useState(true),
    [period, setPeriod] = useState("dashboard"),
    [limit, setLimit] = useState(50),
    [exporting, setExporting] = useState(false);
  const draftAllowsInbox = !editing || inbox.some((item) => item.id === draft?.id);
  const [record, setRecord] = useState<{
    r: Row;
    time: string;
    note: string;
    amount?: string;
    unit?: string;
    requireAmount?: boolean;
  } | null>(null);
  const [recordError, setRecordError] = useState("");
  const today = indiaDay(now);
  const tracksWalking = journal.current.some((item) => !item.archived &&
    (isWalkingHabit(item.title) || (item.goal && isStepUnit(item.goal.unit))));
  const saveHealthReport = useHealthSync({
    android: tracksWalking ? android : undefined,
    saved: healthSaved,
    ready: state === "Cloud synced" && !busy,
    today,
    save,
  });
  const laterTask = taskActions && !closedTasks.some((row) => row.id === taskActions.id)
    ? openTasks.find((row) => row.id === taskActions.id && row.day === taskActions.day)
    : undefined;
  const tomorrow = moveDay(today, 1);
  const laterMin = laterTask && reminderDay(laterTask) >= tomorrow
    ? moveDay(reminderDay(laterTask), 1)
    : tomorrow;
  const deviceReminders = useMemo(() => {
    if (!android || state === "Connecting" ||
      (state !== "Cloud synced" && !journal.current.length)) return null;
    const times = new Set<number>();
    const currentTime = now.getTime();
    for (let offset = 0; offset < 30; offset++) {
      for (const row of journal.checkIns(moveDay(today, offset))) {
        // Ring 10 minutes early, and again at the time itself.
        for (const alertTime of alertMoments(row))
          if (alertTime > currentTime - 60_000) times.add(alertTime);
      }
    }
    return [...times].sort((a, b) => a - b);
  }, [android, journal, state, today, now]);
  useAndroidReminderSync(android, deviceReminders);
  const lastToday = useRef(today);
  useEffect(() => {
    const previous = lastToday.current;
    lastToday.current = today;
    if (previous !== today)
      setDay((current) => (current === previous ? today : current));
  }, [today]);
  const monday = moveDay(day, -((dateObj(day).getUTCDay() + 6) % 7)),
    todayRows = journal.checkIns(today),
    due = todayRows.filter((r) => isOverdue(r, now));
  // The calendar keeps only the tapped block's key, so its details stay current.
  const calendarRow = calendarOpen
    ? (() => {
        const [, openDay] = calendarOpen.split("|");
        return [...journal.checkIns(openDay), ...journal.checkIns(moveDay(openDay, 1))]
          .find((row) => `${row.id}|${row.day}|${row.slot}` === calendarOpen);
      })()
    : undefined;
  const sounded = useRef(new Set<string>());
  const notified = useRef(new Set<string>());
  const [dismissed, setDismissed] = useState<string[]>([]);
  const dueKey = (row: Row) => [row.id, row.day, row.slot, row.time].join("|");
  const openAlerts = due.filter((row) => !dismissed.includes(dueKey(row)));
  const alert = openAlerts[0];
  useEffect(() => {
    const tick = () => setNow(new Date());
    const timer = setInterval(tick, 15000);
    document.addEventListener("visibilitychange", tick);
    window.addEventListener("pageshow", tick);
    window.addEventListener("focus", tick);
    window.addEventListener(audioReadyEvent, tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
      window.removeEventListener("pageshow", tick);
      window.removeEventListener("focus", tick);
      window.removeEventListener(audioReadyEvent, tick);
    };
  }, []);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), undo?.message === toast ? 9000 : 5500);
    return () => clearTimeout(timer);
  }, [toast, undo]);
  useEffect(() => {
    if (android) return;
    if (document.visibilityState === "visible") {
      // Chime for each alert moment reached in the last 15 minutes that hasn't sounded yet,
      // so opening the app shortly after a reminder still plays it.
      const currentTime = now.getTime();
      const unheard: string[] = [];
      for (const row of [...journal.checkIns(today), ...journal.checkIns(moveDay(today, 1))])
        for (const moment of alertMoments(row)) {
          const key = dueKey(row) + "|" + moment;
          if (moment <= currentTime && currentTime - moment < 15 * 60_000 && !sounded.current.has(key)) unheard.push(key);
        }
      if (unheard.length && soundEnabled() && ring()) {
        for (const key of unheard) sounded.current.add(key);
      }
      return;
    }
    if (
      !openAlerts.length ||
      typeof Notification === "undefined" ||
      Notification.permission !== "granted" ||
      localStorage.getItem("grove.push") === "on" ||
      !("serviceWorker" in navigator)
    )
      return;
    const pending = openAlerts.filter(
      (row) => !notified.current.has(dueKey(row)),
    );
    if (!pending.length) return;
    for (const row of pending) notified.current.add(dueKey(row));
    navigator.serviceWorker
      .getRegistration()
      .then(async (reg) => {
        if (!reg?.active) throw Error("Notifications are not ready");
        await reg.showNotification("Steps reminder", {
          body: "Open Steps to view your check-ins.",
          tag: "grove-due",
          renotify: true,
          silent: false,
          vibrate: [120, 95, 120, 160, 250],
          icon: "/icon-192.png",
          data: { view: "chat" },
        } as NotificationOptions);
      })
      .catch(() => {
        for (const row of pending) notified.current.delete(dueKey(row));
      });
  }, [android, openAlerts, journal, now, today]);
  const bounds = periodBounds(dashboardPeriod, dashboardDay, today, dashboardCustom);
  const readRows = useCallback(
    (start: string, end: string) => {
      const result: Row[] = [];
      for (
        let date = end;
        date >= start && date >= journal.first;
        date = moveDay(date, -1)
      )
        result.push(...journal.rows(date));
      return result;
    },
    [journal],
  );
  // A goal's amount so far in its period. Walking and steps use Health Connect where it has synced.
  const goalProgress = (row: Row): GoalProgress => {
    const goal = row.goal!;
    const start = goal.period === "Day" ? today : goal.period === "Week" ? weekStart(today) : today.slice(0, 7) + "-01";
    const rows = readRows(start, today).filter((item) => item.id === row.id && item.status === "Done");
    const todaySteps = healthSaved.get(today)?.steps;
    if (isWalkingHabit(row.title) && isMinuteUnit(goal.unit)) {
      const walked = walkingGoalProgress(rows, savedReport(healthSaved, start, today));
      return { value: walked.minutes, synced: walked.synced, steps: todaySteps };
    }
    if (isStepUnit(goal.unit)) {
      let steps = 0, synced = false;
      for (let date = start; date <= today; date = moveDay(date, 1)) {
        const counted = healthSaved.get(date)?.steps;
        if (counted !== undefined) { steps += counted; synced = true; }
        else steps += rows.find((item) => item.day === date)?.measurement?.value ?? 0;
      }
      return { value: steps, synced, phoneCounts: todaySteps !== undefined };
    }
    const value = rows.reduce((total, item) =>
      total + (item.measurement && item.measurement.unit === goal.unit ? item.measurement.value : 0), 0);
    return { value, synced: false };
  };
  // Follow-ups are the one-time items: each open one, with its row when it has a date.
  const followUpItems: FollowUpItem[] = [
    ...openTasks.map((row) => ({ plan: journal.current.find((item) => item.id === row.id) ?? row, row })),
    ...inbox.map((plan) => ({ plan })),
  ];
  const followUpDue = (item: FollowUpItem) => (item.row ? reminderDay(item.row) : item.plan.start);
  const chaseNow = followUpItems.filter((item) => !followUpDue(item) || followUpDue(item) <= today)
    .sort((a, b) => (followUpDue(a) || "9999").localeCompare(followUpDue(b) || "9999"));
  const followUpSummary: FollowUpSummary = {
    due: chaseNow.length,
    first: chaseNow[0] && {
      title: chaseNow[0].plan.title,
      overdueDays: followUpDue(chaseNow[0])
        ? Math.round((dateObj(today).getTime() - dateObj(followUpDue(chaseNow[0])).getTime()) / 86_400_000)
        : 0,
    },
  };
  // "I followed up": note today and ask again in three days.
  async function followedUp(item: FollowUpItem) {
    await logFollowUp(item.plan, { day: today }, moveDay(today, 3));
  }
  // Saves a follow-up or visit in the item's history and sets when it comes up next.
  async function logFollowUp(plan: Habit, entry: { day: string; note?: string }, nextStart: string) {
    const log = [...(plan.followUp?.log ?? []), entry].slice(-FOLLOW_UP_LOG_LIMIT);
    const ok = await save([planChange({ ...plan, start: nextStart, followUp: { ...plan.followUp, log } })]);
    if (ok) setToast(plan.title + " · next " + displayDay(nextStart, { weekday: "short", day: "numeric", month: "short" }));
    return ok;
  }
  async function reschedule(plan: Habit, start: string) {
    const ok = await save([planChange({ ...plan, start })]);
    if (ok) setToast(plan.title + " · " + displayDay(start, { weekday: "short", day: "numeric", month: "short" }));
    return ok;
  }
  // Adds a learning session to the day's check-in, keeping earlier sessions and amounts.
  async function logSession(row: Row, session: Session, nextStep: string) {
    const before = row.status === "Done" ? row.sessions ?? [] : [];
    const sessions = [...before, session].slice(-SESSION_LIMIT);
    const legacy = row.status === "Done" && !before.length ? row.measurement?.value ?? 0 : 0;
    const learnt = legacy + sessions.filter((item) => item.kind === "learn").reduce((total, item) => total + item.minutes, 0);
    const practised = sessions.filter((item) => item.kind === "practise").reduce((total, item) => total + item.minutes, 0);
    const unit = row.goal?.unit;
    const ok = await save([{
      uid: crypto.randomUUID(), habit: row.id, kind: "status", day: row.day,
      payload: {
        status: "Done",
        note: row.status === "Done" ? row.note ?? "" : "",
        slot: row.slot,
        actualTime: row.actualTime || (row.day === today ? indiaTime() : undefined),
        sessions,
        ...(practised ? { practise: practised } : {}),
        ...(learnt && unit ? { measurement: { value: learnt, unit } } : {}),
        ...(nextStep || row.nextStep ? { nextStep: nextStep || row.nextStep } : {}),
        ...(row.rating ? { rating: row.rating } : {}),
      },
    }]);
    if (ok) setToast(row.title + " · " + session.minutes + " min " + (session.kind === "learn" ? "learning" : "practice") + " saved");
    return ok;
  }
  function exportItem(plan: Habit, rows: Row[]) {
    try {
      const bytes = workbook(rows, events.filter((entry) => entry.habit === plan.id), [plan]);
      saveFile(new Uint8Array(bytes).buffer, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        plan.title.replace(/[^\p{L}\p{N} _-]/gu, "").trim().replace(/\s+/g, "-").toLowerCase() + "-" + today + ".xlsx");
    } catch {
      setToast("The file could not be created. Please retry.");
    }
  }
  // A goal's amount on one day: Health Connect for walking and steps where it synced.
  const dayValue = (plan: Habit, history: Row[]) => (date: string) => {
    const row = history.find((item) => item.day === date && item.status === "Done");
    const health = healthSaved.get(date);
    if (plan.goal && isWalkingHabit(plan.title) && isMinuteUnit(plan.goal.unit) && health?.minutes !== undefined) return health.minutes;
    if (plan.goal && isStepUnit(plan.goal.unit) && health?.steps !== undefined) return health.steps;
    return row?.measurement?.value ?? 0;
  };
  const detailPlan = detail ? journal.current.find((item) => item.id === detail.id) : undefined;
  const detailHistory = useMemo(
    // The item's whole history, and its plan to the end of this year for weeks and months still to come.
    () => (detail ? readRows(journal.first, today.slice(0, 4) + "-12-31").filter((row) => row.id === detail.id) : []),
    [detail, readRows, today, journal.first],
  );
  // Done. A follow-up dated later, or with no date, moves to today first so today can hold the check-in.
  async function finishFollowUp(item: FollowUpItem) {
    if (item.row && item.row.day <= today) {
      await mark(item.row, "Done");
      return;
    }
    if (!(await save([planChange({ ...item.plan, start: today })]))) return;
    if (await save([{
      uid: crypto.randomUUID(), habit: item.plan.id, kind: "status", day: today,
      payload: { status: "Done", note: "", slot: "", actualTime: indiaTime() },
    }])) setToast(item.plan.title + " · Done");
  }
  const addChoices: { label: string; hint: string; icon: LucideIcon; preset: Partial<Habit> }[] = [
    { label: "Reminder", hint: "Something to do on time, like a medicine. You answer Done or Skip.", icon: Bell,
      preset: { repeat: "Daily", time: "08:00" } },
    { label: "Goal", hint: "Something to build up to, like walking 30 minutes. You log amounts.", icon: Target,
      preset: { repeat: "Daily", goal: { target: 30, unit: "min", period: "Day" } } },
    { label: "Learning", hint: "Something you learn and practise, with a note and a next step each time.", icon: GraduationCap,
      preset: { repeat: "Daily", category: "Learning", autoCategory: false, journal: true, goal: { target: 20, unit: "min", period: "Day" } } },
    { label: "Follow-up", hint: "Something waiting on someone else. You choose when to chase it.", icon: Columns3,
      preset: { repeat: "Once", start: moveDay(today, 3), time: "" } },
  ];
  // The + and - buttons on a daily goal save the new amount as a check-in.
  async function adjustCounter(row: Row, delta: number) {
    if (busy || !row.goal) return;
    const current = row.status === "Done" ? row.measurement?.value ?? 0 : 0;
    const value = Math.min(1_000_000, Math.max(0, current + delta));
    if (value === current) return;
    const payload = value > 0
      ? { status: "Done", note: row.note ?? "", slot: row.slot, measurement: { value, unit: row.goal.unit },
          actualTime: row.actualTime || (row.day === indiaDay() ? indiaTime() : undefined) }
      : { status: "Pending", note: "", slot: row.slot };
    await save([{ uid: crypto.randomUUID(), habit: row.id, kind: "status", day: row.day, payload }]);
  }
  const calendarRows = useCallback(
    (date: string) => journal.checkIns(date).filter((row) => isTracked(row) || row.status !== "Done"),
    [journal],
  );
  const goalMap = useMemo(() => readGoalMap(events), [events]);
  const goalCounts = useMemo(() => {
    if (tab !== "Goal Map" || today < goalMapStart) return new Map();
    const ids = new Set([...goalMap.values()].flatMap(({ actions }) => [...actions]));
    if (!ids.size) return new Map();
    return countGoalCheckIns(readRows(goalMapStart, today < goalMapEnd ? today : goalMapEnd).filter(isTracked), ids, today);
  }, [tab, today, goalMap, readRows]);
  const periodRows = useMemo(
    () =>
      tab === "Analytics"
        ? readRows(bounds.start, bounds.end).filter((row) => !row.outsideDay && isTracked(row))
        : [],
    [tab, readRows, bounds.start, bounds.end],
  );
  // Streaks look back 120 days, and the week recap compares this week with last week.
  const streakInfo = useMemo(() => {
    if (tab !== "Analytics") return null;
    const rows = readRows(moveDay(today, -120), today).filter(isTracked);
    return { streaks: habitStreaks(rows, today), ...weekTotals(rows, today) };
  }, [tab, readRows, today]);
  const goalCards = useMemo(
    () => tab !== "Analytics" ? [] : goalAreas.flatMap((name) => {
      const goal = goalMap.get(name);
      if (!goal?.vision) return [];
      const rows = periodRows.filter((row) => goal.actions.has(row.id));
      const done = rows.filter((row) => row.status === "Done").length;
      const actions = [...goal.actions]
        .map((id) => journal.current.find((habit) => habit.id === id))
        .filter((habit): habit is Habit => Boolean(habit) && !habit!.archived);
      return [{ name, vision: goal.vision, done, total: rows.length, actions }];
    }),
    [tab, goalMap, periodRows, journal],
  );
  const matchesDashboardFilter = useCallback(
    (row: Row) => (!activityHabit || row.id === activityHabit) &&
      (!goalFocus || Boolean(goalMap.get(goalFocus)?.actions.has(row.id))) &&
      (area === "All" || productivityArea(row.category) === area),
    [activityHabit, area, goalFocus, goalMap],
  );
  const dashboardRows = useMemo(() => periodRows.filter(matchesDashboardFilter), [periodRows, matchesDashboardFilter]);
  const comparison = useMemo(() => {
    if (tab !== "Analytics") return;
    const ranges = comparisonRanges(dashboardPeriod, { start: bounds.start, end: bounds.end }, today);
    if (!ranges) return;
    return {
      ...ranges,
      currentRows: dashboardRows.filter((row) => row.day <= ranges.current.end),
      previousRows: readRows(ranges.previous.start, ranges.previous.end)
        .filter((row) => !row.outsideDay && matchesDashboardFilter(row)),
    };
  }, [tab, dashboardPeriod, bounds.start, bounds.end, today, dashboardRows, readRows, matchesDashboardFilter]);
  const selectedHabit = journal.current.find((habit) => habit.id === activityHabit);
  // The steps target follows the selected walking habit, or the first active one.
  const stepHabit = selectedHabit && isWalkingHabit(selectedHabit.title)
    ? selectedHabit
    : journal.current.find((habit) => !habit.archived && !isTask(habit) && isWalkingHabit(habit.title));
  const history = useMemo(() => {
    if (period === "dashboard") return dashboardRows;
    if (tab !== "Analytics") return [];
    const start =
      period === "all" ? journal.first : moveDay(today, 1 - Number(period));
    return readRows(start, today).filter(
      (row) => !row.outsideDay && matchesDashboardFilter(row),
    );
  }, [dashboardRows, tab, period, readRows, journal.first, today, matchesDashboardFilter]);
  const changeDashboardDay = (d: string) => {
    setDashboardDay(d);
    setLimit(50);
  };
  const changeDashboardPeriod = (v: ProgressPeriod) => {
    setDashboardPeriod(v);
    setLimit(50);
  };
  const newDraft = (h?: Partial<Habit>, goal: GoalArea | null = null) => {
    setEditing(false);
    setDraftGoal(goal);
    setDraft({ ...blank(day), ...h });
  };
  const edit = (h: Habit) => {
    setEditing(true);
    setDraftGoal(null);
    setDraft({ ...h });
  };
  function planChange(h: Habit, from?: string): Change {
    return {
      uid: crypto.randomUUID(),
      habit: h.id,
      kind: "plan",
      day: today,
      payload: { ...h, ...classification(h) },
      ...(from && from > today ? { applyFrom: from } : {}),
    };
  }
  function goalMapChange(change: GoalMapChange, planId?: string): Change {
    return {
      uid: crypto.randomUUID(),
      habit: planId ?? crypto.randomUUID(),
      kind: "goal-map",
      day: today,
      payload: change,
    };
  }
  const skipConfirmed = useRef(false);
  const logConfirmed = useRef(false);
  // Saves the learning log with the check-in, and can add the next step as a task.
  async function finishLog(withText: boolean) {
    const row = logAsk;
    if (!row || busy) return;
    const learned = withText ? logLearned.trim() : "";
    const next = withText ? logNext.trim() : "";
    const rating = withText && logRating ? logRating : undefined;
    logConfirmed.current = true;
    const ok = await mark(row, "Done", learned, undefined, undefined, next || undefined, rating);
    logConfirmed.current = false;
    if (!ok) return;
    setLogAsk(null);
    if (next && logAddTask && logDate >= today) {
      const task: Habit = {
        ...blank(logDate),
        title: next,
        category: row.category,
        autoCategory: false,
        repeat: "Once",
        time: "",
        planNote: "Next step after “" + row.title + "”",
      };
      if (await save([planChange(task)]))
        setToast("Added “" + next + "” for " + displayDay(logDate, { weekday: "short", day: "numeric", month: "short" }));
    }
  }
  function canPostpone(row: Row) {
    return row.status === "Pending" && isTask(row) &&
      openTasks.some((task) => task.id === row.id && task.day === row.day) &&
      !closedTasks.some((task) => task.id === row.id);
  }
  function openPlanActions(row: Row) {
    if (canPostpone(row)) {
      setLaterDate(null);
      setLaterFailed(false);
      setSkipAsk(false);
      setTaskActions({ id: row.id, day: row.day });
    } else {
      edit(journal.current.find((item) => item.id === row.id) || row);
    }
  }
  async function postpone(date: string) {
    if (!laterTask || busy || date < laterMin) return;
    setLaterFailed(false);
    if (await save([{ ...planChange(laterTask), postponeTo: date }])) {
      setTaskActions(null);
      setSkipAsk(false);
      setToast("Moved to " + displayDay(date, { weekday: "short", day: "numeric", month: "short" }));
    } else {
      setLaterFailed(true);
    }
  }
  async function mark(
    r: Row,
    status: string,
    note = "",
    actualTime?: string,
    measurement?: Measurement | null,
    nextStep?: string,
    rating?: number,
  ) {
    // Skipping a one-time task drops it, so offer to move it to another day first.
    if (status === "Skipped" && !skipConfirmed.current && canPostpone(r)) {
      setLaterDate(null);
      setLaterFailed(false);
      setSkipAsk(true);
      setTaskActions({ id: r.id, day: r.day });
      return false;
    }
    skipConfirmed.current = false;
    if (status === "Done" && ((r.rolling && !actualTime) || (r.goal && measurement === undefined))) {
      setRecordError("");
      setRecord({
        r,
        time: r.actualTime || (r.day === indiaDay() ? indiaTime() : r.time),
        note,
        amount: r.measurement ? String(r.measurement.value) : "",
        unit: r.goal?.unit,
      });
      return false;
    }
    // Learning items ask what was learned and what comes next before they are marked done.
    if (status === "Done" && measurement === undefined && !note && !nextStep && !rating &&
        !logConfirmed.current && wantsLog(r)) {
      setLogLearned("");
      setLogNext("");
      setLogRating(0);
      setLogAddTask(true);
      setLogDate(tomorrow);
      setLogAsk(r);
      return false;
    }
    if (
      await save([
        {
          uid: crypto.randomUUID(),
          habit: r.id,
          kind: "status",
          day: r.day,
          payload: {
            status,
            note,
            nextStep: nextStep || undefined,
            rating,
            slot: r.slot,
            actualTime: status === "Done"
              ? actualTime || (r.day === indiaDay() ? indiaTime() : undefined)
              : undefined,
            measurement: measurement ?? undefined,
          },
        },
      ])
    ) {
      const message =
        r.title +
          (r.reviewPreviousDay
            ? " · Saved for " +
              displayDay(r.day, { month: "short", day: "numeric" })
            : r.inDay
              ? " · " + displayTime(r.time)
              : "") +
          " · " +
          checkInLabel(r, status);
      setToast(message);
      if (r.status !== status) {
        const before = r.status, uid = crypto.randomUUID();
        setUndo({
          message,
          run: () => save([{ uid, habit: r.id, kind: "status", day: r.day, payload: { status: before, note: "", slot: r.slot } }]),
        });
      }
      return true;
    }
    return false;
  }
  const renderScheduledRow = (r: Row, showTaskDate = false, showType = false) => (
      <div
        className="habitrow scheduled-habit"
        key={r.id + r.day + r.slot}
      >
        {r.checkInStyle !== "watched-missed" && (
          <button
            aria-label={
              (r.status === "Done" ? "Reopen " : "Complete ") +
              r.title +
              (r.inDay ? " at " + displayTime(r.time) : "")
            }
            disabled={
              busy ||
              reminderDay(r) > today ||
              (!!r.rolling && r.status === "Pending" && !r.next)
            }
            className={
              "check " + (r.status === "Done" ? "checked" : "")
            }
            onClick={() =>
              mark(r, r.status === "Done" ? "Pending" : "Done")
            }
          >
            <span className="check-mark">
              {r.status === "Done" && <Check size={15} />}
            </span>
          </button>
        )}
        {showType ? <TimelineBadge row={r} /> : <Badge cat={r.category} />}
        <div className="stretch">
          <b>{r.title}</b>
          <small>
            {showTaskDate && displayDay(reminderDay(r), { month: "short", day: "numeric", year: "numeric" }) + " · "}
            {r.outsideDay ? "Outside today" : displayTime(r.time)}
            {isTask(r) ? (showTaskDate ? "" : " · Task") : " · " + r.repeat}
            {r.actualTime && r.rolling
              ? " · Recorded at " + displayTime(r.actualTime)
              : ""}
            {r.rolling &&
            r.status === "Pending" &&
            !r.next &&
            !r.outsideDay
              ? " · Estimated"
              : ""}
            {r.reviewPreviousDay &&
              " · For " +
                displayDay(r.day, {
                  month: "short",
                  day: "numeric",
                })}
            {r.status !== "Pending" &&
            r.checkInStyle === "watched-missed"
              ? " · " + checkInLabel(r, r.status)
              : r.status === "Skipped"
                ? " · Skipped"
                : ""}
          </small>
          {r.planNote && <small className="plan-note">{r.planNote}</small>}
          {r.checkInStyle === "watched-missed" &&
            (r.status === "Pending" ? (
              <CheckInButtons
                row={r}
                disabled={busy || reminderDay(r) > today || !r.next}
                onMark={mark}
              />
            ) : (
              <button
                type="button"
                className="linkbtn reopen-check-in"
                disabled={busy || reminderDay(r) > today}
                onClick={() => mark(r, "Pending")}
              >
                Reopen
              </button>
            ))}
        </div>
        <button
          className="iconbtn"
          aria-label={(canPostpone(r) ? "Task options for " : "Edit ") + r.title}
          onClick={() => openPlanActions(r)}
        >
          <Ellipsis />
        </button>
      </div>
  );
  async function submitDraft(e: FormEvent) {
    e.preventDefault();
    if (draft && (!validHabitDetails(draft) || (!draftAllowsInbox && isInboxTask(draft)))) return;
    if (!draft) return;
    const changes = [planChange(draft)];
    if (draftGoal) changes.push(goalMapChange({ area: draftGoal, type: "link", linked: true }, draft.id));
    if (await save(changes)) {
      const task = isTask(draft);
      setToast(draftGoal ? `Added to your ${draftGoal} goal` : draft.title + (editing ? " · saved" : " · added"));
      if (!editing && task && tab !== "Follow-ups") setTab("Follow-ups");
      setDraft(null);
      setDraftGoal(null);
    }
  }
  async function exportExcel() {
    setExporting(true);
    try {
      const all: Row[] = [];
      for (let d = today; d >= journal.first; d = moveDay(d, -1))
        all.push(...journal.rows(d));
      const bytes = workbook(all, events, journal.current);
      saveFile(
        new Uint8Array(bytes).buffer,
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "habit-grove-" + today + ".xlsx",
      );
    } catch {
      setToast("The workbook could not be created. Please retry.");
    } finally {
      setExporting(false);
    }
  }
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    // Old links to the check-in chat or the task list open Today and Follow-ups.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (params.get("view") === "tasks" || params.get("view") === "board") setTab("Follow-ups");
    // Old links and bookmarks ended in ?view=habits, which forced the list. The Planner opens on Calendar.
    if (params.get("view") === "habits") window.history.replaceState(null, "", location.pathname + location.hash);
    if ("serviceWorker" in navigator)
      navigator.serviceWorker
        .register("/sw.js", { updateViaCache: "none" })
        .then((r) => {
          r.update().catch(() => {});
          const prepare = () => void navigator.serviceWorker.ready.then(async (registration) => {
            const resources = performance.getEntriesByType("resource").map((entry) => entry.name);
            registration.active?.postMessage({ action: "cache-shell", resources });
            await syncNotificationActions(registration,
              localStorage.getItem("grove.push") === "on" &&
              localStorage.getItem(notificationActionsPreference) === "on");
          }).catch(() => {});
          prepare();
          navigator.serviceWorker.addEventListener("controllerchange", prepare, { once: true });
        })
        .catch(() => {});
  }, []);
  const [updates, setUpdates] = useState(false),
    [available, setAvailable] = useState(""),
    [checking, setChecking] = useState(false),
    [updateMessage, setUpdateMessage] = useState("");
  const [installEvent, setInstallEvent] = useState<InstallPromptEvent | null>(null),
    [installed, setInstalled] = useState(false);
  useEffect(() => {
    // Reads browser-only state after hydration, so the server render stays identical.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setInstalled(window.matchMedia("(display-mode: standalone)").matches);
    const capture = (e: Event) => {
      e.preventDefault();
      setInstallEvent(e as InstallPromptEvent);
    };
    const finish = () => {
      setInstallEvent(null);
      setInstalled(true);
    };
    window.addEventListener("beforeinstallprompt", capture);
    window.addEventListener("appinstalled", finish);
    return () => {
      window.removeEventListener("beforeinstallprompt", capture);
      window.removeEventListener("appinstalled", finish);
    };
  }, []);
  const checkUpdate = useCallback(async () => {
    setChecking(true);
    try {
      const r = await fetch("/version.json?check=" + Date.now(), {
        cache: "no-store",
      });
      if (!r.ok) throw Error();
      const next = (await r.json()) as { version: string };
      if (!next.version) throw Error();
      setAvailable(next.version === release.version ? "" : next.version);
      setUpdateMessage(
        next.version === release.version
          ? "The web version is up to date."
          : "A new version is ready.",
      );
    } catch {
      setUpdateMessage(
        "Could not check for updates. Try again when connected.",
      );
    } finally {
      setChecking(false);
    }
  }, []);
  useEffect(() => {
    const handle = () => {
      if (document.visibilityState === "visible") checkUpdate();
    };
    document.addEventListener("visibilitychange", handle);
    const t = setInterval(handle, 300000);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", handle);
    };
  }, [checkUpdate]);
  const nav = (n: string) => {
    if (n !== tab) window.scrollTo(0, 0);
    if (n === "Planner") setView("Calendar");
    setDetail(null);
    setTab(n);
    setDay(today);
  };
  // What Back closes, topmost first: dialogs, then an item's page, then any page but Today.
  useBackLayers([
    record && (() => setRecord(null)),
    logAsk && (() => setLogAsk(null)),
    habitScope && (() => setHabitScope(null)),
    taskActions && (() => { setTaskActions(null); setSkipAsk(false); }),
    calendarRow && (() => setCalendarOpen(null)),
    draft && (() => setDraft(null)),
    chooser && (() => setChooser(false)),
    access && (() => setAccess(false)),
    updates && (() => setUpdates(false)),
    soundOpen && (() => setSoundOpen(false)),
    detail && (() => setDetail(null)),
    tab !== "Today" && (() => nav("Today")),
  ].filter((close): close is () => void => Boolean(close)));
  const week = (
    <div className="week" aria-label="Choose a day">
      {Array.from({ length: 7 }, (_, i) => moveDay(monday, i)).map((d) => (
        <button
          key={d}
          aria-label={displayDay(d, {
            weekday: "long",
            month: "long",
            day: "numeric",
          })}
          aria-pressed={day === d}
          className={day === d ? "selected" : ""}
          onClick={() => setDay(d)}
        >
          <small>{displayDay(d, { weekday: "short" })}</small>
          <strong>{+d.slice(-2)}</strong>
          <i className={d === today ? "today-dot" : ""} />
        </button>
      ))}
    </div>
  );
  const stepCalendar = (direction: 1 | -1) => {
    const mode = view === "Calendar" ? calendarMode : "Week";
    if (mode === "Month") {
      const date = dateObj(day);
      date.setUTCMonth(date.getUTCMonth() + direction, 1);
      const next = date.toISOString().slice(0, 10);
      setDay(next.slice(0, 7) === today.slice(0, 7) ? today : next);
    } else {
      setDay(moveDay(day, direction * { Day: 1, Week: 7, Agenda: 14 }[mode]));
    }
  };
  const calendarRange = view !== "Calendar" ? "" : {
    Day: displayDay(day, { weekday: "long", day: "numeric", month: "long", year: "numeric" }),
    Week: displayDay(monday, { day: "numeric", month: "short" }) + " – " +
      displayDay(moveDay(monday, 6), { day: "numeric", month: "short", year: "numeric" }),
    Month: displayDay(day, { month: "long", year: "numeric" }),
    Agenda: displayDay(day, { day: "numeric", month: "short" }) + " – " +
      displayDay(moveDay(day, 13), { day: "numeric", month: "short", year: "numeric" }),
  }[calendarMode];
  const weekControls = (
    <div className="week-controls">
      <button
        className="iconbtn"
        aria-label="Previous"
        onClick={() => stepCalendar(-1)}
      >
        <ChevronLeft size={17} />
      </button>
      <button className="week-today" onClick={() => setDay(today)}>
        Today
      </button>
      <button
        className="iconbtn"
        aria-label="Next"
        onClick={() => stepCalendar(1)}
      >
        <ChevronRight size={17} />
      </button>
    </div>
  );
  // Moves a block. A one-time task can go to another day or time. A habit repeats, so it
  // only changes its time, from the day it is moved on.
  async function moveBlock(row: Row, newDay: string, newTime: string) {
    const plan = journal.current.find((item) => item.id === row.id);
    if (!plan || busy) return;
    if (isTask(plan)) {
      if (plan.start === newDay && plan.time === newTime) return;
      if (newDay < today) {
        setToast("Choose today or a later day.");
        return;
      }
      if (await save([planChange({ ...plan, start: newDay, time: newTime })]))
        setToast("Moved to " + displayDay(newDay, { weekday: "short", day: "numeric", month: "short" }) + " · " + displayTime(newTime));
      return;
    }
    if (newDay !== row.day) {
      setToast("A habit repeats, so it can only change its time. Move it up or down within the day.");
      return;
    }
    if (plan.time === newTime) return;
    setHabitScope({ row, patch: { time: newTime }, text: "Move to " + displayTime(newTime) });
  }
  // A repeating habit changes on this day only, or on this day and every day after it.
  async function applyHabitScope(scope: "day" | "following") {
    const ask = habitScope;
    if (!ask || busy) return;
    const plan = journal.current.find((item) => item.id === ask.row.id);
    if (!plan) return;
    const day = ask.row.day,
      changed = planChange({ ...plan, ...ask.patch }, day),
      changes = scope === "following" ? [changed] : [changed, planChange(plan, moveDay(day, 1))];
    if (await save(changes)) {
      setHabitScope(null);
      setToast(ask.row.title + " · " + ask.text.toLowerCase() + (scope === "day" ? " · this day only" : " · this and following days"));
    }
  }
  // Stretches or shortens a block by dragging its bottom edge. A habit keeps its new
  // length from today on, so earlier days are unchanged.
  async function resizeBlock(row: Row, duration: number) {
    const plan = journal.current.find((item) => item.id === row.id);
    if (!plan || busy || (row.duration ?? DEFAULT_DURATION) === duration) return;
    if (!isTask(plan)) {
      setHabitScope({ row, patch: { duration }, text: "Length " + durationLabel(duration) });
      return;
    }
    if (await save([planChange({ ...plan, duration })]))
      setToast(row.title + " · " + durationLabel(duration));
  }
  function canResize(row: Row) {
    return canDrag(row);
  }
  function canDrag(row: Row) {
    const plan = journal.current.find((item) => item.id === row.id);
    if (!plan || plan.reviewPreviousDay || plan.inDay || plan.rolling || !row.time || row.status !== "Pending") return false;
    return isTask(row) ? canPostpone(row) : row.day >= today;
  }
  // Calendar shortcuts: d w m a switch views, t is today, j and k (or the arrows) move, c adds a task.
  const calendarKeys = useRef<(event: KeyboardEvent) => void>(() => {});
  useEffect(() => {
    calendarKeys.current = (event) => {
      if (tab !== "Planner" || view !== "Calendar" || event.metaKey || event.ctrlKey || event.altKey) return;
      if ((event.target as HTMLElement | null)?.closest("input, textarea, select, [contenteditable]") ||
          document.querySelector("dialog[open]")) return;
      const key = event.key.toLowerCase();
      const modes: Record<string, CalendarMode> = { d: "Day", w: "Week", m: "Month", a: "Agenda" };
      if (modes[key]) setCalendarMode(modes[key]);
      else if (key === "t") setDay(today);
      else if (key === "j" || key === "n" || key === "arrowright") stepCalendar(1);
      else if (key === "k" || key === "p" || key === "arrowleft") stepCalendar(-1);
      else if (key === "c") newDraft({ repeat: "Once", start: day < today ? today : day });
      else return;
      event.preventDefault();
    };
  });
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => calendarKeys.current(event);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const iconTitle = (Icon: typeof Leaf, label: string) => (
    <span className="eyebrow">
      <Icon size={15} />
      {label}
    </span>
  );
  return (
    <>
      <div className="grove-shell">
      <TopBar
        tab={tab}
        followUps={followUpSummary.due}
        sync={{
          state,
          waiting: snapshot.pending.filter((item) => !item.error).length,
          failed: snapshot.pending.filter((item) => item.error).length,
        }}
        updateAvailable={Boolean(available)}
        onTab={nav}
        onAdd={() => setChooser(true)}
        onJournal={() => setAccess(true)}
        onUpdates={() => {
          setUpdates(true);
          checkUpdate();
        }}
      />
      <main className="grove-main" data-section={tab}>
        {snapshot.pending.length > 0 && (
          <section className="sync-queue" aria-label="Check-in sync">
            {snapshot.pending.some((item) => !item.error) && (
              <p role="status">{snapshot.pending.filter((item) => !item.error).length} check-in changes waiting to sync</p>
            )}
            {snapshot.pending.filter((item) => item.error).map((item) => (
              <div key={item.change.uid}>
                <p>
                  {journal.current.find((habit) => habit.id === item.change.habit)?.title ?? "Check-in"}
                  {" · "}{item.change.day} · {item.error}
                </p>
                <button className="secondary" onClick={() => void resolvePending(item.change.uid, true)}>Retry sync</button>{" "}
                <button className="linkbtn" onClick={() => void resolvePending(item.change.uid, false)}>Discard change</button>
              </div>
            ))}
          </section>
        )}
        {!detail && tab === "Goal Map" && <div className="page-head grove-heading">
          <h1>{goalMapYear} Goal Map</h1>
        </div>}
        {error && (
          <div className="error" role="alert">
            {error}{" "}
            <button onClick={() => refresh().catch(() => {})}>
              Retry sync
            </button>
          </div>
        )}
        {!detail && tab === "Planner" && (
          <>
            <div className="columns">
              <section
                id="habit-schedule"
                className="card schedule"
                aria-label="Planner schedule"
              >
                <div className="row schedule-head">
                  <div>
                    {iconTitle(CalendarDays, "Schedule")}
                    <h2>
                      <span className="desktop-label">
                        {displayDay(day, { weekday: "long", day: "numeric", month: "long" })}
                      </span>
                      <span className="phone-label">
                        {displayDay(day, { weekday: "short", day: "numeric", month: "short" })}
                      </span>
                    </h2>
                  </div>
                  {weekControls}
                </div>
                {calendarMode === "Day" && week}
                <div className="row listhead">
                  <h3>
                    {calendarMode !== "Day"
                      ? calendarRange
                      : day === today
                        ? "Today’s schedule"
                        : displayDay(day, {
                            weekday: "long",
                            month: "short",
                            day: "numeric",
                          })}
                  </h3>
                </div>
                    <div className="cal-modes" role="group" aria-label="Calendar range">
                      {calendarModes.map((mode) => (
                        <button key={mode} aria-pressed={calendarMode === mode} onClick={() => setCalendarMode(mode)}>
                          {mode}
                        </button>
                      ))}
                    </div>
                    {(() => {
                      const open = (row: Row) => setCalendarOpen(`${row.id}|${row.day}|${row.slot}`);
                      const pick = (picked: string) => {
                        setDay(picked);
                        setCalendarMode("Day");
                      };
                      if (calendarMode === "Month")
                        return <MonthView anchor={day} rowsFor={calendarRows} today={today} now={now} onPickDay={pick} onOpen={open} />;
                      if (calendarMode === "Agenda")
                        return <AgendaView start={day} count={14} rowsFor={calendarRows} today={today} now={now} onPickDay={pick} onOpen={open} />;
                      return (
                        <CalendarView
                          days={calendarMode === "Week" ? Array.from({ length: 7 }, (_, i) => moveDay(monday, i)) : [day]}
                          rowsFor={calendarRows}
                          today={today}
                          now={now}
                          onOpen={open}
                          onPickDay={pick}
                          onCreate={(slotDay, time) => newDraft({ repeat: "Once", start: slotDay, time })}
                          canMove={canDrag}
                          canResize={canResize}
                          onResize={(row, duration) => void resizeBlock(row, duration)}
                          onMove={(row, slotDay, time) => void moveBlock(row, slotDay, time)}
                        />
                      );
                    })()}
                    {calendarMode === "Day" && <DayList rows={calendarRows(day)} onOpen={(row) => setCalendarOpen(`${row.id}|${row.day}|${row.slot}`)} />}
                    {state === "Cloud synced" && !journal.current.some((h) => !h.archived) && (
                      <p className="empty">Nothing planned yet. Use <b>Add habit or task</b> to fill your calendar.</p>
                    )}
              </section>
            </div>
          </>
        )}
        {detail && detailPlan && (
          <ItemDetail
            key={detail.id}
            plan={detailPlan}
            today={today}
            now={now}
            history={detailHistory}
            progress={detailPlan.goal && !isTask(detailPlan) ? goalProgress(detailHistory.find((row) => row.day === today) ?? { ...detailPlan, status: "Pending", day: today, slot: "", next: false, outsideDay: false }) : undefined}
            dayValue={dayValue(detailPlan, detailHistory)}
            health={(date) => healthSaved.get(date)}
            busy={busy}
            startLog={detail.log}
            actions={{
              onBack: () => setDetail(null),
              onEdit: (plan) => edit(plan),
              onMark: (row, status) => void mark(row, status),
              onAdjust: (row, delta) => void adjustCounter(row, delta),
              onLogSession: logSession,
              onExport: exportItem,
              onFollowUpLog: logFollowUp,
              onReschedule: reschedule,
              onFinish: (plan, row) => void finishFollowUp({ plan, row }),
            }}
          />
        )}
        {!detail && tab === "Today" && (
          <TodayView
            today={today}
            now={now}
            rows={journal.checkIns(today)}
            busy={busy}
            followUps={followUpSummary}
            goalProgress={goalProgress}
            onMark={(row, status) => void mark(row, status)}
            onAdjust={(row, delta) => void adjustCounter(row, delta)}
            onOpen={(row) => { setDetail({ id: row.id }); window.scrollTo(0, 0); }}
            onLog={(row) => { setDetail({ id: row.id, log: true }); window.scrollTo(0, 0); }}
            onFollowUps={() => nav("Follow-ups")}
            onAdd={() => setChooser(true)}
            onSound={() => setSoundOpen(true)}
          />
        )}
        {!detail && tab === "Follow-ups" && (
          <FollowUps
            today={today}
            open={followUpItems}
            done={closedTasks}
            busy={busy}
            onFollowedUp={(item) => void followedUp(item)}
            onDone={(item) => void finishFollowUp(item)}
            onOpen={(plan, log) => { setDetail({ id: plan.id, log }); window.scrollTo(0, 0); }}
            onAdd={() => newDraft({ repeat: "Once", start: moveDay(today, 3), time: "" })}
          />
        )}
        {!detail && tab === "Goal Map" && (
          <GoalMap goals={goalMap} counts={goalCounts} plans={journal.current} today={today} busy={busy}
            onSave={(change, planId) => save([goalMapChange(change, planId)])}
            onCreate={(area, task) => newDraft({
              repeat: task ? "Once" : "Daily",
              start: today >= goalMapStart ? today : goalMapStart,
            }, area)} />
        )}
        {!detail && tab === "Analytics" && (
          <>
            <div
              className="productivity-areas"
              role="group"
              aria-label="Focus area"
            >
              {(["All", ...productivityAreas] as const).map((name) => {
                const tasks =
                  name === "All"
                    ? periodRows
                    : periodRows.filter(
                        (row) => productivityArea(row.category) === name,
                      );
                const completed = tasks.filter(
                  (row) => row.status === "Done",
                ).length;
                const percent = tasks.length ? Math.round((completed * 100) / tasks.length) : 0;
                return (
                  <button
                    key={name}
                    data-area={name}
                    aria-pressed={area === name}
                    onClick={() => {
                      setArea(name);
                      setActivityHabit("");
                      setGoalFocus("");
                      setLimit(50);
                    }}
                  >
                    <span
                      className="area-ring"
                      style={{ ["--pct" as string]: percent }}
                      aria-hidden="true"
                    >
                      {tasks.length ? percent + "%" : "—"}
                    </span>
                    <span>{name === "All" ? "All activity" : name}</span>
                    <strong>
                      {completed} / {tasks.length}
                    </strong>
                    <small>check-ins completed</small>
                  </button>
                );
              })}
            </div>
            {streakInfo && (streakInfo.streaks.length > 0 || streakInfo.thisWeek.total > 0) && (
              <section className="card streaks" aria-label="Streaks and this week">
                {(() => {
                  const { thisWeek, lastWeek, streaks } = streakInfo;
                  const pct = (w: { done: number; total: number }) => (w.total ? Math.round((w.done * 100) / w.total) : 0);
                  const diff = pct(thisWeek) - pct(lastWeek);
                  return (
                    <>
                      <div className="row streaks-head">
                        <h2><Flame size={16} aria-hidden="true" /> This week</h2>
                        <span className="streaks-week">
                          <strong>{pct(thisWeek)}%</strong> done · {thisWeek.done}/{thisWeek.total} check-ins
                          {lastWeek.total > 0 && (
                            <small>
                              {" "}· last week {pct(lastWeek)}%
                              {diff !== 0 && (diff > 0 ? " · up " + diff : " · down " + -diff) + (diff !== 0 ? " points" : "")}
                            </small>
                          )}
                        </span>
                      </div>
                      {streaks.length > 0 ? (
                        <ul className="streak-list">
                          {streaks.slice(0, 8).map((streak) => (
                            <li key={streak.id} data-category={streak.category} data-zero={streak.current === 0 || undefined}>
                              <b>{streak.current}</b>
                              <span>{streak.current === 1 ? "day" : "days"}</span>
                              <em>{streak.title}</em>
                              <small>best {streak.best}</small>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="empty">Finish a habit on two days in a row to start a streak.</p>
                      )}
                    </>
                  );
                })()}
              </section>
            )}
            <section className="card goal-progress" aria-label="Goal progress">
              <div className="row goal-progress-head">
                <h2><Target size={16} aria-hidden="true" /> {goalMapYear} goals</h2>
                {goalFocus && (
                  <button type="button" className="linkbtn" onClick={() => setGoalFocus("")}>
                    Show all activity
                  </button>
                )}
              </div>
              {goalCards.length ? (
                <div className="goal-progress-grid">
                  {goalCards.map((goal) => {
                    const percent = goal.total ? Math.round((goal.done * 100) / goal.total) : 0;
                    return (
                      <div key={goal.name} className="goal-progress-card" data-active={goalFocus === goal.name}>
                        <button
                          type="button"
                          className="goal-progress-main"
                          aria-pressed={goalFocus === goal.name}
                          onClick={() => {
                            setGoalFocus(goalFocus === goal.name ? "" : goal.name);
                            setActivityHabit("");
                            setArea("All");
                            setLimit(50);
                          }}
                        >
                          <strong>{goal.name}</strong>
                          <span className="goal-vision">{goal.vision}</span>
                          <span className="goal-bar" aria-hidden="true"><i style={{ width: percent + "%" }} /></span>
                          <small>
                            {goal.total
                              ? `${goal.done}/${goal.total} check-ins · ${percent}%`
                              : goal.actions.length ? "No check-ins in this period" : "No activity linked yet"}
                          </small>
                        </button>
                        {goal.actions.length > 0 && (
                          <div className="goal-chips">
                            {goal.actions.map((habit) => (
                              <button
                                type="button"
                                key={habit.id}
                                className="goal-chip"
                                onClick={() => {
                                  setActivityHabit(habit.id);
                                  setGoalFocus("");
                                  setArea("All");
                                  setLimit(50);
                                }}
                              >
                                {habit.title}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="empty">
                  Set a goal and link habits to it in Goal Map to see your progress here.{" "}
                  <button type="button" className="linkbtn" onClick={() => nav("Goal Map")}>Open Goal Map</button>
                </p>
              )}
            </section>
            <div className="analyticshead activity-filter">
              <label>
                Habit or task
                <select
                  value={activityHabit}
                  onChange={(event) => {
                    setActivityHabit(event.target.value);
                    setArea("All");
                    setGoalFocus("");
                    setLimit(50);
                  }}
                >
                  <option value="">All activities</option>
                  {[...journal.current]
                    .sort((a, b) => a.title.localeCompare(b.title))
                    .map((habit) => (
                      <option key={habit.id} value={habit.id}>
                        {habit.title}{habit.archived ? " (archived)" : ""}
                      </option>
                    ))}
                </select>
              </label>
              {selectedHabit?.goal && !selectedHabit.archived && (
                <button className="linkbtn" onClick={() => edit(selectedHabit)}>
                  Edit goal
                </button>
              )}
              <button
                type="button"
                className="secondary export-btn"
                onClick={exportExcel}
                disabled={exporting || busy}
              >
                <Download size={16} aria-hidden="true" /> Export Excel
              </button>
            </div>
            <ProgressDashboard
              period={dashboardPeriod}
              onPeriod={changeDashboardPeriod}
              onCustom={(range) => { setDashboardCustom(range); setLimit(50); }}
              start={bounds.start}
              end={bounds.end}
              day={dashboardDay}
              onDay={changeDashboardDay}
              rows={dashboardRows}
              now={now}
              firstDay={journal.first}
              comparison={comparison}
              compareByHabit={!activityHabit && dashboardPeriod === "1 month"}
              android={android}
              walkingSelected={!!selectedHabit && isWalkingHabit(selectedHabit.title)}
              goal={selectedHabit?.goal}
              showSteps={!!stepHabit && (selectedHabit
                ? isWalkingHabit(selectedHabit.title)
                : area === "All" || area === "Wellbeing")}
              stepHabit={stepHabit}
              healthSaved={healthSaved}
              onHealthReport={saveHealthReport}
              onSetStepGoal={stepHabit && (() =>
                edit({ ...stepHabit, goal: { target: DAILY_STEP_TARGET, unit: "steps", period: "Day" } }))}
            />
            <section className="card activity">
              <div className="row activity-head">
                {iconTitle(NotebookPen, "Activity log")}
                {logOpen && (
                  <label>
                    Period{" "}
                    <select
                      value={period}
                      onChange={(e) => {
                        setPeriod(e.target.value);
                        setLimit(50);
                      }}
                    >
                      <option value="dashboard">Dashboard dates</option>
                      <option value="7">Last 7 days</option>
                      <option value="30">Last 30 days</option>
                      <option value="365">Last year</option>
                      <option value="all">All time</option>
                    </select>
                  </label>
                )}
                <button
                  type="button"
                  className="secondary log-toggle"
                  aria-expanded={logOpen}
                  onClick={() => setLogOpen(!logOpen)}
                >
                  {logOpen ? <ChevronUp size={16} aria-hidden="true" /> : <ChevronDown size={16} aria-hidden="true" />}
                  {logOpen ? "Minimize" : `Show (${history.length})`}
                </button>
              </div>
              {logOpen && (<>
              <div className="scrolltable">
                <table role="table">
                  <thead role="rowgroup">
                    <tr role="row">
                      {["Date", "Habit or task", "Category", "Reminder", "Status"].map(
                        (h) => (
                          <th role="columnheader" key={h}>
                            {h}
                          </th>
                        ),
                      )}
                    </tr>
                  </thead>
                  <tbody role="rowgroup">
                    {history.slice(0, limit).map((r) => (
                      <tr role="row" key={r.id + r.day + r.slot}>
                        <td role="cell" className="log-date">
                          {r.day}
                        </td>
                        <td role="cell" className="log-title">
                          {r.title}
                          {r.measurement && (
                            <small>{r.measurement.value.toLocaleString()} {r.measurement.unit} logged</small>
                          )}
                          {r.status === "Done" && isWalkingHabit(r.title) &&
                            (!r.measurement || isMinuteUnit(r.measurement.unit) || isStepUnit(r.measurement.unit)) &&
                            (!r.goal || isMinuteUnit(r.goal.unit) || isStepUnit(r.goal.unit)) && (
                            <button
                              type="button"
                              className="linkbtn"
                              disabled={busy}
                              onClick={() => {
                                setRecordError("");
                                setRecord({
                                  r,
                                  time: r.actualTime || "",
                                  note: r.note || "",
                                  amount: r.measurement ? String(r.measurement.value) : "",
                                  unit: r.goal?.unit || "minutes",
                                  requireAmount: true,
                                });
                              }}
                            >
                              {(r.measurement ? "Edit " : "Log ") +
                                (r.goal && isStepUnit(r.goal.unit) ? "steps" : "minutes")}
                            </button>
                          )}
                        </td>
                        <td role="cell" className="log-category">
                          {r.category}
                        </td>
                        <td role="cell" className="log-time">
                          {r.outsideDay ? "Outside today" : displayTime(r.time)}
                          {r.reviewPreviousDay && (
                            <small>
                              {" "}
                              ·{" "}
                              {displayDay(reminderDay(r), {
                                month: "short",
                                day: "numeric",
                              })}
                            </small>
                          )}
                          {r.actualTime && r.rolling && (
                            <small> · Actual {displayTime(r.actualTime)}</small>
                          )}
                        </td>
                        <td role="cell" className="log-status">
                          <span className={"pill " + r.status.toLowerCase()}>
                            {r.status === "Pending" && reminderDay(r) < today
                              ? "Unrecorded"
                              : checkInLabel(r, r.status)}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!history.length && (
                <div className="empty">
                  {activityHabit
                    ? "No check-ins for this habit in the selected period."
                    : "No habit activity in the selected period."}
                </div>
              )}
              {limit < history.length && (
                <button
                  className="secondary"
                  onClick={() => setLimit(limit + 100)}
                >
                  Show more
                </button>
              )}
              </>)}
            </section>
          </>
        )}
        {legacyAvailable && (
          <p className="priorjournal">
            Habits from your previous journal are available.{" "}
            <button className="linkbtn" onClick={() => setAccess(true)}>
              Import habits
            </button>
          </p>
        )}
        <footer>
          <span>
            <CloudCheck size={15} />
            {state}
          </span>
          <span>India Standard Time · GMT+5:30</span>
        </footer>
      </main>
      </div>
      {calendarRow && (
        <Modal
          title={calendarRow.title}
          close={() => setCalendarOpen(null)}
        >
          <p className="cal-detail">
            {displayDay(reminderDay(calendarRow), { weekday: "long", day: "numeric", month: "long" })}
            {" · "}
            {calendarRow.time && !calendarRow.outsideDay ? displayTime(calendarRow.time) : "Any time"}
            {" · "}
            {isTask(calendarRow) ? "Task" : calendarRow.repeat}
          </p>
          {renderScheduledRow(calendarRow)}
          {canDrag(calendarRow) && (
            <form
              className="fields cal-move"
              onSubmit={(event) => {
                event.preventDefault();
                const data = new FormData(event.currentTarget);
                const row = calendarRow;
                setCalendarOpen(null);
                void moveBlock(row, isTask(row) ? String(data.get("date")) : row.day, String(data.get("time")));
              }}
            >
              {isTask(calendarRow) && (
                <label>
                  Date
                  <input type="date" name="date" required min={today} defaultValue={calendarRow.day} />
                </label>
              )}
              <label>
                {isTask(calendarRow) ? "Time" : "Time"}
                <input type="time" name="time" required defaultValue={calendarRow.time} />
              </label>
              <button className="secondary" disabled={busy}>Move</button>
            </form>
          )}
          <div className="row cal-detail-actions">
            {calendarRow.checkInStyle !== "watched-missed" && calendarRow.status !== "Skipped" && (
              <button
                className="secondary"
                disabled={busy || reminderDay(calendarRow) > today}
                onClick={() => {
                  const row = calendarRow;
                  setCalendarOpen(null);
                  void mark(row, "Skipped");
                }}
              >
                Skip
              </button>
            )}
            {canPostpone(calendarRow) && (
              <button
                className="secondary"
                disabled={busy}
                onClick={() => {
                  const row = calendarRow;
                  setCalendarOpen(null);
                  openPlanActions(row);
                }}
              >
                Reschedule
              </button>
            )}
            <button className="secondary" onClick={() => setCalendarOpen(null)}>
              Close
            </button>
          </div>
        </Modal>
      )}
      {access && (
        <Modal title="Journal access" close={() => setAccess(false)}>
          <JournalAccess
            hasHabits={events.length > 0}
            legacyAvailable={legacyAvailable}
            onImport={importPrevious}
          />
          <JournalBackup snapshot={snapshot} />
        </Modal>
      )}
      {updates && (
        <Modal title="App updates" close={() => setUpdates(false)}>
          <p className="update-info">Web version {release.version}</p>
          <p>{checking ? "Checking for updates…" : updateMessage}</p>
          {available && (
            <button className="primary" onClick={() => location.reload()}>
              Update now
            </button>
          )}
          <AndroidUpdate android={android} version={release.androidVersion} />
          {!installed && !android && (
            <div className="installinfo">
              <h3>Install on your phone</h3>
              {installEvent ? (
                <button
                  className="secondary"
                  onClick={async () => {
                    await installEvent.prompt();
                    setInstallEvent(null);
                  }}
                >
                  Install Steps
                </button>
              ) : (
                <p>
                  In Chrome, open the browser menu and choose Install app or Add
                  to Home screen.
                </p>
              )}
            </div>
          )}
        </Modal>
      )}
      {record && (
        <Modal title={record.unit ? "Record check-in" : "Record actual time"} close={() => setRecord(null)}>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (record.r.day === indiaDay() && record.time > indiaTime()) {
                setRecordError("Choose a time that has already passed.");
                return;
              }
              const entered = record.unit && record.amount?.trim();
              const amount = Number(entered);
              if ((record.requireAmount || entered) && !validQuantity(amount)) {
                setRecordError("Enter the amount you completed.");
                return;
              }
              const ok = await mark(record.r, "Done", record.note, record.time,
                entered && record.unit ? { value: amount, unit: record.unit } : null);
              if (ok) {
                setRecord(null);
              } else
                setRecordError(
                  "Could not save this check-in. Check the time and order, then retry.",
                );
            }}
          >
            <p className="hint">
              {record.r.title} · {record.r.day}
            </p>
            <div className="fields">
              <label>
                Actual time · IST
                <input
                  type="time"
                  value={record.time}
                  required={record.r.rolling}
                  max={record.r.day === indiaDay() ? indiaTime() : undefined}
                  onChange={(e) =>
                    setRecord({ ...record, time: e.target.value })
                  }
                />
              </label>
              {record.unit && (
                <label>
                  Amount completed ({record.unit}){!record.requireAmount && " · optional"}
                  <input type="number" min="0.000001" max="1000000" step="any"
                    required={record.requireAmount}
                    value={record.amount ?? ""}
                    onChange={(event) => setRecord({ ...record, amount: event.target.value })}
                  />
                  {!record.requireAmount && android && isWalkingHabit(record.r.title) && isMinuteUnit(record.unit) && (
                    <small>Walking minutes from Health Connect count in Analytics when synced.</small>
                  )}
                </label>
              )}
            </div>
            {recordError && <p role="alert">{recordError}</p>}
            <button className="primary" disabled={busy}>
              Save check-in
            </button>
          </form>
        </Modal>
      )}
      {habitScope && (
        <Modal title={habitScope.row.title} close={() => setHabitScope(null)}>
          <p>
            {habitScope.text} for {displayDay(habitScope.row.day, { weekday: "short", day: "numeric", month: "short" })} only,
            or for this day and every day after it? Earlier days stay as they were.
          </p>
          <div className="row">
            <button type="button" className="primary" disabled={busy} onClick={() => void applyHabitScope("day")}>
              Only this day
            </button>
            <button type="button" className="secondary" disabled={busy} onClick={() => void applyHabitScope("following")}>
              This and following days
            </button>
            <button type="button" className="secondary" onClick={() => setHabitScope(null)}>Cancel</button>
          </div>
        </Modal>
      )}
      {logAsk && (
        <Modal title={logAsk.title} close={() => setLogAsk(null)}>
          <form
            className="fields"
            onSubmit={(event) => {
              event.preventDefault();
              void finishLog(true);
            }}
          >
            <label>
              What did I do or learn?
              <textarea
                rows={3}
                maxLength={1000}
                autoFocus
                value={logLearned}
                onChange={(e) => setLogLearned(e.target.value)}
              />
            </label>
            <fieldset className="log-rating">
              <legend>How did it go?</legend>
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  type="button"
                  key={n}
                  className={logRating === n ? "primary" : "secondary"}
                  aria-pressed={logRating === n}
                  aria-label={n + " of 5"}
                  onClick={() => setLogRating(logRating === n ? 0 : n)}
                >
                  {n}
                </button>
              ))}
              <small>1 hard · 5 great</small>
            </fieldset>
            <label>
              My next small step
              <input
                maxLength={NEXT_STEP_LIMIT}
                placeholder="e.g. Practise spotting five candlestick patterns"
                value={logNext}
                onChange={(e) => setLogNext(e.target.value)}
              />
            </label>
            {logNext.trim() && (
              <div className="row log-next-task">
                <label className="confirmkey">
                  <input type="checkbox" checked={logAddTask} onChange={(e) => setLogAddTask(e.target.checked)} />{" "}
                  Add it as a task on
                </label>
                <input type="date" min={today} value={logDate} disabled={!logAddTask}
                  onChange={(e) => setLogDate(e.target.value)} />
              </div>
            )}
            <div className="row">
              <button type="submit" className="primary" disabled={busy}>Save and mark done</button>
              <button type="button" className="secondary" disabled={busy} onClick={() => void finishLog(false)}>
                Skip the log
              </button>
            </div>
          </form>
        </Modal>
      )}
      {taskActions && (
        <Modal title={laterTask?.title || "Task options"} close={() => { setTaskActions(null); setSkipAsk(false); }}>
          {laterTask ? (
            <div className="task-actions">
              {skipAsk ? (
                <p>Skipping drops this one-time task. Do you want to move it to another day instead?</p>
              ) : (
                <button type="button" className="secondary" disabled={busy} onClick={() => {
                  setTaskActions(null);
                  edit(journal.current.find((item) => item.id === laterTask.id) || laterTask);
                }}>
                  <SquarePen size={15} aria-hidden="true" /> Edit task
                </button>
              )}
              <section aria-label="Later">
                <h3>{skipAsk ? "Reschedule" : "Later"}</h3>
                <div className="later-actions">
                  <button type="button" className="secondary" disabled={busy} onClick={() => void postpone(laterMin)}>
                    {laterMin === tomorrow ? "Tomorrow" : displayDay(laterMin, { weekday: "short", day: "numeric", month: "short" })}
                  </button>
                  <button type="button" className="secondary" disabled={busy} onClick={() => setLaterDate(laterMin)}>
                    Pick a date
                  </button>
                </div>
                {laterDate !== null && (
                  <form className="fields" onSubmit={(event) => { event.preventDefault(); void postpone(laterDate); }}>
                    <label>New date
                      <input type="date" required min={laterMin} value={laterDate}
                        onChange={(event) => setLaterDate(event.target.value)} />
                    </label>
                    <button type="submit" className="primary" disabled={busy || laterDate < laterMin}>Move task</button>
                  </form>
                )}
                {laterFailed && <p role="alert">{error || "Could not move this task. Try again."}</p>}
              </section>
              {skipAsk && (
                <button type="button" className="secondary" disabled={busy} onClick={() => {
                  skipConfirmed.current = true;
                  setSkipAsk(false);
                  setTaskActions(null);
                  void mark(laterTask, "Skipped");
                }}>
                  <SkipForward size={15} aria-hidden="true" /> Skip anyway
                </button>
              )}
            </div>
          ) : <p>This task has changed.</p>}
        </Modal>
      )}
      {draft && (
        <Modal
          title={draftGoal ? `Add action for ${draftGoal}` : (editing ? "Edit " : "New ") + kindOf(draft)}
          close={() => setDraft(null)}
        >
          <form className="plan-form" onSubmit={submitDraft}>
            {draftGoal && error && <p role="alert">{error}</p>}
            <Fields
              h={draft}
              change={setDraft}
              editing={editing}
              typeChosen={!draftGoal}
              allowInbox={draftAllowsInbox}
            />
            <div className="modalactions">
              {editing && draft.time && !draft.rolling && (
                <button
                  type="button"
                  className="secondary"
                  onClick={() => {
                    calendar(draft);
                    setToast(
                      "Open the .ics file in your calendar to enable reminders.",
                    );
                  }}
                >
                  <CalendarPlus size={16} /> Add to calendar
                </button>
              )}
              <button
                className="primary"
                disabled={busy || !validHabitDetails(draft) || (!draftAllowsInbox && isInboxTask(draft))}
              >
                {busy ? "Saving…" : "Save " + kindOf(draft)}
              </button>
            </div>
            {editing && (
              <button
                type="button"
                className="linkbtn archive"
                disabled={busy}
                onClick={async () => {
                  if (await save([planChange({ ...draft, archived: true })])) {
                    setDraft(null);
                    setToast((isTask(draft) ? "Task" : "Habit") + " archived. Earlier days remain in history.");
                  }
                }}
              >
                {isTask(draft) ? "Archive task" : "Archive habit"}
              </button>
            )}
          </form>
        </Modal>
      )}
      {alert && (
        <aside className="reminder-popup" aria-label="Habit reminder">
          <Bell size={19} aria-hidden="true" />
          <div role="status">
            <strong>
              {openAlerts.length === 1
                ? "Check-in due"
                : `${openAlerts.length} check-ins due`}
            </strong>
            <span>
              {alert.title} · {displayTime(alert.time)}
            </span>
          </div>
          <button
            className="secondary"
            onClick={() => {
              nav("Planner");
              setDismissed((old) => [...old, ...openAlerts.map(dueKey)]);
              requestAnimationFrame(() =>
                document.getElementById("check-ins")?.scrollIntoView(),
              );
            }}
          >
            View
          </button>
          <button
            className="secondary"
            onClick={() => {
              // Hide these reminders now and bring them back, with sound, in 10 minutes.
              const keys = openAlerts.map(dueKey);
              setDismissed((old) => [...old, ...keys]);
              window.setTimeout(() => {
                for (const key of keys) notified.current.delete(key);
                setDismissed((old) => old.filter((key) => !keys.includes(key)));
                if (!android && document.visibilityState === "visible" && soundEnabled()) ring();
              }, 10 * 60_000);
              setToast("Snoozed for 10 minutes");
            }}
          >
            Snooze 10 min
          </button>
          <button
            className="iconbtn"
            aria-label="Dismiss reminder"
            onClick={() =>
              setDismissed((old) => [...old, ...openAlerts.map(dueKey)])
            }
          >
            <X size={18} />
          </button>
        </aside>
      )}
      {chooser && (
        <Modal title="Add" close={() => setChooser(false)}>
          <div className="add-choices">
            {addChoices.map((choice) => (
              <button key={choice.label} type="button" className="add-choice" onClick={() => {
                setChooser(false);
                newDraft(choice.preset);
              }}>
                <choice.icon size={22} aria-hidden="true" />
                <b>{choice.label}</b>
                <small>{choice.hint}</small>
              </button>
            ))}
          </div>
        </Modal>
      )}
      {soundOpen && (
        <Modal title="Reminder sound" close={() => setSoundOpen(false)}>
          <SoundSettings />
        </Modal>
      )}
      <BottomBar tab={tab} followUps={followUpSummary.due} onTab={nav} onAdd={() => setChooser(true)} />
      {toast && (
        <div className="toast" role="status">
          {toast}
          {undo?.message === toast && (
            <button
              type="button"
              className="toast-undo"
              disabled={busy}
              onClick={async () => {
                const action = undo;
                setUndo(null);
                setToast("");
                if (await action.run()) setToast("Undone");
              }}
            >
              Undo
            </button>
          )}
          <button onClick={() => setToast("")} aria-label="Dismiss">
            <X size={15} />
          </button>
        </div>
      )}
    </>
  );
}
