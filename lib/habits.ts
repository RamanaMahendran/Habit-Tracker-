import { slotTimes, parseInterval, minutes, type InDay } from "./interval";
import { suggestCategory } from "./categories";
import type { GoalMapChange } from "./goal-map";
import type { HealthDay } from "./health-log";
export { categories } from "./categories";
export const frequencies = ["Daily", "Weekdays", "Weekly", "Custom days", "Every N days", "Once"] as const;
export const weekdayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const goalPeriods = ["Day", "Week", "Month"] as const;
export const planNoteLimit = 1000;
export type HabitGoal = { target: number; unit: string; period: (typeof goalPeriods)[number] };
export type Measurement = { value: number; unit: string };
export function validQuantity(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0 && value <= 1_000_000;
}
export function validUnit(unit: unknown): unit is string {
  return typeof unit === "string" && /^[\p{L}\p{N}][\p{L}\p{N} ./%-]{0,19}$/u.test(unit);
}
export type Habit = {
  id: string;
  title: string;
  planNote?: string;
  category: string;
  subcategory?: string;
  autoCategory?: boolean;
  start: string;
  time: string;
  repeat: string;
  weekdays?: number[];
  dayInterval?: number;
  goal?: HabitGoal;
  archived?: boolean;
  inDay?: InDay;
  rolling?: boolean;
  reviewPreviousDay?: boolean;
  checkInStyle?: "watched-missed";
  /** Length of the block on the calendar, in minutes. Not set means the default. */
  duration?: number;
  /** Ask what was learned and the next step when this is marked done. Learning items ask by default. */
  journal?: boolean;
  /** false means remind only: it stays out of Analytics, streaks and goals. Not set means tracked. */
  track?: boolean;
  /** A one-time task being worked on now, shown in the Doing column of the Board. */
  doing?: boolean;
  /** Small steps of a one-time task. The Board card shows how many are done. */
  steps?: TaskStep[];
  /** Learning: minutes of practice a day, next to the goal's minutes of learning. */
  practise?: number;
  /** Learning: what a practice note should cover, such as "entry, exit, why, lesson". */
  prompt?: string;
  /** Follow-ups: how often it comes round again, counted from the last time, and its history. */
  followUp?: FollowUp;
};
export type FollowUp = {
  every?: { n: number; unit: "day" | "week" | "month" };
  log?: { day: string; note?: string }[];
};
export const FOLLOW_UP_LOG_LIMIT = 40;
export const FOLLOW_UP_NOTE_LIMIT = 200;
export const PROMPT_LIMIT = 120;
export const validFollowUp = (value: unknown): value is FollowUp => {
  if (!value || typeof value !== "object") return false;
  const f = value as FollowUp;
  if (f.every !== undefined && (!f.every || !Number.isInteger(f.every.n) || f.every.n < 1 || f.every.n > 36 ||
      !["day", "week", "month"].includes(f.every.unit))) return false;
  if (f.log !== undefined && (!Array.isArray(f.log) || f.log.length > FOLLOW_UP_LOG_LIMIT ||
      f.log.some((entry) => !entry || typeof entry.day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(entry.day) ||
        (entry.note !== undefined && (typeof entry.note !== "string" || entry.note.length > FOLLOW_UP_NOTE_LIMIT))))) return false;
  return true;
};
// The next time after a day, for a follow-up that repeats.
export function nextFollowUp(day: string, every: NonNullable<FollowUp["every"]>) {
  if (every.unit !== "month") return moveDay(day, every.n * (every.unit === "week" ? 7 : 1));
  const date = dateObj(day), target = date.getUTCMonth() + every.n;
  date.setUTCDate(1);
  date.setUTCMonth(target);
  const last = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  date.setUTCDate(Math.min(dateObj(day).getUTCDate(), last));
  return date.toISOString().slice(0, 10);
}
export const daysBetween = (from: string, to: string) =>
  Math.round((dateObj(to).getTime() - dateObj(from).getTime()) / 86_400_000);
export type TaskStep = { text: string; done: boolean };
export const STEP_LIMIT = 10;
export const STEP_TEXT_LIMIT = 80;
export const validSteps = (value: unknown): value is TaskStep[] =>
  Array.isArray(value) && value.length <= STEP_LIMIT && value.every((step) =>
    step && typeof step === "object" && typeof step.text === "string" && step.text.trim().length > 0 &&
    step.text.length <= STEP_TEXT_LIMIT && typeof step.done === "boolean");
