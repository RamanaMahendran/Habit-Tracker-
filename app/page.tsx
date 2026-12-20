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
  Check,
  ChevronLeft,
  ChevronRight,
  Footprints,
  BookOpen,
  Flower2,
  Briefcase,
  Leaf,
  Bell,
  Clock,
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
  type Session,
  SESSION_LIMIT,
  FOLLOW_UP_LOG_LIMIT,
  nextFollowUp,
  daysBetween,
} from "@/lib/habits";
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
import { slotTimes } from "@/lib/interval";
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
import { RatingChart } from "@/components/rating-chart";
import { BoardView, type BoardColumn } from "@/components/board-view";
import { DayList } from "@/components/day-list";
import { TimelineView, type TimelineItem } from "@/components/timeline-view";
import { BottomBar, GroveSidebar } from "@/components/grove-sidebar";
import { TodayView, type FollowUpSummary, type GoalProgress } from "@/components/today-view";
import { FollowUps, type FollowUpItem } from "@/components/follow-ups";
import { ItemDetail, kindOf } from "@/components/item-detail";
import { SoundSettings } from "@/components/reminder-sound";
import { type PlanSlot } from "@/lib/plan-day";
import type { Reply } from "@/lib/planning-assistant";
import { habitStreaks, weekStart, weekTotals } from "@/lib/streaks";

