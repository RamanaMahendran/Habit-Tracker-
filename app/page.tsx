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
  Sprout,
  HeartPulse,
  CalendarDays,
  ListTodo,
  Repeat2,
  MessageCircle,
  ChartNoAxesColumnIncreasing,
  Plus,
  Check,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  Mic,
  Send,
  Footprints,
  BookOpen,
  Flower2,
  Briefcase,
  Leaf,
  Bell,
  Clock,
  Inbox,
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
  KeyRound,
  RefreshCw,
  type LucideIcon,
  NotebookPen,
  Flame,
} from "lucide-react";
import {
  categories,
  frequencies,
  weekdayNames,
  goalPeriods,
  isTask,
  isInboxTask,
  isTracked,
  planNoteLimit,
  validQuantity,
  validUnit,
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
  reminderDay,
  DEFAULT_DURATION,
  NEXT_STEP_LIMIT,
  wantsLog,
  durationChoices,
  durationLabel,
  STEP_LIMIT,
  stepsFromText,
  type Row,
  type Habit,
} from "@/lib/habits";
import { answerPlan, type Reply } from "@/lib/planning-assistant";
import { quickAddTask } from "@/lib/quick-add";
import { todayTimeline } from "@/lib/today-timeline";
import { KnowledgeBook } from "@/components/knowledge-book";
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
import { classification, topics } from "@/lib/categories";
import { slotTimes, messageTime } from "@/lib/interval";
import {
  audioReadyEvent,
  ring,
  soundEnabled,
  useAudioUnlock,
} from "@/components/reminder-sound";
import release from "../public/version.json";
import { workbook, saveFile, calendar } from "@/lib/downloads";

import { CheckInButtons } from "@/components/check-in-buttons";
import { checkInLabel, customCheckInStatus } from "@/lib/check-in-labels";
import { CheckInFeed } from "@/components/check-in-feed";
import { JournalAccess } from "@/components/journal-access";
import { JournalBackup } from "@/components/journal-backup";
import { onJournalSwitch } from "@/lib/journal-key";
import { notificationActionsPreference, syncNotificationActions } from "@/lib/notification-actions";
import { useJournal } from "@/lib/use-journal";
import type { Change } from "@/lib/journal-storage";
import { useAndroidBridge, useAndroidReminderSync } from "@/lib/android-bridge";
import { isMinuteUnit, isWalkingHabit } from "@/components/walking-performance";
import { DAILY_STEP_TARGET, isStepUnit } from "@/lib/steps";
import { savedHealth } from "@/lib/health-log";
import { RatingChart } from "@/components/rating-chart";
import { BoardView, type BoardColumn } from "@/components/board-view";
import { DayList } from "@/components/day-list";
import { FocusTimer } from "@/components/focus-timer";
import { ProgressRing } from "@/components/progress-ring";
import { TimelineView, type TimelineItem } from "@/components/timeline-view";
import { GoalCounters } from "@/components/goal-counters";
import { planDay, type PlanSlot } from "@/lib/plan-day";
import { minutes } from "@/lib/interval";
import { habitStreaks, weekStart, weekTotals } from "@/lib/streaks";

const tabs: { name: string; icon: LucideIcon }[] = [
  { name: "Planner", icon: CalendarDays },
  { name: "Goal Map", icon: Sprout },
  { name: "Analytics", icon: ChartNoAxesColumnIncreasing },
];
type CalendarMode = "Day" | "Week" | "Month" | "Agenda";
const calendarModes: CalendarMode[] = ["Day", "Week", "Month", "Agenda"];
const plannerViews = ["Calendar", "Board", "Timeline", "Scheduled", "All habits", "Tasks", "Inbox", "Journal"] as const;
type PlannerView = (typeof plannerViews)[number];
const icons: Record<string, typeof Leaf> = {
  Health: HeartPulse,
  Routines: Clock,
  Wellness: Footprints,
  Learning: BookOpen,
  Mindfulness: Flower2,
  Work: Briefcase,
  Personal: Leaf,
};
function Badge({ cat }: { cat: string }) {
  const Icon = icons[cat] || Leaf;
  return (
    <span className="badge" data-category={cat} aria-hidden="true">
      <Icon size={21} />
    </span>
  );
}
function TimelineBadge({ row }: { row: Row }) {
  const task = isTask(row);
  const Icon = task ? ListTodo : Repeat2;
  return (
    <span className="timeline-badge" data-kind={task ? "task" : "habit"} aria-hidden="true">
      <Icon size={16} />
    </span>
  );
}
type InstallPromptEvent = Event & { prompt: () => Promise<unknown> };
type SpeechRecognitionLike = {
  lang: string;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onresult:
    | ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void)
    | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};
