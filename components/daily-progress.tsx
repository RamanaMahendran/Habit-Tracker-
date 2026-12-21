import { useEffect, useMemo, useRef } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import {
  hasMonthlyTrend,
  periods,
  periodLabel,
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
  type Habit,
  type Row,
  type HabitGoal,
} from "@/lib/habits";
import { minutes } from "@/lib/interval";
import { timeBand } from "@/lib/categories";
import type { AndroidBridge } from "@/lib/android-bridge";
import {
  isMinuteUnit,
  useWalkingReport,
  walkingGoalProgress,
  WalkingPerformance,
} from "@/components/walking-performance";
import { PeriodComparison } from "@/components/progress-comparison";
import type { PeriodComparisonData } from "@/lib/progress-comparison";
import { Ring } from "@/components/ring";
import { StepTarget } from "@/components/step-target";
import { isStepUnit } from "@/lib/steps";
import { healthChanges, savedReport, type HealthDay } from "@/lib/health-log";
import type { Change } from "@/lib/journal-storage";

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
        <span className="heat-legend" aria-hidden="true">
          Less {[0, 1, 2, 3, 4].map((level) => <i key={level} data-level={level} />)} More
        </span>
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
          // Five steps of one colour, from nothing done to everything done.
          const level = !total ? undefined : done === total ? 4 : Math.min(3, Math.ceil((done * 3) / total));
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
              data-level={future ? undefined : level}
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