type CalendarMode = "Day" | "Week" | "Month" | "Agenda";
const calendarModes: CalendarMode[] = ["Day", "Week", "Month", "Agenda"];
type PlannerView = "Calendar" | "Board" | "Timeline" | "Scheduled" | "All habits" | "Tasks" | "Inbox" | "Journal";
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
  typeChosen = false,
  allowInbox = false,
}: {
  h: Habit;
  change: (h: Habit) => void;
  editing?: boolean;
  /** Add already asked for a reminder, goal, learning or follow-up. */
  typeChosen?: boolean;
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
      {!editing && !typeChosen && (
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
        Name
        <input
          autoFocus
          required
          maxLength={160}
          value={h.title}
          placeholder={task ? "e.g. Insurance claim" : "e.g. BP medicine"}
          onChange={(e) => change({ ...h, title: e.target.value })}
        />
      </label>
      {task && (() => {
        // A follow-up can come round again, counted from the last time, like a hospital visit.
        const every = h.followUp?.every;
        const last = h.followUp?.log?.map((entry) => entry.day).sort().at(-1) ?? "";
        const today = indiaDay();
        const setEvery = (next: typeof every) => {
          const followUp = { ...h.followUp, every: next };
          if (!next) delete followUp.every;
          change({ ...h, followUp, ...(next && last ? { start: nextFollowUp(last, next) } : {}) });
        };
        return (
          <div className="followup-fields">
            <div className="pair">
              <label>
                Repeats
                <select value={every ? every.unit : "once"} onChange={(e) => {
                  const unit = e.target.value;
                  setEvery(unit === "once" ? undefined : { n: every?.n ?? (unit === "month" ? 3 : 1), unit: unit as "day" | "week" | "month" });
                }}>
                  <option value="once">Once</option>
                  <option value="day">Every few days</option>
                  <option value="week">Every few weeks</option>
                  <option value="month">Every few months</option>
                </select>
              </label>
              {every && (
                <label>
                  Every how many {every.unit}s?
                  <input type="number" min={1} max={36} required value={every.n}
                    onChange={(e) => setEvery({ ...every, n: Math.max(1, Math.min(36, Math.round(Number(e.target.value) || 1))) })} />
                </label>
              )}
            </div>
            {every && (
              <label>
                Last time (optional)
                <input type="date" max={today} value={last} onChange={(e) => {
                  const day = e.target.value;
                  const log = day ? [...(h.followUp?.log ?? []).filter((entry) => entry.day !== last), { day }] : (h.followUp?.log ?? []).filter((entry) => entry.day !== last);
                  change({ ...h, followUp: { ...h.followUp, log }, ...(day ? { start: nextFollowUp(day, every) } : {}) });
                }} />
              </label>
            )}
            {every && last && h.start && (
              <p className="interval-preview">
                {daysBetween(last, today)} days since the last time · next on {displayDay(h.start, { day: "numeric", month: "short", year: "numeric" })}
                {h.start >= today ? ", in " + daysBetween(today, h.start) + " days" : ", overdue by " + daysBetween(h.start, today) + " days"}
              </p>
            )}
          </div>
        );
      })()}
      {!task && wantsLog(h) && (
        <div className="pair">
          <label>
            Practise, minutes a day
            <input type="number" min={0} max={600} value={h.practise ?? ""} placeholder="0"
              onChange={(e) => change({ ...h, practise: Math.max(0, Math.min(600, Math.round(Number(e.target.value) || 0))) || undefined })} />
          </label>
          <label>
            A practice note covers (optional)
            <input maxLength={120} value={h.prompt ?? ""} placeholder="e.g. entry, exit, why, lesson"
              onChange={(e) => change({ ...h, prompt: e.target.value || undefined })} />
          </label>
        </div>
      )}
      <div className="pair">
        <label>
          {task ? (h.followUp?.every ? "Next time" : "Follow up on") : h.reviewPreviousDay ? "First day to track" : "Start date"}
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
  const savedHabits = useMemo(
    () => journal.current.filter((item) => !item.archived && !isTask(item)),
    [journal],
  );
  const tasks = useMemo(() => journal.taskRows(), [journal]);
  const inbox = journal.current.filter((item) => !item.archived && isInboxTask(item)).reverse();
  const openTasks = tasks.filter((row) => row.status === "Pending");
  const closedTasks = tasks.filter((row) => row.status !== "Pending").reverse();
  const savedPlansView = savedHabits.length ? "All habits" : tasks.length ? "Tasks" : "Inbox";
  const [tab, setTab] = useState("Today"),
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
    [turns, setTurns] = useState<{ question: string; reply: Reply }[]>([]),
    [proposals, setProposals] = useState<Habit[]>([]),
    [toast, setToast] = useState(""),
    [undo, setUndo] = useState<{ message: string; run: () => Promise<boolean> } | null>(null),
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
    rows = journal.checkIns(day);
  const todayProgress = useMemo(() => {
    const list = journal.checkIns(today).filter((r) => !r.outsideDay && isTracked(r));
    return { done: list.filter((r) => r.status === "Done").length, total: list.length };
  }, [journal, today]);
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
      return { value: steps, synced };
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
    () => (detail ? readRows(moveDay(today, -400), today).filter((row) => row.id === detail.id) : []),
    [detail, readRows, today],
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
      if (turns.at(-1)?.reply.edit?.id === draft.id) finishReview();
      setDraft(null);
      setDraftGoal(null);
    }
  }
  function finishReview() {
    setTurns((old) =>
      old.map((turn) => ({ ...turn, reply: { text: turn.reply.text } })),
    );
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
      <GroveSidebar
        tab={tab}
        followUps={followUpSummary.due}
        today={todayProgress}
        sync={{
          state,
          waiting: snapshot.pending.filter((item) => !item.error).length,
          failed: snapshot.pending.filter((item) => item.error).length,
        }}
        updateAvailable={Boolean(available)}
        onTab={nav}
        onAdd={() => setChooser(true)}
        onSound={() => setSoundOpen(true)}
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
                  {(view === "Scheduled" || view === "Calendar") && weekControls}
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
                </div>
                {view === "Calendar" ? (
                  <>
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
        {!detail && tab === "Knowledge Book" && <KnowledgeBook habits={journal.current} />}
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
      {proposals.length > 0 && (
        <Modal title="Review your plan" close={() => setProposals([])}>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (proposals.some((h) => !validHabitDetails(h)))
                return;
              if (await save(proposals.map((proposal) => planChange(proposal)))) {
                setProposals([]);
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