// One step per line. A step keeps its done mark when its text stays the same.
export function stepsFromText(text: string, previous: TaskStep[] = []): TaskStep[] {
  return text.split("\n").map((line) => line.trim().slice(0, STEP_TEXT_LIMIT)).filter(Boolean).slice(0, STEP_LIMIT)
    .map((line) => ({ text: line, done: previous.some((step) => step.done && step.text === line) }));
}
export const isTracked = (item: Pick<Habit, "track">) => item.track !== false;
export const NEXT_STEP_LIMIT = 300;
export const wantsLog = (item: Pick<Habit, "journal" | "category">) =>
  item.journal ?? item.category === "Learning";
export const DEFAULT_DURATION = 30;
export const durationChoices = [15, 30, 45, 60, 90, 120, 180, 240, 360, 480];
export const validDuration = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 15 && value <= 720 && value % 15 === 0;
export function durationLabel(minutes: number) {
  const hours = Math.floor(minutes / 60), rest = minutes % 60;
  return (hours ? hours + " h" : "") + (hours && rest ? " " : "") + (rest ? rest + " min" : "");
}
export const isTask = (item: Pick<Habit, "repeat">) => item.repeat === "Once";
export const isInboxTask = (item: Pick<Habit, "repeat" | "start">) =>
  isTask(item) && item.start === "";
export const validRating = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 5;
export type Session = { kind: "learn" | "practise"; minutes: number; note?: string; at?: string };
export const SESSION_LIMIT = 12;
export const SESSION_NOTE_LIMIT = 300;
export const validSessions = (value: unknown): value is Session[] =>
  Array.isArray(value) && value.length <= SESSION_LIMIT && value.every((session) =>
    session && typeof session === "object" && (session.kind === "learn" || session.kind === "practise") &&
    Number.isInteger(session.minutes) && session.minutes >= 0 && session.minutes <= 600 &&
    (session.note === undefined || (typeof session.note === "string" && session.note.length <= SESSION_NOTE_LIMIT)) &&
    (session.at === undefined || (typeof session.at === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(session.at))));
export type CheckIn = {
  status: string;
  note: string;
  /** Learning: minutes practised that day. */
  practise?: number;
  /** Learning: each session logged that day. */
  sessions?: Session[];
  nextStep?: string;
  /** How the session went, 1 (hard) to 5 (great). Learning log only. */
  rating?: number;
  slot?: string;
  actualTime?: string;
  measurement?: Measurement;
};
export type Entry = {
  seq: number;
  uid?: string;
  habit: string;
  kind: "plan" | "status" | "goal-map" | "health";
  day: string;
  payload: Habit | CheckIn | GoalMapChange | HealthDay;
  created: string;
};
export type Row = Habit & {
  status: string;
  day: string;
  slot: string;
  note?: string;
  practised?: number;
  sessions?: Session[];
  nextStep?: string;
  rating?: number;
  actualTime?: string;
  measurement?: Measurement;
  next: boolean;
  outsideDay: boolean;
};
export function reminderDay(row: Row) {
  return row.reviewPreviousDay ? moveDay(row.day, 1) : row.day;
}
export function reminderAt(row: Row) {
  return Date.parse(reminderDay(row) + "T" + row.time + ":00+05:30");
}
export function advanceReminderAt(row: Row) {
  if (row.status !== "Pending" || !row.next || row.outsideDay || !row.time) return;
  return reminderAt(row) - 10 * 60_000;
}
export function isOverdue(row: Row, now: Date): boolean {
  return (
    row.status === "Pending" &&
    row.next &&
    !row.outsideDay &&
    !!row.time &&
    now.getTime() > reminderAt(row)
  );
}

