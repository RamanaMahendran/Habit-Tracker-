import { checkInLabel } from "@/lib/check-in-labels";
import { useMemo, useRef } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import {
  hasMonthlyTrend,
  periods,
  shiftPeriod,
  trendBuckets,
  type ProgressPeriod,
} from "@/lib/progress-period";
import {
  displayDay,
  displayTime,
  dateObj,
  indiaDay,
  isOverdue,
  isTask,
  moveDay,
  reminderDay,
  type Row,
  type HabitGoal,
} from "@/lib/habits";
import { minutes } from "@/lib/interval";
import { categories, timeBand } from "@/lib/categories";
import type { AndroidBridge } from "@/lib/android-bridge";
import {
  isMinuteUnit,
  isWalkingHabit,
  DailyWalkingPerformance,
  useWalkingReport,
  walkingGoalProgress,
  WalkingPerformance,
} from "@/components/walking-performance";
import { PeriodComparison } from "@/components/progress-comparison";
import type { PeriodComparisonData } from "@/lib/progress-comparison";

const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function CompletionCalendar({
  start,
  period,
  today,
  trend,
  onSelect,
}: {
  start: string;
  period: "1 week" | "1 month";
  today: string;
  trend: ReturnType<typeof trendBuckets>;
  onSelect: (date: string) => void;
}) {
  const lastDay =
    period === "1 week"
      ? moveDay(start, 6)
      : moveDay(shiftPeriod(period, start, 1), -1);
  const firstColumn = ((dateObj(start).getUTCDay() + 6) % 7) + 1;
  const byDate = new Map(trend.map((bucket) => [bucket.day, bucket]));
  const dates = [];
  for (let date = start; date <= lastDay; date = moveDay(date, 1)) {
    dates.push(date);
  }

  return (
    <section
      className="completion-calendar"
      aria-label="Daily completion calendar"
    >
      <div className="completion-heading">
        <h3>Daily completion</h3>
        <span>Done / scheduled</span>
      </div>
      <div className="completion-grid">
        {weekdays.map((weekday) => (
          <span className="completion-weekday" key={weekday}>
            {weekday}
          </span>
        ))}
        {dates.map((date, index) => {
          const { done, total } = byDate.get(date) ?? { done: 0, total: 0 };
          const future = date > today;
          const status = !total
            ? "empty"
            : done === total
              ? "complete"
              : done
                ? "partial"
                : "pending";
          const label = displayDay(date, {
            weekday: "long",
            day: "numeric",
            month: "long",
            year: "numeric",
          });
          const detail = future
            ? "Future date"
            : total
              ? `${done} of ${total} completed`
              : "No check-ins scheduled";
          return (
            <button
              type="button"
              key={date}
              className={`completion-day completion-${status}`}
              style={index === 0 ? { gridColumnStart: firstColumn } : undefined}
              aria-label={`${label}. ${detail}.`}
              aria-current={date === today ? "date" : undefined}
              disabled={future}
              onClick={() => onSelect(date)}
            >
              <time dateTime={date}>{Number(date.slice(-2))}</time>
              <span>{total ? `${done}/${total}` : "—"}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

export function progressStatus(row: Row, now: Date, today: string) {
  if (row.status !== "Pending") return row.status;
  if (reminderDay(row) < today) return "Unrecorded";
  if (row.rolling && !row.next) return "Estimated";
  if (!row.time) return "Anytime";
  return isOverdue(row, now) ? "Overdue" : "Upcoming";
}

function DailyBreakdown({ rows, now, today }: { rows: Row[]; now: Date; today: string }) {
  return (
    <div className="daily-breakdown" aria-label="Daily completion by type">
      {["Habits", "Tasks"].map((type) => {
        const counts = new Map([
          ["Completed", 0], ["Skipped", 0], ["Overdue", 0],
          ["Upcoming", 0], ["Anytime", 0], ["Unrecorded", 0],
        ]);
        for (const row of rows) {
          if (isTask(row) !== (type === "Tasks")) continue;
          const status = progressStatus(row, now, today);
          const label = status === "Done" ? "Completed" : status === "Estimated" ? "Upcoming" : status;
          counts.set(label, (counts.get(label) ?? 0) + 1);
        }
        const visible = [...counts].filter(([, count]) => count > 0);
        return visible.length > 0 && (
          <section key={type} aria-label={type}>
            <h3>{type}</h3>
            <dl>
              {visible.map(([label, count]) => (
                <div key={label}><dt>{label}</dt><dd>{count}</dd></div>
              ))}
            </dl>
          </section>
        );
      })}
    </div>
  );
}
export function timingNote(r: Row) {
  if (r.status !== "Done" || !r.actualTime) return "";
  const recorded = "Recorded at " + displayTime(r.actualTime);
  if (!r.time) return recorded;
  const delta = minutes(r.actualTime) - minutes(r.time);
  return (
    recorded +
    " · " +
    (delta === 0
      ? "on time"
      : Math.abs(delta) +
        " min " +
        (delta > 0 ? "after" : "before") +
        " reminder")
  );
}

function DailyCheckIns({
  rows,
  now,
  today,
  android,
  showWalking = true,
}: {
  rows: Row[];
  now: Date;
  today: string;
  android?: AndroidBridge;
  showWalking?: boolean;
}) {
  const grouped = new Map<string, Row[]>();
  for (const row of rows) {
    const group = grouped.get(row.category);
    if (group) group.push(row);
    else grouped.set(row.category, [row]);
  }
  const categoryOrder = new Set<string>([...categories, ...grouped.keys()]);
  // The phone returns totals for a day. Show them once even if several walks
  // were checked off, so the same distance and calories aren't counted twice.
  const walkingByDay = new Map<string, Row>();
  for (const row of rows) {
    if (
      row.status === "Done" &&
      isWalkingHabit(row.title) &&
      !walkingByDay.has(row.day)
    ) {
      walkingByDay.set(row.day, row);
    }
  }
  return (
    <div className="day-categories">
      {[...categoryOrder].map((category) => {
        const checkIns = grouped.get(category);
        if (!checkIns) return null;
        const completed = checkIns.filter((row) => row.status === "Done").length;
        return (
          <section className="day-category" data-category={category} key={category}>
            <div className="day-category-heading">
              <h3>{category}</h3>
              <span>
                {completed} / {checkIns.length} completed
              </span>
            </div>
            <ol className="day-timeline">
              {checkIns.map((row) => {
                const status = progressStatus(row, now, today);
                return (
                  <li key={`${row.id}|${row.day}|${row.slot}`}>
                    <time>{displayTime(row.time)}</time>
                    <div>
                      <strong>{row.title}</strong>
                      {row.reviewPreviousDay && (
                        <small>
                          Check-in{" "}
                          {displayDay(reminderDay(row), {
                            month: "short",
                            day: "numeric",
                          })}
                        </small>
                      )}
                      {row.status === "Done" && row.actualTime && (
                        <small>{timingNote(row)}</small>
                      )}
                      {row.measurement && (
                        <small>{row.measurement.value.toLocaleString()} {row.measurement.unit} logged</small>
                      )}
                    </div>
                    <span className={"pill " + status.toLowerCase()}>
                      {checkInLabel(row, status)}
                    </span>
                    {showWalking && walkingByDay.get(row.day) === row && (
                      <DailyWalkingPerformance
                        key={row.day}
                        android={android}
                        date={row.day}
                      />
                    )}
                  </li>
                );
              })}
            </ol>
          </section>
        );
      })}
    </div>
  );
}

export function ProgressDashboard({
  period,
  onPeriod,
  start,
  end,
  day,
  onDay,
  rows,
  now,
  firstDay,
  comparison,
  compareByHabit,
  android,
  walkingSelected = false,
  goal,
}: {
  period: ProgressPeriod;
  onPeriod: (p: ProgressPeriod) => void;
  start: string;
  end: string;
  day: string;
  onDay: (d: string) => void;
  rows: Row[];
  now: Date;
  firstDay: string;
  comparison?: PeriodComparisonData;
  compareByHabit: boolean;
  android?: AndroidBridge;
  walkingSelected?: boolean;
  goal?: HabitGoal;
}) {
  const scheduled = useMemo(() => rows.filter((r) => !r.outsideDay), [rows]);
  const trend = useMemo(
    () => (period === "Day" ? [] : trendBuckets(start, end, period, scheduled)),
    [start, end, period, scheduled],
  );
  const done = scheduled.filter((r) => r.status === "Done").length;
  const walkingReport = useWalkingReport(walkingSelected ? android : undefined, start, end);
  const walkingGoal = walkingSelected && goal && isMinuteUnit(goal.unit)
    ? walkingGoalProgress(scheduled, walkingReport.report)
    : undefined;
  const tracked = goal ? scheduled.reduce((total, row) => {
    const amount = row.measurement;
    if (!amount) return total;
    return amount.unit.toLowerCase() === goal.unit.toLowerCase() ? total + amount.value : total;
  }, 0) : 0;
  const goalTotal = walkingGoal?.minutes ?? tracked;
  const matchingGoalPeriod = goal && {
    Day: "Day",
    Week: "1 week",
    Month: "1 month",
  }[goal.period] === period;
  const walkingDays = useMemo(
    () =>
      walkingSelected
        ? new Set(
            scheduled
              .filter((row) => row.status === "Done")
              .map((row) => row.day),
          )
        : undefined,
    [scheduled, walkingSelected],
  );
  const dayTab = useRef<HTMLButtonElement>(null);
  const monthPicker = period === "1 month" || period === "12 months";
  const showCalendar = period === "1 week" || period === "1 month";
  const today = indiaDay(now);
  const thisYear = Number(today.slice(0, 4));
  const selectedYear = Math.min(Number(day.slice(0, 4)), thisYear);
  const firstYear = Math.min(Number(firstDay.slice(0, 4)), selectedYear);
  const dateLabel = (d: string) =>
    displayDay(d, { month: "short", day: "numeric", year: "numeric" });
  const selectPeriod = (p: ProgressPeriod) => {
    if (p !== "Day" && day > today) onDay(today);
    onPeriod(p);
  };
  return (
    <section className="card day-dashboard" aria-labelledby="progress-heading">
      <div className="row day-heading">
        <div>
          <span className="eyebrow">
            <CalendarDays size={15} />
            {period === "Day" ? "Daily dashboard" : "Progress dashboard"}
          </span>
          <h2 id="progress-heading">
            {period === "Day" ? "Progress by category" : "Progress by time"}
          </h2>
        </div>
        {period === "Year" ? (
          <label>
            Calendar year
            <select
              value={selectedYear}
              onChange={(event) => onDay(event.target.value + "-01-01")}
            >
              {Array.from({ length: thisYear - firstYear + 1 }, (_, i) => thisYear - i)
                .map((year) => <option key={year}>{year}</option>)}
            </select>
          </label>
        ) : <label>
          {period === "Day"
            ? "Day · IST"
            : period === "12 months"
              ? "Ending month · IST"
              : monthPicker
                ? "Choose a month · IST"
                : "Choose a date · IST"}
          <input
            type={monthPicker ? "month" : "date"}
            max={
              period === "Day"
                ? undefined
                : monthPicker
                  ? today.slice(0, 7)
                  : today
            }
            value={monthPicker ? day.slice(0, 7) : day}
            onChange={(e) => {
              const value = e.target.value;
              if (value && e.target.validity.valid)
                onDay(monthPicker ? value + "-01" : value);
            }}
          />
        </label>}
      </div>
      <div className="period-tabs" role="group" aria-label="Dashboard period">
        {periods.map((p) => (
          <button
            ref={p === "Day" ? dayTab : undefined}
            aria-pressed={period === p}
            key={p}
            onClick={() => selectPeriod(p)}
          >
            {p}
          </button>
        ))}
      </div>
      {period !== "Day" && (
        <div className="period-dates">
          <button
            className="iconbtn"
            aria-label="Previous period"
            disabled={period === "Year" && selectedYear <= firstYear}
            onClick={() =>
              onDay(
                shiftPeriod(period, period === "12 months" ? day : start, -1),
              )
            }
          >
            <ChevronLeft size={18} />
          </button>
          <strong>
            {dateLabel(start)} – {dateLabel(end)}
          </strong>
          <button
            className="iconbtn"
            aria-label="Next period"
            disabled={end >= today}
            onClick={() => {
              const next =
                period === "12 months"
                  ? shiftPeriod(period, day, 1)
                  : shiftPeriod(period, start, 1);
              onDay(next > today ? today : next);
            }}
          >
            <ChevronRight size={18} />
          </button>
        </div>
      )}
      {goal && (
        <div className="day-total">
          <strong>
            {goalTotal.toLocaleString(undefined, walkingGoal ? { maximumFractionDigits: 1 } : undefined)} {goal.unit}
            {walkingGoal?.synced ? (walkingGoal.manual ? " tracked" : " from Health Connect") : " logged"}
          </strong>
          <span>Goal {goal.target.toLocaleString()} {goal.unit} per {goal.period.toLowerCase()}</span>
        </div>
      )}
      {goal && matchingGoalPeriod && (
        <progress aria-label="Numeric goal progress" value={Math.min(goalTotal, goal.target)} max={goal.target} />
      )}
      {scheduled.length > 0 && (
        <>
          <div className="day-total">
            <strong>
              {done} of {scheduled.length} completed
            </strong>
            <span>{Math.round((done * 100) / scheduled.length)}%</span>
          </div>
          <progress
            aria-label="Completion for selected period"
            value={done}
            max={scheduled.length}
          />
        </>
      )}
      {comparison && <PeriodComparison data={comparison} year={period === "Year"} byHabit={compareByHabit} />}
      {scheduled.length ? (
        <>
          {period !== "Day" && (
            <div className="band-grid">
              {["Morning", "Afternoon", "Evening", "Night", "Anytime"].map(
                (b) => {
                  const slots = scheduled.filter((r) => timeBand(r.time) === b);
                  return slots.length ? (
                    <div key={b} data-band={b}>
                      <small>{b}</small>
                      <strong>
                        {slots.filter((r) => r.status === "Done").length} /{" "}
                        {slots.length}
                      </strong>
                    </div>
                  ) : null;
                },
              )}
            </div>
          )}
          {hasMonthlyTrend(period) && (
            <div className="period-trend">
              <h3>Monthly completion</h3>
              <div className="trend-labels">
                <span>Month</span>
                <span>Done / scheduled</span>
              </div>
              {trend.map((b) => (
                <button
                  key={b.day}
                  className="trend-row"
                  aria-label={
                    b.label +
                    ", " +
                    b.done +
                    " of " +
                    b.total +
                    " completed. View month"
                  }
                  onClick={() => {
                    onDay(b.day);
                    onPeriod("1 month");
                  }}
                >
                  <span>{b.label}</span>
                  <span className="trend-track" aria-hidden="true">
                    <i
                      style={{
                        width: (b.total ? (100 * b.done) / b.total : 0) + "%",
                      }}
                    />
                  </span>
                  <span>{b.total ? b.done + " / " + b.total : "—"}</span>
                </button>
              ))}
            </div>
          )}
          {period === "Day" && <>
            <DailyBreakdown rows={scheduled} now={now} today={today} />
            <DailyCheckIns rows={scheduled} now={now} today={today} android={android} showWalking={!walkingSelected} />
          </>}
        </>
      ) : !showCalendar ? (
        <p className="empty">
          No check-ins scheduled for this {period === "Day" ? "day" : "period"}.
        </p>
      ) : null}
      {showCalendar && (
        <CompletionCalendar
          start={start}
          period={period}
          today={today}
          trend={trend}
          onSelect={(date) => {
            onDay(date);
            onPeriod("Day");
            requestAnimationFrame(() => dayTab.current?.focus());
          }}
        />
      )}
      {walkingSelected && (
        <WalkingPerformance
          start={start}
          period={period}
          completedDays={walkingDays}
          data={walkingReport}
        />
      )}
    </section>
  );
}
