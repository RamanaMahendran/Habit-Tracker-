"use client";
import {
  useState,
  useEffect,
  useRef,
} from "react";
import {
  HeartPulse,
  ListTodo,
  Repeat2,
  Footprints,
  BookOpen,
  Flower2,
  Briefcase,
  Leaf,
  Clock,
  X,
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
  indiaDay,
  moveDay,
  displayDay,
  displayTime,
  dateObj,
  DEFAULT_DURATION,
  wantsLog,
  durationChoices,
  durationLabel,
  STEP_LIMIT,
  stepsFromText,
  type Row,
  type Habit,
  nextFollowUp,
  daysBetween,
} from "@/lib/habits";
import {
} from "@/lib/productivity";
import { classification, topics } from "@/lib/categories";
import { slotTimes } from "@/lib/interval";
import {
} from "@/components/reminder-sound";


// The form for adding or editing a reminder, goal, learning item or follow-up, and its dialog.
const icons: Record<string, typeof Leaf> = {
  Health: HeartPulse,
  Routines: Clock,
  Wellness: Footprints,
  Learning: BookOpen,
  Mindfulness: Flower2,
  Work: Briefcase,
  Personal: Leaf,
};
export function Badge({ cat }: { cat: string }) {
  const Icon = icons[cat] || Leaf;
  return (
    <span className="badge" data-category={cat} aria-hidden="true">
      <Icon size={21} />
    </span>
  );
}
export function TimelineBadge({ row }: { row: Row }) {
  const task = isTask(row);
  const Icon = task ? ListTodo : Repeat2;
  return (
    <span className="timeline-badge" data-kind={task ? "task" : "habit"} aria-hidden="true">
      <Icon size={16} />
    </span>
  );
}
export function Modal({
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
export function Fields({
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
        <summary>More options</summary>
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
          <label className="interval-switch">
            <input
              type="checkbox"
              checked={wantsLog(h)}
              onChange={(e) => change({ ...h, journal: e.target.checked })}
            />
            Ask what I learned and my next step when I mark it done
          </label>
          <label className="interval-switch">
            <input
              type="checkbox"
              checked={isTracked(h)}
              onChange={(e) => change({ ...h, track: e.target.checked ? undefined : false })}
            />
            Count this in Analytics and streaks
          </label>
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
export function validHabitDetails(habit: Habit) {
  const interval = habit.dayInterval ?? 0;
  return Boolean(habit.title.trim() && (habit.start || isInboxTask(habit))) &&
    (habit.planNote?.length ?? 0) <= planNoteLimit &&
    slotTimes(habit.time, habit.inDay).length > 0 &&
    (habit.repeat !== "Every N days" || (Number.isInteger(interval) && interval >= 2 && interval <= 365)) &&
    (habit.repeat !== "Custom days" || Boolean(habit.weekdays?.length)) &&
    (!habit.goal || (validQuantity(habit.goal.target) && validUnit(habit.goal.unit)));
}