export const indiaDay = (now = new Date()) =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Kolkata" }).format(now);
export const indiaTime = (now = new Date()) =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(now);
export const dateObj = (s: string) => new Date(s + "T12:00:00Z");
export const moveDay = (s: string, n: number) => {
  const d = dateObj(s);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
export const displayDay = (s: string, opts: Intl.DateTimeFormatOptions) =>
  dateObj(s).toLocaleDateString("en-GB", { ...opts, timeZone: "UTC" });
export const displayTime = (s: string) =>
  s
    ? new Date("2000-01-01T" + s + ":00Z").toLocaleTimeString("en-US", {
        hour: "numeric",
        minute: "2-digit",
        timeZone: "UTC",
      })
    : "Anytime";
export function scheduled(h: Habit, day: string) {
  if (h.archived || !h.start || h.start > day) return false;
  const weekday = dateObj(day).getUTCDay();
  return (
    h.repeat === "Daily" ||
    (h.repeat === "Weekdays" && weekday > 0 && weekday < 6) ||
    (h.repeat === "Weekly" && weekday === dateObj(h.start).getUTCDay()) ||
    (h.repeat === "Custom days" && h.weekdays?.includes(weekday) === true) ||
    (h.repeat === "Every N days" && Boolean(
      h.dayInterval && (dateObj(day).getTime() - dateObj(h.start).getTime()) % (86_400_000 * h.dayInterval) === 0,
    )) ||
    (h.repeat === "Once" && h.start === day)
  );
}
export function rowsForHabit(
  h: Habit,
  day: string,
  marks: Map<string, CheckIn>,
  previousActual?: string,
): Row[] {
  if (!scheduled(h, day)) return [];
  const rolling = Boolean(h.rolling && h.inDay);
  const step = (h.inDay?.hours ?? 0) * 60;
  let nextDue = h.time ? minutes(h.time) : 0;
  if (rolling && previousActual)
    nextDue = Math.max(nextDue, minutes(previousActual) + step - 1440);
  let pendingSeen = false;
  return slotTimes(h.time, h.inDay).map((nominal, i) => {
    const slot = i === 0 ? "" : nominal;
    const mark = marks.get(slot);
    const status = mark?.status ?? "Pending";
    const outsideDay = rolling && nextDue >= 1440 && status === "Pending";
    const next =
      status === "Pending" && !outsideDay && (!rolling || !pendingSeen);
    const time = rolling
      ? nextDue >= 1440
        ? ""
        : String(Math.floor(nextDue / 60)).padStart(2, "0") +
          ":" +
          String(nextDue % 60).padStart(2, "0")
      : nominal;
    if (status === "Pending") pendingSeen = true;
    if (rolling && status === "Done" && mark?.actualTime)
      nextDue = minutes(mark.actualTime) + step;
    else if (status !== "Skipped" || !rolling) nextDue += step;
    return {
      ...h,
      time,
      slot,
      day,
      status,
      next,
      outsideDay,
      note: mark?.note,
      nextStep: mark?.nextStep,
      rating: mark?.rating,
      practised: status === "Done" ? mark?.practise : undefined,
      sessions: status === "Done" ? mark?.sessions : undefined,
      actualTime: mark?.actualTime,
      measurement: status === "Done" ? mark?.measurement : undefined,
    };
  });
}
const byTime = (a: Row, b: Row) =>
  (a.time || "99").localeCompare(b.time || "99") ||
  a.title.localeCompare(b.title);
export function indexJournal(entries: Entry[]) {
  const plans = new Map<string, Entry[]>();
  const byDay = new Map<string, Map<string, CheckIn>>();
  for (const e of entries) {
    if (e.kind === "plan") {
      if (!plans.has(e.habit)) plans.set(e.habit, []);
      plans.get(e.habit)!.push(e);
    } else if (e.kind === "status") {
      const key = e.habit + e.day,
        mark = e.payload as CheckIn;
      if (!byDay.has(key)) byDay.set(key, new Map());
      const actualTime =
        mark.status === "Done"
          ? mark.actualTime ||
            (indiaDay(new Date(e.created)) === e.day
              ? indiaTime(new Date(e.created))
              : undefined)
          : undefined;
      byDay.get(key)!.set(mark.slot || "", { ...mark, actualTime });
    }
  }
  const rowsForPlan = (versions: Entry[], day: string): Row[] => {
    // The version that started most recently on or before this day. A later save wins a tie.
    let event: Entry | undefined;
    for (const v of versions) if (v.day <= day && (!event || v.day >= event.day)) event = v;
    if (!event) return [];
    const latestPlan = versions.at(-1)!.payload as Habit;
    const marks = byDay.get(latestPlan.id + day) || new Map<string, CheckIn>();
    let recordedPlan = event.payload as Habit;
    if (isTask(recordedPlan) && isTask(latestPlan) && !latestPlan.archived && latestPlan.start !== day) {
      if (![...marks.values()].some((mark) => mark.status !== "Pending")) return [];
      const historical = versions.findLast((version) =>
        version.day <= day && scheduled(version.payload as Habit, day));
      if (historical) recordedPlan = historical.payload as Habit;
    }
    const h = { ...recordedPlan, checkInStyle: latestPlan.checkInStyle };
    const yesterday = byDay.get(h.id + moveDay(day, -1));
    const previousActual = yesterday
      ? Array.from(yesterday.values())
          .filter((v) => v.status === "Done" && v.actualTime)
          .map((v) => v.actualTime!)
          .sort()
          .at(-1)
      : undefined;
    return rowsForHabit(h, day, marks, previousActual);
  };
  const rows = (day: string): Row[] =>
    Array.from(plans.values()).flatMap((versions) => rowsForPlan(versions, day)).sort(byTime);
  const checkIns = (day: string): Row[] =>
    [
      ...rows(day).filter((r) => !r.reviewPreviousDay),
      ...rows(moveDay(day, -1)).filter((r) => r.reviewPreviousDay),
    ].sort(byTime);
  const current = Array.from(
    plans.values(),
    (v) => v[v.length - 1].payload as Habit,
  );
  const taskRows = () => current
    .filter((item) => isTask(item) && item.start && !item.archived)
    .flatMap((task) => rowsForPlan(plans.get(task.id)!, task.start).filter(isTask)
      .map((row) => ({ ...row, title: task.title, planNote: task.planNote })))
    .filter((row) => !row.outsideDay)
    .sort((a, b) => reminderDay(a).localeCompare(reminderDay(b)) || byTime(a, b));
  return {
    rows,
    checkIns,
    current,
    taskRows,
    first: entries
      .filter((e) => e.kind === "plan")
      .reduce((s, e) => (s < e.day ? s : e.day), indiaDay()),
  };
}
export function blank(day = indiaDay()): Habit {
  return {
    id: crypto.randomUUID(),
    title: "",
    category: "Personal",
    autoCategory: true,
    start: day,
    time: "",
    repeat: "Daily",
  };
}
export function draftPlan(input: string, day = indiaDay()): Habit[] {
  const days = [
    "sunday",
    "monday",
    "tuesday",
    "wednesday",
    "thursday",
    "friday",
    "saturday",
  ];
  const pieces = input
    .trim()
    .split(
      /\s*(?:;|\n|\band then\b|\band (?=(?:read|walk|call|study|drink|write|practice|stretch|journal|meditate)\b))\s*/i,
    )
    .filter(Boolean)
    .slice(0, 8);
  return pieces.flatMap((part) => {
    const within = parseInterval(part);
    if (within) part = within.rest;
    const lower = part.toLowerCase(),
      weekday = days.findIndex((x) => lower.includes(x));
    let start = lower.includes("tomorrow") ? moveDay(day, 1) : day;
    if (weekday >= 0)
      start = moveDay(day, (weekday - dateObj(day).getUTCDay() + 7) % 7);
    const repeat = /weekday|monday to friday/i.test(part)
      ? "Weekdays"
      : /weekly|every (?:mon|tues|wednes|thurs|fri|satur|sun)day/i.test(part)
        ? "Weekly"
        : /daily|every day|every morning|every evening|habit|routine/i.test(
              part,
            )
          ? "Daily"
          : /tomorrow|today|once/i.test(part) || weekday >= 0
            ? "Once"
            : "Daily";
    let time = /(morning|before work)/i.test(part)
      ? "07:00"
      : /evening|after work/i.test(part)
        ? "18:00"
        : /bedtime|at night/i.test(part)
          ? "21:00"
          : "";
    const clock =
      part.match(/(?:\bat\s+|\bby\s+)(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/i) ||
      part.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i);
    if (clock) {
      let h = +clock[1];
      const m = +(clock[2] || 0);
      if (clock[3]) h = (h % 12) + (clock[3].toLowerCase() === "pm" ? 12 : 0);
      if (h < 24 && m < 60)
        time = [h, m].map((n) => String(n).padStart(2, "0")).join(":");
    }
    let title = part.replace(
      /^(?:please\s+)?(?:remind me to|help me to|i (?:want|need) to|schedule|add a task to|plan to)\s*/i,
      "",
    );
    if (clock) title = title.replace(clock[0], "");
    title = title
      .replace(
        /\b(?:(?:every|on|next)\s+)?(?:monday to friday|weekdays?|saturdays?|sundays?|mondays?|tuesdays?|wednesdays?|thursdays?|fridays?|tomorrow|today|once|daily|weekly|every day|every morning|every evening|in the morning|in the evening)\b/gi,
        "",
      )
      .replace(/\s+/g, " ")
      .trim()
      .replace(/^[, .]+|[, .]+$/g, "");
    const suggestions =
      /^(?:get fit|improve (?:my )?fitness|build (?:a )?fitness routine|be (?:more )?active)$/i.test(
        title,
      )
        ? ["Take a 15-minute walk", "Stretch for 5 minutes"]
        : /^(?:learn sales|improve (?:my )?sales|become better at sales)$/i.test(
              title,
            )
          ? [
              "Practise a sales opening for 10 minutes",
              "Review one practice call",
            ]
          : /^(?:read more|build a reading habit)$/i.test(title)
            ? ["Read 10 pages"]
            : [title];
    return suggestions.filter(Boolean).map((s, i) => ({
      ...blank(start),
      title: (s[0].toUpperCase() + s.slice(1)).slice(0, 160),
      repeat,
      time: within ? within.first : i && time ? "" : time,
      ...(within ? { inDay: within.rule } : {}),
      ...suggestCategory(s, within ? within.first : i && time ? "" : time),
    }));
  });
}