function ScoreHero({
  rows,
  now,
  today,
  multiDay,
}: {
  rows: Row[];
  now: Date;
  today: string;
  multiDay: boolean;
}) {
  const counts = { done: 0, skipped: 0, open: 0, missed: 0 };
  const days = new Map<string, { done: number; total: number }>();
  for (const row of rows) {
    const status = progressStatus(row, now, today);
    if (status === "Done") counts.done++;
    else if (status === "Skipped") counts.skipped++;
    else if (status === "Unrecorded") counts.missed++;
    else counts.open++;
    const day = days.get(row.day) ?? { done: 0, total: 0 };
    day.total++;
    if (row.status === "Done") day.done++;
    days.set(row.day, day);
  }
  const perfect = [...days.values()].filter((day) => day.done === day.total).length;
  const percent = Math.round((counts.done * 100) / rows.length);
  const tiles: [string, string, number, string?][] = [
    ["done", "Completed", counts.done],
    ["skipped", "Skipped", counts.skipped],
    ["open", multiDay ? "Still open" : "Open today", counts.open],
    ["missed", "Unrecorded", counts.missed],
  ];
  if (multiDay) tiles.push(["perfect", "Perfect days", perfect, ` of ${days.size}`]);
  return (
    <div className="score-hero">
      <Ring
        className="score-ring"
        value={counts.done}
        max={rows.length}
        label={`${counts.done} of ${rows.length} check-ins completed, ${percent}%`}
      >
        <strong>{percent}%</strong>
        <span>{counts.done} of {rows.length}</span>
      </Ring>
      <div className="score-copy">
        <h3>
          {percent >= 80 ? "Strong follow-through" : percent >= 50 ? "Steady progress" : counts.open && !multiDay ? "The day is still open" : "Room to grow"}
        </h3>
        <p>{counts.done} of {rows.length} scheduled check-ins completed{multiDay ? " in this period" : ""}.</p>
        <dl className="score-tiles">
          {tiles.map(([key, label, value, suffix]) => (
            <div key={key} data-stat={key}>
              <dt>{label}</dt>
              <dd>{value}{suffix && <small>{suffix}</small>}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}

function BandBars({ rows }: { rows: Row[] }) {
  const bands = ["Morning", "Afternoon", "Evening", "Night", "Anytime"]
    .map((band) => {
      const slots = rows.filter((row) => timeBand(row.time) === band);
      const done = slots.filter((row) => row.status === "Done").length;
      return { band, done, total: slots.length };
    })
    .filter((band) => band.total > 0);
  return (
    <section className="band-bars" aria-label="Completion by time of day">
      <h3>When you follow through</h3>
      {bands.map(({ band, done, total }) => {
        const percent = Math.round((done * 100) / total);
        return (
          <div className="band-bar" data-band={band} key={band}>
            <span>{band}</span>
            <span className="band-track" aria-hidden="true">
              <i style={{ width: percent + "%" }} />
            </span>
            <span>
              <b>{percent}%</b> <small>{done}/{total}</small>
            </span>
          </div>
        );
      })}
    </section>
  );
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
  showSteps = false,
  stepHabit,
  onSetStepGoal,
  healthSaved,
  onHealthRead,
  onCustom,
}: {
  period: ProgressPeriod;
  onPeriod: (p: ProgressPeriod) => void;
  /** Custom period: a new From or To date. */
  onCustom?: (range: { start: string; end: string }) => void;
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
  showSteps?: boolean;
  stepHabit?: Habit;
  onSetStepGoal?: () => void;
  healthSaved?: ReadonlyMap<string, HealthDay>;
  onHealthRead?: (changes: Change[]) => Promise<boolean> | void;
}) {
  const scheduled = useMemo(() => rows.filter((r) => !r.outsideDay), [rows]);
  const trend = useMemo(
    () => (period === "Day" ? [] : trendBuckets(start, end, period, scheduled)),
    [start, end, period, scheduled],
  );
  const liveWalking = useWalkingReport(walkingSelected || showSteps ? android : undefined, start, end);
  // Without Health Connect (the website, another device), show the walking
  // totals the phone saved to the journal.
  const storedWalking = useMemo(
    () => (healthSaved ? savedReport(healthSaved, start, end) : undefined),
    [healthSaved, start, end],
  );
  const walkingReport = useMemo(
    () => liveWalking.report?.access === "connected" || !storedWalking
      ? liveWalking
      : { ...liveWalking, report: storedWalking },
    [liveWalking, storedWalking],
  );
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
  // Save what the phone just read, so the website and backups match it.
  // Each day's totals are sent once per visit, so a change the server
  // refuses is not queued again on every render.
  const sentHealth = useRef(new Set<string>());
  useEffect(() => {
    if (!liveWalking.android || !healthSaved || !onHealthRead) return;
    const keyOf = (change: Change) => change.day + JSON.stringify(change.payload);
    const changes = healthChanges(liveWalking.report, healthSaved, today).filter((change) => {
      const key = keyOf(change);
      if (sentHealth.current.has(key)) return false;
      sentHealth.current.add(key);
      return true;
    });
    // If the journal was busy and did not take them, they are offered again next time.
    if (changes.length)
      void Promise.resolve(onHealthRead(changes)).then((saved) => {
        if (saved === false) for (const change of changes) sentHealth.current.delete(keyOf(change));
      });
  }, [liveWalking.android, liveWalking.report, healthSaved, onHealthRead, today]);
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
        {period === "Custom" ? (
          <div className="custom-range">
            <label>
              From
              <input type="date" max={end} value={start}
                onChange={(e) => e.target.value && e.target.validity.valid && onCustom?.({ start: e.target.value, end })} />
            </label>
            <label>
              To
              <input type="date" min={start} max={today} value={end}
                onChange={(e) => e.target.value && e.target.validity.valid && onCustom?.({ start, end: e.target.value })} />
            </label>
          </div>
        ) : period === "Year" ? (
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
            {periodLabel(p)}
          </button>
        ))}
      </div>
      {period !== "Day" && period !== "Custom" && (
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
      {goal && !isStepUnit(goal.unit) && (
        <div className="day-total">
          <strong>
            {goalTotal.toLocaleString(undefined, walkingGoal ? { maximumFractionDigits: 1 } : undefined)} {goal.unit}
            {walkingGoal?.synced ? (walkingGoal.manual ? " tracked" : " from Health Connect") : " logged"}
          </strong>
          <span>Goal {goal.target.toLocaleString()} {goal.unit} per {goal.period.toLowerCase()}</span>
        </div>
      )}
      {goal && !isStepUnit(goal.unit) && matchingGoalPeriod && (
        <progress aria-label="Numeric goal progress" value={Math.min(goalTotal, goal.target)} max={goal.target} />
      )}
      {scheduled.length > 0 && (
        <ScoreHero rows={scheduled} now={now} today={today} multiDay={period !== "Day"} />
      )}
      {showSteps && (
        <StepTarget
          period={period}
          start={start}
          end={end}
          today={today}
          rows={scheduled}
          habit={stepHabit}
          data={walkingReport}
          onSetGoal={onSetStepGoal}
        />
      )}
      {comparison && <PeriodComparison data={comparison} year={period === "Year"} byHabit={compareByHabit} />}
      {scheduled.length ? (
        <>
          {period !== "Day" && <BandBars rows={scheduled} />}
          {hasMonthlyTrend(period, { start, end }) && (
            <div className="period-trend">
              <div className="completion-heading">
                <h3>Monthly completion</h3>
                <span>Select a month to open it</span>
              </div>
              <div className="trend-columns" style={{ ["--cols" as string]: trend.length }}>
                {trend.map((b) => {
                  const percent = b.total ? Math.round((100 * b.done) / b.total) : null;
                  return (
                    <button
                      key={b.day}
                      className="trend-col"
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
                      <span className="trend-value">{percent === null ? "—" : percent + "%"}</span>
                      <span className="trend-bar" aria-hidden="true">
                        {percent !== null && <i style={{ height: Math.max(percent, 2) + "%" }} />}
                      </span>
                      <span className="trend-month">{displayDay(b.day, { month: "short" })}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          {period === "Day" && <DailyBreakdown rows={scheduled} now={now} today={today} />}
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
          end={end}
          period={period}
          completedDays={walkingDays}
          data={walkingReport}
        />
      )}
    </section>
  );
}