type SpeechWindow = Window & {
  SpeechRecognition?: new () => SpeechRecognitionLike;
  webkitSpeechRecognition?: new () => SpeechRecognitionLike;
};
function MicButton({
  onText,
  notice,
}: {
  onText: (s: string) => void;
  notice: (s: string) => void;
}) {
  const [listening, setListening] = useState(false);
  const active = useRef<SpeechRecognitionLike | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  function start() {
    if (listening) {
      active.current?.stop();
      return;
    }
    const w = window as SpeechWindow;
    const Recognition = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Recognition) {
      notice("Use your keyboard’s microphone to dictate into this field.");
      return;
    }
    const rec = new Recognition();
    active.current = rec;
    rec.lang = "en-IN";
    rec.onstart = () => setListening(true);
    rec.onend = () => setListening(false);
    rec.onerror = (e) =>
      notice(
        e.error === "not-allowed"
          ? "Microphone access is off. Enable it in browser settings or use keyboard dictation."
          : "Voice input stopped. Try again or type your request.",
      );
    rec.onresult = (e) => onText(e.results[0][0].transcript);
    try {
      rec.start();
    } catch {
      notice("Microphone unavailable. Try keyboard dictation.");
    }
  }
  return (
    <button
      type="button"
      className={"iconbtn " + (listening ? "listening" : "")}
      onClick={start}
      aria-label={listening ? "Stop recording" : "Dictate with microphone"}
    >
      <Mic size={18} />
    </button>
  );
}
function Modal({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="row dialog-heading">
        <h2>{title}</h2>
        <button className="iconbtn" onClick={close} aria-label="Close dialog">
          <X />
        </button>
      </div>
      {children}
    </dialog>
  );
}
function Fields({
  h,
  change,
  editing = false,
  allowInbox = false,
}: {
  h: Habit;
  change: (h: Habit) => void;
  editing?: boolean;
  allowInbox?: boolean;
}) {
  const [showNote] = useState(Boolean(h.planNote));
  const selected = classification(h);
  const options = topics(selected.category);
  const rule = h.inDay;
  const times = slotTimes(h.time, rule);
  const task = isTask(h);
  const [stepsText, setStepsText] = useState(() => (h.steps ?? []).map((step) => step.text).join("\n"));
  const hasHabitOptions = !task || !!(rule || h.goal || h.reviewPreviousDay || h.checkInStyle);
  return (
    <div className="fields plan-fields">
      {!editing && (
        <div className="plan-type" role="group" aria-label="Item type">
          <button type="button" aria-pressed={!task}
            onClick={() => task && change({ ...h, repeat: "Daily" })}>
            Habit
          </button>
          <button type="button" aria-pressed={task}
            onClick={() => !task && change({
              ...h, repeat: "Once", weekdays: undefined, dayInterval: undefined,
              inDay: undefined, rolling: undefined, goal: undefined,
              reviewPreviousDay: undefined, checkInStyle: undefined,
            })}>
            Task
          </button>
        </div>
      )}
      <label>
        {task ? "Task name" : "Habit name"}
        <input
          autoFocus
          required
          maxLength={160}
          value={h.title}
          placeholder={task ? "e.g. Renew subscription" : "e.g. Walking"}
          onChange={(e) => change({ ...h, title: e.target.value })}
        />
      </label>
      <div className="pair">
        <label>
          {task ? "Date" : h.reviewPreviousDay ? "First day to track" : "Start date"}
          <input
            type="date"
            required={!task || !allowInbox}
            value={h.start}
            onChange={(e) => {
              const start = e.target.value;
              change({ ...h, start, time: task && !start ? "" : h.time });
            }}
          />
        </label>
        <label>
          {h.reviewPreviousDay
            ? "Next-day reminder · IST"
            : rule
              ? "First check-in · IST"
              : task ? "Reminder · IST" : "Check-in · IST"}
          <input
            type="time"
            disabled={isInboxTask(h)}
            required={!!rule || !!h.reviewPreviousDay}
            value={h.time}
            onChange={(e) => change({ ...h, time: e.target.value })}
          />
        </label>
      </div>
      {!!h.time && !h.inDay && !h.reviewPreviousDay && (
        <label>
          Length on the calendar
          <select
            value={h.duration ?? ""}
            onChange={(e) => change({ ...h, duration: e.target.value ? Number(e.target.value) : undefined })}
          >
            <option value="">Default ({durationLabel(DEFAULT_DURATION)})</option>
            {durationChoices.map((choice) => (
              <option key={choice} value={choice}>{durationLabel(choice)}</option>
            ))}
          </select>
        </label>
      )}
      <label className="confirmkey">
        <input
          type="checkbox"
          checked={wantsLog(h)}
          onChange={(e) => change({ ...h, journal: e.target.checked })}
        />{" "}
        Ask what I learned and my next step when I mark it done
      </label>
      <label className="confirmkey">
        <input
          type="checkbox"
          checked={isTracked(h)}
          onChange={(e) => change({ ...h, track: e.target.checked ? undefined : false })}
        />{" "}
        Track progress (counts in Analytics, streaks and goals). Untick for a reminder only.
      </label>
      {task && (
        <label>
          Steps, one per line (up to {STEP_LIMIT})
          <textarea
            rows={3}
            placeholder={"Gather documents\nFill the form\nSubmit"}
            value={stepsText}
            onChange={(e) => {
              setStepsText(e.target.value);
              const steps = stepsFromText(e.target.value, h.steps);
              change({ ...h, steps: steps.length ? steps : undefined });
            }}
          />
        </label>
      )}
      {allowInbox && isInboxTask(h) && <small className="inbox-hint">Without a date, this task stays in your Inbox.</small>}
      {!task && (
        <label>
          Repeat
          <select
            value={h.repeat}
            onChange={(e) =>
              change({
                ...h,
                repeat: e.target.value,
                weekdays: e.target.value === "Custom days"
                  ? h.weekdays ?? [dateObj(h.start).getUTCDay() || 0]
                  : undefined,
                dayInterval: e.target.value === "Every N days" ? h.dayInterval ?? 2 : undefined,
              })
            }
          >
            {frequencies.filter((x) => x !== "Once").map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
      )}
      {h.repeat === "Custom days" && (
        <fieldset>
          <legend>Days of the week</legend>
          <div className="choices">
            {[1, 2, 3, 4, 5, 6, 0].map((day) => (
              <button
                key={day}
                type="button"
                aria-pressed={h.weekdays?.includes(day) ?? false}
                onClick={() => {
                  const days = h.weekdays ?? [];
                  change({
                    ...h,
                    weekdays: days.includes(day) ? days.filter((n) => n !== day) : [...days, day],
                  });
                }}
              >
                {weekdayNames[day]}
              </button>
            ))}
          </div>
        </fieldset>
      )}
      {h.repeat === "Every N days" && (
        <label>
          Repeat every (days)
          <input type="number" min="2" max="365" step="1" required
            value={h.dayInterval || ""}
            onChange={(event) => change({ ...h, dayInterval: event.target.valueAsNumber || 0 })}
          />
        </label>
      )}
      <details className="plan-options">
        <summary>{task ? "Category and options" : "Category and check-in options"}</summary>
        <div className="plan-option-fields">
          <label>
            Category
            <select
              value={h.autoCategory ? "auto" : h.category}
              onChange={(e) =>
                change({
                  ...h,
                  autoCategory: e.target.value === "auto",
                  category:
                    e.target.value === "auto"
                      ? selected.category
                      : e.target.value,
                  subcategory: undefined,
                })
              }
            >
              <option value="auto">
                Automatic ·{" "}
                {h.autoCategory ? selected.category : "use task and time"}
              </option>
              {categories.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
        {h.autoCategory ? (
          <p className="category-result" aria-live="polite">
            Suggested category{" "}
            <strong>
              {selected.category} → {selected.subcategory}
            </strong>
          </p>
        ) : (
          <label>
            Subcategory
            <select
              value={selected.subcategory}
              onChange={(e) => change({ ...h, subcategory: e.target.value })}
            >
              {!options.some((t) => t.name === "General") && (
                <option>General</option>
              )}
              {options.map((t) => (
                <option key={t.name}>{t.name}</option>
              ))}
            </select>
          </label>
        )}
          {hasHabitOptions && (
            <>
              <label className="interval-switch">
                <input
                  type="checkbox"
                  checked={Boolean(h.goal)}
                  disabled={h.checkInStyle === "watched-missed"}
                  onChange={(event) => change({
                    ...h,
                    goal: event.target.checked ? { target: 0, unit: "", period: "Week" } : undefined,
                  })}
                />
                Track a numeric goal
              </label>
              {h.goal && (
                <div className="pair goal-fields">
                  <label>Target
                    <input type="number" required step="any" min="0.000001" max="1000000" placeholder="e.g. 180"
                      value={h.goal.target || ""}
                      onChange={(event) => change({ ...h, goal: { ...h.goal!, target: event.target.valueAsNumber || 0 } })}
                    />
                  </label>
                  <label>Unit
                    <input required maxLength={20} placeholder="e.g. minutes"
                      value={h.goal.unit}
                      onChange={(event) => change({ ...h, goal: { ...h.goal!, unit: event.target.value } })}
                    />
                  </label>
                  <label>Per
                    <select value={h.goal.period}
                      onChange={(event) => change({ ...h, goal: { ...h.goal!, period: event.target.value as (typeof goalPeriods)[number] } })}
                    >
                      {goalPeriods.map((period) => <option key={period}>{period}</option>)}
                    </select>
                  </label>
                </div>
              )}
              {h.goal && <small>For 180 minutes a week, enter 180 as the target and minutes as the unit.</small>}
              <label>
                Check-in buttons
                <select
                  value={h.checkInStyle ?? "standard"}
                  onChange={(e) =>
                    change({
                      ...h,
                      checkInStyle:
                        e.target.value === "watched-missed"
                          ? "watched-missed"
                          : undefined,
                      goal: e.target.value === "watched-missed" ? undefined : h.goal,
                    })
                  }
                >
                  <option value="standard">Done / Skip</option>
                  <option value="watched-missed">Watched / Missed</option>
                </select>
              </label>
              {h.checkInStyle === "watched-missed" && (
                <p className="interval-preview">
                  Missed counts toward your completion rate. Watched logs a lapse.
                </p>
              )}
              <label className="interval-switch">
                <input
                  type="checkbox"
                  checked={!!h.reviewPreviousDay}
                  disabled={!!rule}
                  onChange={(e) => {
                    const reviewPreviousDay = e.target.checked;
                    const today = indiaDay();
                    const start =
                      !editing &&
                      h.start === (reviewPreviousDay ? today : moveDay(today, -1))
                        ? reviewPreviousDay
                          ? moveDay(today, -1)
                          : today
                        : h.start;
                    change({
                      ...h,
                      reviewPreviousDay,
                      start,
                      time: reviewPreviousDay ? h.time || "08:00" : h.time,
                    });
                  }}
                />
                Review the previous day
              </label>
              {h.reviewPreviousDay && (
                <p className="interval-preview">
                  A check-in the next day is saved under the date you’re reviewing.
                </p>
              )}
              <label className="interval-switch">
                <input
                  type="checkbox"
                  checked={!!rule}
                  disabled={!!h.reviewPreviousDay}
                  onChange={(e) => {
                    if (e.target.checked)
                      change({
                        ...h,
                        time: h.time || "08:00",
                        inDay: { hours: 2, count: 5 },
                        rolling: true,
                      });
                    else {
                      const single = { ...h };
                      delete single.inDay;
                      delete single.rolling;
                      change(single);
                    }
                  }}
                />
                Repeat within the day
              </label>
              {rule && (
                <>
                  <label>
                    Calculate next reminder
                    <select
                      value={h.rolling ? "actual" : "fixed"}
                      onChange={(e) => {
                        const rolling = e.target.value === "actual";
                        change({
                          ...h,
                          rolling,
                          inDay: rolling
                            ? {
                                hours: rule.hours,
                                count: "count" in rule ? rule.count : 5,
                              }
                            : rule,
                        });
                      }}
                    >
                      <option value="fixed">From scheduled times</option>
                      <option value="actual">From last actual check-in</option>
                    </select>
                  </label>
                  <div className="pair">
                    <label>
                      Interval (hours)
                      <input
                        type="number"
                        required
                        min="1"
                        max="12"
                        step="1"
                        value={rule.hours || ""}
                        onChange={(e) =>
                          change({
                            ...h,
                            inDay: { ...rule, hours: Number(e.target.value) },
                          })
                        }
                      />
                    </label>
                    <label>
                      Stop repeating
                      <select
                        disabled={!!h.rolling}
                        value={"until" in rule ? "until" : "count"}
                        onChange={(e) =>
                          change({
                            ...h,
                            inDay:
                              e.target.value === "until"
                                ? { hours: rule.hours, until: times.at(-1) || "18:00" }
                                : { hours: rule.hours, count: times.length || 2 },
                          })
                        }
                      >
                        <option value="until">At end time</option>
                        <option value="count">After a number of check-ins</option>
                      </select>
                    </label>
                  </div>
                  {"until" in rule ? (
                    <label>
                      End time · IST
                      <input
                        type="time"
                        required
                        min={h.time}
                        value={rule.until}
                        onChange={(e) =>
                          change({
                            ...h,
                            inDay: { hours: rule.hours, until: e.target.value },
                          })
                        }
                      />
                    </label>
                  ) : (
                    <label>
                      Check-ins per day
                      <input
                        type="number"
                        required
                        min="2"
                        max="24"
                        step="1"
                        value={rule.count || ""}
                        onChange={(e) =>
                          change({
                            ...h,
                            inDay: { hours: rule.hours, count: Number(e.target.value) },
                          })
                        }
                      />
                    </label>
                  )}
                  <p
                    className={times.length ? "interval-preview" : "interval-error"}
                    aria-live="polite"
                  >
                    {times.length
                      ? times.length +
                        (h.rolling ? " planned check-ins · " : " check-ins · ") +
                        times.map(displayTime).join(", ")
                      : "Choose an interval and times that fit at least two check-ins before midnight."}
                  </p>
                  {h.rolling && (
                    <small>
                      Only the next check-in rings. Recording the actual time moves the
                      remaining reminders. Check-ins that would fall after midnight are
                      omitted for that day.
                    </small>
                  )}
                </>
              )}
            </>
          )}
        </div>
      </details>
      <details className="plan-note-section" open={showNote}>
        <summary>Note</summary>
        <textarea
          aria-label="Note"
          placeholder="Add a note…"
          value={h.planNote ?? ""}
          maxLength={planNoteLimit}
          rows={3}
          onChange={(e) => change({ ...h, planNote: e.target.value })}
        />
      </details>
    </div>
  );
}
function validHabitDetails(habit: Habit) {
  const interval = habit.dayInterval ?? 0;
  return Boolean(habit.title.trim() && (habit.start || isInboxTask(habit))) &&
    (habit.planNote?.length ?? 0) <= planNoteLimit &&
    slotTimes(habit.time, habit.inDay).length > 0 &&
    (habit.repeat !== "Every N days" || (Number.isInteger(interval) && interval >= 2 && interval <= 365)) &&
    (habit.repeat !== "Custom days" || Boolean(habit.weekdays?.length)) &&
    (!habit.goal || (validQuantity(habit.goal.target) && validUnit(habit.goal.unit)));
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
  const savedHabits = useMemo(
    () => journal.current.filter((item) => !item.archived && !isTask(item)),
    [journal],
  );
  const tasks = useMemo(() => journal.taskRows(), [journal]);
  const inbox = journal.current.filter((item) => !item.archived && isInboxTask(item)).reverse();
  const openTasks = tasks.filter((row) => row.status === "Pending");
  const closedTasks = tasks.filter((row) => row.status !== "Pending").reverse();
  const savedPlansView = savedHabits.length ? "All habits" : tasks.length ? "Tasks" : "Inbox";
  const [tab, setTab] = useState("Planner"),
    [day, setDay] = useState(indiaDay),
    [now, setNow] = useState(() => new Date()),
    [view, setView] = useState<PlannerView>("Calendar"),
    [calendarMode, setCalendarMode] = useState<CalendarMode>("Day"),
    [skipAsk, setSkipAsk] = useState(false),
    [timelineShift, setTimelineShift] = useState(0),
    [planAsk, setPlanAsk] = useState<{ day: string; slots: PlanSlot[]; left: string[] } | null>(null),
    [habitScope, setHabitScope] = useState<{ row: Row; patch: Partial<Habit>; text: string } | null>(null),
    [logAsk, setLogAsk] = useState<Row | null>(null),
    [logLearned, setLogLearned] = useState(""),
    [logNext, setLogNext] = useState(""),
    [logRating, setLogRating] = useState(0),
    [logAddTask, setLogAddTask] = useState(true),
    [logDate, setLogDate] = useState(""),
    [journalTopic, setJournalTopic] = useState(""),
    [calendarOpen, setCalendarOpen] = useState<string | null>(null),
    [draft, setDraft] = useState<Habit | null>(null),
    [draftGoal, setDraftGoal] = useState<GoalArea | null>(null),
    [taskActions, setTaskActions] = useState<{ id: string; day: string } | null>(null),
    [laterDate, setLaterDate] = useState<string | null>(null),
    [laterFailed, setLaterFailed] = useState(false),
    [editing, setEditing] = useState(false),
    [reviewingQuickAdd, setReviewingQuickAdd] = useState(false),
    [quickText, setQuickText] = useState(""),
    [quickError, setQuickError] = useState(""),
    [prompt, setPrompt] = useState(""),
    [turns, setTurns] = useState<{ question: string; reply: Reply }[]>([]),
    [proposals, setProposals] = useState<Habit[]>([]),
    [message, setMessage] = useState(""),
    [chatHelp, setChatHelp] = useState(""),
    [toast, setToast] = useState(""),
    [undo, setUndo] = useState<{ message: string; run: () => Promise<boolean> } | null>(null),
    [focusRequest, setFocusRequest] = useState<{ label: string; nonce: number } | null>(null),
    [focusToday, setFocusToday] = useState(0),
    [dashboardDay, setDashboardDay] = useState(indiaDay),
    [dashboardPeriod, setDashboardPeriod] = useState<ProgressPeriod>("1 month"),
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
  const today = indiaDay(now),
    rows = journal.checkIns(day),
    pendingCheckIns = rows.filter((r) => isOverdue(r, now)),
    recordedCheckIns = rows.filter((r) => r.status !== "Pending"),
    scheduled = rows.filter((r) => !r.outsideDay && isTracked(r)),
    done = scheduled.filter((r) => r.status === "Done").length,
    overdue = pendingCheckIns.length;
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
        const alertTime = advanceReminderAt(row);
        if (alertTime !== undefined && alertTime > currentTime - 60_000) times.add(alertTime);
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
  const plannerEnd = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const panel = plannerEnd.current?.parentElement;
    if (panel) panel.scrollTop = panel.scrollHeight;
  }, [turns]);
  const monday = moveDay(day, -((dateObj(day).getUTCDay() + 6) % 7)),
    todayRows = journal.checkIns(today),
    due = todayRows.filter((r) => isOverdue(r, now));
  const timeline = tab === "Planner" && view === "Scheduled" && day === today
    ? todayTimeline(todayRows, now)
    : null;
  const upNext = timeline?.next;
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
      const currentTime = now.getTime();
      const unheard = [...journal.checkIns(today), ...journal.checkIns(moveDay(today, 1))].filter((row) => {
        const time = advanceReminderAt(row);
        return time !== undefined && time <= currentTime && currentTime - time < 60_000 &&
          !sounded.current.has(dueKey(row));
      });
      if (unheard.length && soundEnabled() && ring()) {
        for (const row of unheard) sounded.current.add(dueKey(row));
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
        await reg.showNotification("Habit Grove reminder", {
          body: "Open Habit Grove to view your check-ins.",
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
  const bounds = periodBounds(dashboardPeriod, dashboardDay, today);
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
  // A reminder-only item (Track off) leaves the calendar once it is done.
  // The Planner's ring for this week, and ideas for what to do next.
  const planner = useMemo(() => {
    if (tab !== "Planner") return null;
    const rows = readRows(moveDay(today, -60), today).filter((row) => isTracked(row) && !row.outsideDay);
    const week = weekTotals(rows, today).thisWeek;
    const atRisk = habitStreaks(rows, today).find((streak) =>
      streak.current >= 3 && rows.some((row) => row.id === streak.id && row.day === today && row.status === "Pending"));
    return { week, atRisk };
  }, [tab, readRows, today]);
  const overdueTasks = openTasks.filter((row) => reminderDay(row) < today);
  async function moveOverdue() {
    let moved = 0;
    for (const row of overdueTasks) {
      if (!(await save([{ ...planChange(row), postponeTo: tomorrow }]))) break;
      moved += 1;
    }
    if (moved) setToast("Moved " + moved + (moved === 1 ? " overdue task" : " overdue tasks") + " to tomorrow");
  }
  // Eight weeks, starting a week before this one, with each habit's done and planned check-ins per week.
  const weekGrid = useMemo(() => {
    if (view !== "Timeline" || tab !== "Planner") return null;
    const first = moveDay(weekStart(today), -7 + timelineShift * 7);
    const weeks = Array.from({ length: 8 }, (_, i) => moveDay(first, i * 7));
    const items = new Map<string, TimelineItem>();
    for (let n = 0; n < 56; n++) {
      const date = moveDay(first, n), index = Math.floor(n / 7);
      for (const row of journal.rows(date)) {
        if (row.outsideDay) continue;
        const item = items.get(row.id) ?? {
          id: row.id, title: row.title, category: row.category, task: isTask(row),
          weeks: weeks.map(() => ({ done: 0, total: 0 })),
        };
        item.weeks[index].total += 1;
        if (row.status === "Done") item.weeks[index].done += 1;
        items.set(row.id, item);
      }
    }
    return { weeks, items: [...items.values()].sort((a, b) => Number(a.task) - Number(b.task) || a.title.localeCompare(b.title)) };
  }, [view, tab, today, timelineShift, journal]);
  // The board lists dated tasks: open ones in To do or Doing, and those finished in the last two weeks.
  const boardCards = useMemo<Record<BoardColumn, Row[]>>(() => {
    const doing = new Set(journal.current.filter((item) => item.doing && !item.archived).map((item) => item.id));
    const since = moveDay(today, -14);
    const latest = (row: Row): Row => ({ ...row, steps: journal.current.find((item) => item.id === row.id)?.steps });
    return {
      todo: openTasks.filter((row) => !doing.has(row.id)).map(latest),
      doing: openTasks.filter((row) => doing.has(row.id)).map(latest),
      done: closedTasks.filter((row) => row.status === "Done" && row.day >= since).map(latest),
    };
  }, [journal, openTasks, closedTasks, today]);
  // Puts tasks without a time (and your Inbox) into the free gaps of the chosen day.
  function startPlanDay() {
    const dayRows = journal.checkIns(day);
    const untimed = dayRows
      .filter((row) => isTask(row) && !row.time && row.status === "Pending")
      .map((row) => journal.current.find((item) => item.id === row.id))
      .filter((item): item is Habit => Boolean(item));
    const items = [...untimed, ...inbox.filter((item) => !untimed.some((u) => u.id === item.id))];
    if (!items.length) {
      setToast("Nothing to plan. Tasks without a time, and your Inbox, are placed here.");
      return;
    }
    const result = planDay(dayRows, items, { from: day === today ? minutes(indiaTime(now)) : undefined });
    setPlanAsk({ day, slots: result.placed, left: result.left });
  }
  async function applyPlanDay() {
    const ask = planAsk;
    if (!ask || busy) return;
    const changes = ask.slots.flatMap((slot) => {
      const plan = journal.current.find((item) => item.id === slot.id);
      return plan ? [planChange({ ...plan, time: slot.time, ...(isInboxTask(plan) ? { start: ask.day } : {}) })] : [];
    });
    for (let i = 0; i < changes.length; i += 8) if (!(await save(changes.slice(i, i + 8)))) return;
    setPlanAsk(null);
    if (changes.length) setToast("Planned " + changes.length + (changes.length === 1 ? " task" : " tasks") + " for " + displayDay(ask.day, { weekday: "short", day: "numeric", month: "short" }));
  }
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
  const finishFocus = useCallback((label: string, minutes: number) => {
    if (!minutes) {
      setToast("Break over. Ready for the next focus session?");
      return;
    }
    setFocusToday((total) => total + minutes);
    setToast("Focus session done" + (label ? " · " + label : "") + " · " + minutes + " min");
  }, []);
  async function toggleStep(row: Row, index: number) {
    const plan = journal.current.find((item) => item.id === row.id);
    if (busy || !plan?.steps?.[index]) return;
    const steps = plan.steps.map((step, i) => (i === index ? { ...step, done: !step.done } : step));
    await save([planChange({ ...plan, steps })]);
  }
  async function moveCard(row: Row, to: BoardColumn) {
    if (busy) return;
    const plan = journal.current.find((item) => item.id === row.id);
    if (!plan) return;
    if (to === "done") {
      if (row.status !== "Done") await mark(row, "Done");
      return;
    }
    if (row.status === "Done" && !(await mark(row, "Pending"))) return;
    if (Boolean(plan.doing) === (to === "doing")) return;
    await save([planChange({ ...plan, doing: to === "doing" ? true : undefined })]);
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
  // Everything written in the learning log over the last year, newest first, grouped by topic.
  const journalTopics = useMemo(() => {
    if (view !== "Journal") return [];
    const topics = new Map<string, Row[]>();
    for (const row of readRows(moveDay(today, -365), today)) {
      if (row.status !== "Done" || !(row.note?.trim() || row.nextStep || row.rating)) continue;
      topics.set(row.id, [...(topics.get(row.id) ?? []), row]);
    }
    return [...topics.values()];
  }, [view, readRows, today]);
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
    setReviewingQuickAdd(false);
    setDraft({ ...blank(day), ...h });
  };
  const edit = (h: Habit) => {
    setEditing(true);
    setDraftGoal(null);
    setReviewingQuickAdd(false);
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
      setChatHelp("");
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
      setToast(draftGoal ? `Added to your ${draftGoal} goal` : isInboxTask(draft) ? "Saved to Inbox" : editing ? (task ? "Task updated" : "Habit updated") : "Added to your planner");
      if (reviewingQuickAdd) setQuickText("");
      if (isInboxTask(draft)) {
        setView("Inbox");
      } else if (task && reviewingQuickAdd) {
        setDay(draft.start);
        setView(view === "Calendar" ? "Calendar" : "Scheduled");
      } else if (!editing && tab === "Planner" && view !== "Scheduled" && view !== "Calendar") {
        setView(task ? "Tasks" : "All habits");
      }
      if (turns.at(-1)?.reply.edit?.id === draft.id) finishReview();
      setDraft(null);
      setDraftGoal(null);
    }
  }
  async function captureTask(e: FormEvent) {
    e.preventDefault();
    if (!quickText.trim() || busy) return;
    const result = quickAddTask(quickText, indiaDay());
    if (result.error) {
      setQuickError(result.error);
      return;
    }
    if (result.task.start) {
      newDraft(result.task);
      setReviewingQuickAdd(true);
      return;
    }
    if (await save([planChange(result.task)])) {
      setQuickText((text) => text === quickText ? "" : text);
      setToast("Saved to Inbox");
    } else {
      setQuickError("Couldn’t save this task. Try again when your journal is connected.");
    }
  }
  function writeQuickTask(text: string) {
    setQuickText(text);
    setQuickError("");
  }
  function askPlanner(question: string) {
    if (!question.trim()) return;
    const reply = answerPlan(
      question,
      journal,
      day,
      new Date(),
      turns.at(-1)?.reply.followUp,
    );
    setTurns((old) => [...old.slice(-9), { question: question.trim(), reply }]);
    setPrompt("");
  }
  function finishReview() {
    setTurns((old) =>
      old.map((turn) => ({ ...turn, reply: { text: turn.reply.text } })),
    );
  }
  async function send(e: FormEvent) {
    e.preventDefault();
    const s = message.trim();
    if (!s) return;
    const previousDay = /\b(yesterday|previous day)\b/i.test(s);
    const targetDay = previousDay ? moveDay(today, -1) : day;
    const possible = (
      previousDay ? journal.rows(targetDay) : journal.checkIns(targetDay)
    ).filter((row) => reminderDay(row) <= today);
    const defaultStatus = /\b(skip(?:ped)?|missed|couldn.t|didn.t)\b/i.test(s)
      ? "Skipped"
      : /\b(undo|reopen|pending)\b/i.test(s)
        ? "Pending"
        : /\b(done|completed|finished|did|took|taken|walked|read|drank|wrote|practised|practiced|studied)\b/i.test(
              s,
            )
          ? "Done"
          : "";
    if (!defaultStatus && !possible.some((r) => customCheckInStatus(r, s))) {
      setChatHelp(
        "Try “Finished my walk” or “Skipped reading yesterday”. You can also tap the buttons on a check-in.",
      );
      return;
    }
    const stop = new Set([
      "with",
      "pages",
      "today",
      "yesterday",
      "minutes",
      "done",
      "the",
      "for",
      "and",
      "had",
      "was",
      "just",
      "completed",
      "finished",
      "skipped",
      "watched",
      "missed",
      "did",
      "task",
      "habit",
      "mark",
      "my",
      "as",
      "not",
      "undo",
      "pending",
      "reopen",
      "one",
      "didnt",
    ]);
    const tokens = (v: string) =>
      v
        .toLowerCase()
        .replace(/reading/g, "read")
        .replace(/walking|walked/g, "walk")
        .replace(/drank|drinking/g, "drink")
        .replace(/wrote|writing/g, "write")
        .replace(/studied|studying/g, "study")
        .replace(/journal(?:ing|ling)/g, "journal")
        .split(/[^a-z0-9]+/)
        .filter((t) => t.length > 1 && !stop.has(t));
    const terms = tokens(s);
    const requestedTime = messageTime(s);
    const ranks = possible
      .map((row) => ({
        r: row,
        status: customCheckInStatus(row, s) || defaultStatus,
      }))
      .filter(
        ({ r, status }) =>
          status &&
          (r.rolling && status === "Done"
            ? r.next
            : r.reviewPreviousDay ||
              !requestedTime ||
              r.time === requestedTime),
      )
      .map((candidate) => ({
        ...candidate,
        n: tokens(candidate.r.title).filter((t) => terms.includes(t)).length,
      }))
      .sort((a, b) => b.n - a.n);
    const chosen =
      ranks.length === 1 && (ranks[0].n || !terms.length)
        ? ranks[0]
        : ranks[0]?.n && ranks[0].n > (ranks[1]?.n || 0)
          ? ranks[0]
          : null;
    if (!chosen) {
      setChatHelp(
        "Which check-in did you mean? Include its name and time, for example “Finished my walk at 10 am”, or tap its button.",
      );
      return;
    }
    const { r: pick, status } = chosen;
    if ((pick.rolling || pick.goal) && status === "Done") {
      setRecordError("");
      setRecord({
        r: pick,
        time:
          requestedTime || (targetDay === indiaDay() ? indiaTime() : pick.time),
        note: s,
        amount: pick.measurement ? String(pick.measurement.value) : "",
        unit: pick.goal?.unit,
      });
      return;
    }
    if (await mark(pick, status, s)) {
      setMessage("");
      setDay(reminderDay(pick));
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
    if (params.get("view") === "chat" || location.hash === "#check-ins")
      requestAnimationFrame(() =>
        document.getElementById("check-ins")?.scrollIntoView(),
      );
    // Old links and bookmarks ended in ?view=habits, which forced the list. The Planner opens on Calendar.
    if (params.get("view") === "habits") window.history.replaceState(null, "", location.pathname + location.hash);
    // Reads browser-only state after hydration, so the server render stays identical.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (params.get("view") === "tasks") setView("Tasks");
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
    setTab(n);
    setDay(today);
    setChatHelp("");
  };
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
      <header>
        <div className="headwrap">
          <button className="brand" onClick={() => nav("Planner")}>
            <img src="/favicon.svg" alt="" />
            Habit Grove
          </button>
          <nav aria-label="Main views">
            {tabs.map(({ name, icon: I }) => (
              <button
                key={name}
                data-view={name}
                aria-label={name}
                aria-current={tab === name ? "page" : undefined}
                className={tab === name ? "active" : ""}
                onClick={() => nav(name)}
              >
                <I size={17} />
                <span>{name}</span>
              </button>
            ))}
          </nav>
          <div className="header-tools">
            <button aria-label="Journal access" onClick={() => setAccess(true)}>
              <KeyRound size={15} />
              <span className="desktop-label">Journal access</span>
              <span className="phone-label">Journal</span>
            </button>
            <button
              aria-label={available ? "Update available" : "App updates"}
              onClick={() => {
                setUpdates(true);
                checkUpdate();
              }}
            >
              <RefreshCw size={15} />
              <span className="desktop-label">
                {available ? "Update available" : "App updates"}
              </span>
              <span className="phone-label">
                {available ? "Update" : "Updates"}
              </span>
            </button>
            <button
              aria-current={tab === "Knowledge Book" ? "page" : undefined}
              onClick={() => nav("Knowledge Book")}
            >
              <BookOpen size={15} />
              <span>Guide</span>
            </button>
          </div>
        </div>
      </header>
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
        {tab === "Goal Map" && <div className="page-head grove-heading">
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
        {tab === "Planner" && (
          <>
            <div className="planner-top">
              <form className="quick-add card" data-expanded={Boolean(quickText.trim())} onSubmit={captureTask}>
                <div className="row">
                  <label htmlFor="quick-task">Quick add task</label>
                  <a className="quick-inbox" href="#habit-schedule" onClick={() => setView("Inbox")}>
                    <Inbox size={15} aria-hidden="true" /> Inbox ({inbox.length})
                  </a>
                </div>
                <div className="quick-add-controls">
                  <input
                    id="quick-task"
                    aria-describedby="quick-task-hint"
                    placeholder="e.g. Renew insurance Friday at 6 PM"
                    value={quickText}
                    maxLength={1300}
                    onChange={(e) => writeQuickTask(e.target.value)}
                  />
                  <MicButton onText={writeQuickTask} notice={setToast} />
                  <button className="primary" disabled={busy || !quickText.trim()}>
                    Add task
                  </button>
                </div>
                <small id="quick-task-hint">No date? Save to Inbox. Add details with “note: …”.</small>
                {quickError && <p className="quick-error" role="alert">{quickError}</p>}
              </form>
              <button
                type="button"
                className="primary small quick-new"
                disabled={busy}
                onClick={() => newDraft(
                  view === "Inbox" ? { repeat: "Once", start: "" } :
                  view === "Tasks" ? { repeat: "Once" } : undefined,
                )}
              >
                <Plus size={16} aria-hidden="true" /> Add habit or task
              </button>
            </div>
            {upNext && (
              <section className="up-next" aria-label="Up next">
                <TimelineBadge row={upNext} />
                <div className="up-next-details">
                  <h2>Up next</h2>
                  <b>{upNext.title}</b>
                  <small>
                    {displayTime(upNext.time)} · {isTask(upNext) ? "Task" : "Habit"}
                    {isOverdue(upNext, now) && " · Overdue"}
                    {upNext.reviewPreviousDay && " · For " + displayDay(upNext.day, { month: "short", day: "numeric" })}
                  </small>
                </div>
                {timeline?.ready && (
                  upNext.checkInStyle === "watched-missed" ? (
                    <CheckInButtons row={upNext} disabled={busy} onMark={mark} />
                  ) : (
                    <button
                      type="button"
                      className="primary"
                      aria-label={"Mark " + upNext.title + " done"}
                      disabled={busy}
                      onClick={() => mark(upNext, "Done")}
                    >
                      <Check size={15} aria-hidden="true" /> Done
                    </button>
                  )
                )}
              </section>
            )}
            {day === today && (
              <GoalCounters
                rows={journal.checkIns(today).filter((row) =>
                  row.goal?.period === "Day" && !row.rolling && !isStepUnit(row.goal.unit) && !row.outsideDay)}
                busy={busy}
                onAdjust={(row, delta) => void adjustCounter(row, delta)}
              />
            )}
            {planner && (
              <section className="suggest-bar" aria-label="This week and suggestions">
                <div className="week-ring">
                  <ProgressRing
                    percent={planner.week.total ? (planner.week.done * 100) / planner.week.total : 0}
                    label={"This week " + planner.week.done + " of " + planner.week.total + " check-ins done"}
                  />
                  <div>
                    <b>This week</b>
                    <small>{planner.week.done} of {planner.week.total} check-ins</small>
                  </div>
                </div>
                <div className="suggestions">
                  {overdueTasks.length > 0 && (
                    <button type="button" className="secondary" disabled={busy} onClick={() => void moveOverdue()}>
                      Move {overdueTasks.length} overdue {overdueTasks.length === 1 ? "task" : "tasks"} to tomorrow
                    </button>
                  )}
                  {day >= today && (inbox.length > 0 || journal.checkIns(day).some((row) => isTask(row) && !row.time && row.status === "Pending")) && (
                    <button type="button" className="secondary" disabled={busy} onClick={() => { setView("Calendar"); startPlanDay(); }}>
                      Plan my day
                    </button>
                  )}
                  {planner.atRisk && (
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => {
                        const risk = planner.atRisk!;
                        setDay(today);
                        setCalendarOpen(`${risk.id}|${today}|`);
                      }}
                    >
                      Keep your {planner.atRisk.current}-day streak: {planner.atRisk.title}
                    </button>
                  )}
                </div>
              </section>
            )}
            <FocusTimer request={focusRequest} onFinish={finishFocus} />
            {focusToday > 0 && <small className="focus-total">Focused today: {focusToday} min</small>}
            <div className="planner-summary" aria-label="Daily progress">
              <span className="planner-completion">
                {day === today && (
                  <span className="completion-leaf" aria-hidden="true">
                    <Leaf size={21} />
                    <span className="completion-leaf-fill"
                      style={{ clipPath: `inset(${scheduled.length ? 100 * (1 - done / scheduled.length) : 100}% 0 0)` }}>
                      <Leaf size={21} />
                    </span>
                  </span>
                )}
                <span><strong>{done} / {scheduled.length}</strong> completed</span>
                <span className="grove-progress-track" aria-hidden="true">
                  <span style={{ width: `${scheduled.length ? Math.min(100, Math.round(done * 100 / scheduled.length)) : 0}%` }} />
                </span>
              </span>
              <a className={overdue ? "overdue-shortcut" : "desktop-label"} href="#check-ins">
                <MessageCircle size={16} aria-hidden="true" />
                {overdue ? `${overdue} overdue` : "Check-ins"}
              </a>
              <a className="phone-label" href="#habit-schedule">
                Go to schedule
              </a>
            </div>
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
                  {(view === "Scheduled" || view === "Calendar") && weekControls}
                </div>
                <div
                  className="phone-list-switch"
                  role="group"
                  aria-label="Planner list"
                >
                  {plannerViews.map((mode) => (
                    <button
                      key={mode}
                      aria-pressed={view === mode}
                      onClick={() => setView(mode)}
                    >
                      {mode}
                    </button>
                  ))}
                </div>
                {(view === "Scheduled" || (view === "Calendar" && calendarMode === "Day")) && week}
                <div className="row listhead">
                  <h3>
                    {view === "Calendar" && calendarMode !== "Day"
                      ? calendarRange
                      : view !== "Scheduled" && view !== "Calendar"
                      ? view
                      : day === today
                        ? "Today’s schedule"
                        : displayDay(day, {
                            weekday: "long",
                            month: "short",
                            day: "numeric",
                          })}
                  </h3>
                  <select
                    aria-label="Planner list"
                    value={view}
                    onChange={(e) => setView(e.target.value as PlannerView)}
                  >
                    {plannerViews.map((mode) => <option key={mode}>{mode}</option>)}
                  </select>
                </div>
                {view === "Calendar" ? (
                  <>
                    {day >= today && (
                      <button type="button" className="secondary plan-day" disabled={busy} onClick={startPlanDay}>
                        <Sparkles size={15} aria-hidden="true" /> Plan my day
                      </button>
                    )}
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
                  </>
                ) : view === "Timeline" ? (
                  weekGrid && (
                    <TimelineView
                      weeks={weekGrid.weeks}
                      today={today}
                      items={weekGrid.items}
                      onPrev={() => setTimelineShift((n) => n - 4)}
                      onNext={() => setTimelineShift((n) => n + 4)}
                      onThisWeek={() => setTimelineShift(0)}
                    />
                  )
                ) : view === "Board" ? (
                  <BoardView
                    cards={boardCards}
                    today={today}
                    busy={busy}
                    onMove={(row, to) => void moveCard(row, to)}
                    onToggleStep={(row, index) => void toggleStep(row, index)}
                    onOpen={(row) => setCalendarOpen(`${row.id}|${row.day}|${row.slot}`)}
                  />
                ) : view === "Journal" ? (
                  journalTopics.length ? (
                    <div className="journal-projects">
                      <label className="journal-filter">
                        Topic{" "}
                        <select value={journalTopic} onChange={(e) => setJournalTopic(e.target.value)}>
                          <option value="">All topics</option>
                          {journalTopics.map((entries) => (
                            <option key={entries[0].id} value={entries[0].id}>{entries[0].title}</option>
                          ))}
                        </select>
                      </label>
                      {journalTopics
                        .filter((entries) => !journalTopic || entries[0].id === journalTopic)
                        .map((entries) => (
                          <section className="journal-project" key={entries[0].id} data-category={entries[0].category}>
                            <h3>{entries[0].title}</h3>
                            <small>
                              {entries.length} {entries.length === 1 ? "entry" : "entries"} · since{" "}
                              {displayDay(entries[entries.length - 1].day, { day: "numeric", month: "short", year: "numeric" })}
                            </small>
                            <RatingChart entries={entries} />
                            <ol className="journal-timeline">
                              {entries.map((entry) => (
                                <li key={entry.day + entry.slot}>
                                  <time dateTime={entry.day}>
                                    {displayDay(entry.day, { weekday: "short", day: "numeric", month: "short" })}
                                  </time>
                                  {entry.rating && (
                                    <span className="journal-rating" title={entry.rating + " of 5"}>
                                      {"★".repeat(entry.rating) + "☆".repeat(5 - entry.rating)}
                                    </span>
                                  )}
                                  {entry.note?.trim() && <p>{entry.note}</p>}
                                  {entry.nextStep && <p className="journal-next"><b>Next:</b> {entry.nextStep}</p>}
                                </li>
                              ))}
                            </ol>
                          </section>
                        ))}
                    </div>
                  ) : (
                    <p className="empty">
                      Nothing in your journal yet. When you mark a Learning task done, write what you learned and your next
                      small step, and the story of each topic builds up here.
                    </p>
                  )
                ) : view === "Scheduled" ? (
                  rows.length ? (
                    timeline ? (
                      <div className="today-timeline">
                        {timeline.groups.map((group) => (
                          <section className="timeline-group" aria-label={group.title} key={group.title}>
                            <h4>{group.title}</h4>
                            {group.rows.map((row) => renderScheduledRow(row, false, true))}
                          </section>
                        ))}
                        {([
                          ["Outside today", timeline.outsideToday],
                          ["Skipped", timeline.skipped],
                          ["Completed", timeline.completed],
                        ] as const).map(([title, items]) => items.length > 0 && (
                          <details className="timeline-results" key={title}>
                            <summary>{title} <span>{items.length}</span></summary>
                            {items.map((row) => renderScheduledRow(row, false, true))}
                          </details>
                        ))}
                      </div>
                    ) : rows.map((row) => renderScheduledRow(row))
                  ) : (
                    <div className="empty">
                      <span className="empty-icon">
                        <Sprout />
                      </span>
                      <p>
                        {state === "Connecting"
                          ? "Loading your journal…"
                          : `Nothing scheduled for ${day === today ? "today" : "this day"}.`}
                      </p>
                      {state === "Cloud synced" &&
                        (journal.current.some((h) => !h.archived) ? (
                          <button
                            className="linkbtn"
                            onClick={() => setView(savedPlansView)}
                          >
                            {savedPlansView === "All habits" ? "See all saved habits" : `See ${savedPlansView}`}
                          </button>
                        ) : (
                          <button
                            className="linkbtn"
                            onClick={() => setAccess(true)}
                          >
                            Open a journal from another device
                          </button>
                        ))}
                    </div>
                  )
                ) : view === "Tasks" ? (
                  <>
                    {openTasks.length > 0 ? (
                      openTasks.map((row) => renderScheduledRow(row, true))
                    ) : (
                      <p className="empty">{state === "Connecting" ? "Loading your journal…" : "No open tasks."}</p>
                    )}
                    {closedTasks.length > 0 && (
                      <details className="closed-tasks">
                        <summary>Closed tasks ({closedTasks.length})</summary>
                        {closedTasks.map((row) => renderScheduledRow(row, true))}
                      </details>
                    )}
                  </>
                ) : view === "Inbox" ? (
                  inbox.length ? inbox.map((task) => (
                    <div className="habitrow inbox-row" key={task.id}>
                      <Badge cat={task.category} />
                      <div className="stretch">
                        <b>{task.title}</b>
                        {task.planNote && <small className="plan-note">{task.planNote}</small>}
                      </div>
                      <button
                        className="secondary inbox-schedule"
                        aria-label={"Schedule " + task.title}
                        onClick={() => edit(task)}
                      >
                        <CalendarPlus size={15} aria-hidden="true" /> Schedule
                      </button>
                    </div>
                  )) : (
                    <p className="empty">{state === "Connecting" ? "Loading your journal…" : "No undated tasks in your Inbox."}</p>
                  )
                ) : savedHabits.length ? (
                  savedHabits.map((h) => (
                      <button
                        className="habitrow wide"
                        key={h.id}
                        onClick={() => edit(h)}
                      >
                        <Badge cat={h.category} />
                        <div className="stretch">
                          <b>{h.title}</b>
                          <small>
                            {h.repeat} ·{" "}
                            {h.inDay
                              ? "Every " + h.inDay.hours + " hours from "
                              : ""}
                            {displayTime(h.time)}
                            {h.reviewPreviousDay && " · Reviews previous day"}
                          </small>
                          {h.planNote && <small className="plan-note">{h.planNote}</small>}
                        </div>
                        <SquarePen size={17} />
                      </button>
                    ))
                ) : (
                  <div className="empty">
                    {state === "Connecting" ? (
                      <p>Loading your journal…</p>
                    ) : (
                      state === "Cloud synced" &&
                      (events.length ? (
                        <>
                          <p>There are no active habits in this journal.</p>
                          <button
                            className="linkbtn"
                            onClick={() => {
                              nav("Analytics");
                              setPeriod("all");
                            }}
                          >
                            See activity history
                          </button>
                        </>
                      ) : (
                        <>
                          <p>This journal has no saved habits.</p>
                          <button
                            className="linkbtn"
                            onClick={() => setAccess(true)}
                          >
                            Open another journal
                          </button>
                        </>
                      ))
                    )}
                  </div>
                )}
              </section>
              <aside className="planner-side">
                <CheckInFeed
                  day={day}
                  today={today}
                  pending={pendingCheckIns}
                  recorded={recordedCheckIns}
                  events={events}
                  busy={busy}
                  onMark={mark}
                  onEdit={openPlanActions}
                >
                  <form className="chatcompose" onSubmit={send}>
                    <input
                      aria-label="Check-in message"
                      placeholder="e.g. Finished my walk"
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                      maxLength={1000}
                      disabled={day > today}
                    />
                    <MicButton onText={setMessage} notice={setToast} />
                    <button
                      className="send"
                      disabled={!message.trim() || busy || day > today}
                      aria-label="Send check-in"
                    >
                      <Send size={18} />
                    </button>
                  </form>
                  {chatHelp && (
                    <p className="check-in-feedback" role="status">
                      {chatHelp}
                    </p>
                  )}
                </CheckInFeed>
                <details className="card assistant">
                  <summary className="assistant-head">
                    <span className="spark">
                      <Sparkles size={20} />
                    </span>
                    <strong>Planning assistant</strong>
                    <ChevronRight size={16} className="assistant-chevron" />
                  </summary>
                  <div className="planner-prompts">
                    {[
                      "What’s next?",
                      "What’s overdue?",
                      "Show my progress this week",
                    ].map((question) => (
                      <button
                        key={question}
                        disabled={state === "Connecting"}
                        onClick={() => askPlanner(question)}
                      >
                        {question}
                      </button>
                    ))}
                  </div>
                  {turns.length > 0 && (
                    <div className="planner-dialogue" aria-live="polite">
                      {turns.map(({ question, reply }, i) => (
                        <div key={i}>
                          <p className="planner-question">{question}</p>
                          <p className="planner-answer">{reply.text}</p>
                          {i === turns.length - 1 && reply.edit && (
                            <button
                              className="secondary small"
                              onClick={() => edit(reply.edit!)}
                            >
                              Review change
                            </button>
                          )}
                          {i === turns.length - 1 && reply.create && (
                            <button
                              className="secondary small"
                              onClick={() => setProposals(reply.create!)}
                            >
                              Review suggested plan
                            </button>
                          )}
                        </div>
                      ))}
                      <span ref={plannerEnd} />
                    </div>
                  )}
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      askPlanner(prompt);
                    }}
                  >
                    <textarea
                      aria-label="Describe your plan"
                      value={prompt}
                      maxLength={1000}
                      onChange={(e) => setPrompt(e.target.value)}
                      placeholder="Ask about a habit or describe a plan…"
                    />
                    <div className="composer-bar">
                      <MicButton onText={setPrompt} notice={setToast} />
                      <button
                        className="primary small"
                        disabled={!prompt.trim() || state === "Connecting"}
                      >
                        Send <Send size={14} />
                      </button>
                    </div>
                  </form>
                </details>
              </aside>
            </div>
          </>
        )}
        {tab === "Knowledge Book" && <KnowledgeBook habits={journal.current} />}
        {tab === "Goal Map" && (
          <GoalMap goals={goalMap} counts={goalCounts} plans={journal.current} today={today} busy={busy}
            onSave={(change, planId) => save([goalMapChange(change, planId)])}
            onCreate={(area, task) => newDraft({
              repeat: task ? "Once" : "Daily",
              start: today >= goalMapStart ? today : goalMapStart,
            }, area)} />
        )}
        {tab === "Analytics" && (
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
              onHealthRead={(changes) => save(changes)}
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
            {calendarRow.status === "Pending" && (
              <button
                className="secondary"
                onClick={() => {
                  setFocusRequest({ label: calendarRow.title, nonce: Date.now() });
                  setCalendarOpen(null);
                }}
              >
                Focus 25 min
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
                  Install Habit Grove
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
                if (record.note && record.r.status !== "Done") setMessage("");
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
      {planAsk && (
        <Modal title="Plan my day" close={() => setPlanAsk(null)}>
          {planAsk.slots.length ? (
            <>
              <p>These fit the free gaps on {displayDay(planAsk.day, { weekday: "long", day: "numeric", month: "long" })}. Blocks already planned stay where they are.</p>
              <ul className="plan-preview">
                {planAsk.slots.map((slot) => (
                  <li key={slot.id}><b>{displayTime(slot.time)}</b> {slot.title} <small>{durationLabel(slot.duration)}</small></li>
                ))}
              </ul>
            </>
          ) : (
            <p>There is no free gap left today between 8 AM and 9 PM.</p>
          )}
          {planAsk.left.length > 0 && <p className="empty">No room for: {planAsk.left.join(", ")}.</p>}
          <div className="row">
            {planAsk.slots.length > 0 && (
              <button type="button" className="primary" disabled={busy} onClick={() => void applyPlanDay()}>Apply plan</button>
            )}
            <button type="button" className="secondary" onClick={() => setPlanAsk(null)}>Cancel</button>
          </div>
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
          title={draftGoal ? `Add action for ${draftGoal}` : reviewingQuickAdd ? "Review task" : editing ? (isTask(draft) ? "Edit task" : "Edit habit") : "Add to planner"}
          close={() => setDraft(null)}
        >
          <form className="plan-form" onSubmit={submitDraft}>
            {draftGoal && error && <p role="alert">{error}</p>}
            <Fields
              h={draft}
              change={setDraft}
              editing={editing}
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
                {busy ? "Saving…" : draftAllowsInbox && isInboxTask(draft) ? "Save to Inbox" : isTask(draft) ? "Save task" : "Save habit"}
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
      {proposals.length > 0 && (
        <Modal title="Review your plan" close={() => setProposals([])}>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (proposals.some((h) => !validHabitDetails(h)))
                return;
              if (await save(proposals.map((proposal) => planChange(proposal)))) {
                setProposals([]);
                setPrompt("");
                finishReview();
                setToast("Plan added to your planner");
              }
            }}
          >
            {proposals.map((h, i) => (
              <Fields
                key={h.id}
                h={h}
                change={(v) =>
                  setProposals((old) => old.map((o, k) => (k === i ? v : o)))
                }
              />
            ))}
            <button
              className="primary"
              disabled={
                busy ||
                proposals.some((h) => !validHabitDetails(h))
              }
            >
              Add{" "}
              {proposals.length === 1 ? (isTask(proposals[0]) ? "task" : "habit") : proposals.length + " items"}
            </button>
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
                for (const key of keys) {
                  sounded.current.delete(key);
                  notified.current.delete(key);
                }
                setDismissed((old) => old.filter((key) => !keys.includes(key)));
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
