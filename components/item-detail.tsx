"use client";
import { useMemo, useState, type FormEvent } from "react";
import { ChevronLeft, ChevronRight, Download, Minus, Plus, Printer } from "lucide-react";
import { counterStep } from "@/components/goal-counters";
import { plural, type GoalProgress } from "@/components/today-view";
import { checkInLabel } from "@/lib/check-in-labels";
import { slotTimes } from "@/lib/interval";
import { weekStart } from "@/lib/streaks";
import { isWalkingHabit } from "@/components/walking-performance";
import type { HealthDay } from "@/lib/health-log";
import {
  dateObj,
  daysBetween,
  displayDay,
  displayTime,
  indiaTime,
  isOverdue,
  isTask,
  moveDay,
  reminderDay,
  nextFollowUp,
  wantsLog,
  weekdayNames,
  type Habit,
  type Row,
  type Session,
} from "@/lib/habits";

export type ItemKind = "reminder" | "goal" | "learning" | "follow-up";
export const kindOf = (h: Habit): ItemKind =>
  isTask(h) ? "follow-up" : wantsLog(h) ? "learning" : h.goal ? "goal" : "reminder";
const isMinutes = (unit?: string) => /^(?:min|mins|minute|minutes)$/i.test(unit?.trim() ?? "");
const shortDay = (day: string) => displayDay(day, { weekday: "short", day: "numeric", month: "short" });
const longDay = (day: string) => displayDay(day, { day: "numeric", month: "short", year: "numeric" });
const format = (value: number) => (Number.isInteger(value) ? value : Math.round(value * 10) / 10).toLocaleString("en-IN");
const monthStart = (day: string) => day.slice(0, 7) + "-01";
const monthName = (day: string, long = true) => displayDay(monthStart(day), { month: long ? "long" : "short", year: long ? "numeric" : undefined });

export type DetailActions = {
  onBack: () => void;
  onEdit: (plan: Habit) => void;
  onMark: (row: Row, status: string) => void;
  onAdjust: (row: Row, delta: number) => void;
  onLogSession: (row: Row, session: Session, nextStep: string) => Promise<boolean>;
  onExport: (plan: Habit, rows: Row[]) => void;
  onFollowUpLog: (plan: Habit, entry: { day: string; note?: string }, nextStart: string) => Promise<boolean>;
  onReschedule: (plan: Habit, start: string) => Promise<boolean>;
  onFinish: (plan: Habit, row?: Row) => void;
};

// One item's page: what it needs today, this week, and its history.
export function ItemDetail({
  plan,
  today,
  now,
  history,
  progress,
  dayValue,
  health,
  busy,
  startLog,
  actions,
}: {
  plan: Habit;
  today: string;
  now: Date;
  /** This item's rows, newest first, for up to the last 400 days. */
  history: Row[];
  progress?: GoalProgress;
  /** A goal's amount on a day, with Health Connect where it synced. */
  dayValue: (day: string) => number;
  /** Health Connect totals saved for a day, for walking and steps. */
  health?: (day: string) => HealthDay | undefined;
  busy: boolean;
  startLog?: boolean;
  actions: DetailActions;
}) {
  const kind = kindOf(plan);
  return (
    <div className="detail">
      <div className="detail-head">
        <button type="button" className="detail-round" aria-label="Back" onClick={actions.onBack}><ChevronLeft size={20} /></button>
        <div>
          <h1>{plan.title}</h1>
          <span>{describe(plan, today)}</span>
        </div>
        <button type="button" className="detail-edit" onClick={() => actions.onEdit(plan)}>Edit</button>
      </div>
      {kind === "reminder" && <ReminderDetail plan={plan} today={today} now={now} history={history} busy={busy} actions={actions} />}
      {kind === "goal" && <GoalDetail plan={plan} today={today} history={history} progress={progress} dayValue={dayValue} health={health} busy={busy} actions={actions} />}
      {kind === "learning" && <LearningDetail plan={plan} today={today} history={history} dayValue={dayValue} busy={busy} startLog={startLog} actions={actions} />}
      {kind === "follow-up" && <FollowUpDetail plan={plan} today={today} history={history} busy={busy} startLog={startLog} actions={actions} />}
    </div>
  );
}

function describe(plan: Habit, today: string) {
  const kind = kindOf(plan);
  if (kind === "follow-up") {
    const every = plan.followUp?.every;
    return every ? "Follow-up · every " + plural(every.n, every.unit) : "Follow-up" + (plan.planNote ? " · " + plan.planNote : "");
  }
  const repeat = plan.repeat === "Daily" ? "every day"
    : plan.repeat === "Weekdays" ? "on weekdays"
    : plan.repeat === "Weekly" ? "every " + weekdayNames[dateObj(plan.start || today).getUTCDay()]
    : plan.repeat === "Custom days" ? "on " + (plan.weekdays ?? []).map((d) => weekdayNames[d]).join(", ")
    : plan.repeat === "Every N days" ? "every " + plan.dayInterval + " days" : plan.repeat.toLowerCase();
  if (kind === "goal" || kind === "learning") {
    const goal = plan.goal;
    const learn = goal ? (kind === "learning" ? "Learn " : "Goal: ") + format(goal.target) + " " + goal.unit + " a " + goal.period.toLowerCase() : kind === "learning" ? "Learning" : "";
    return learn + (plan.practise ? " + practise " + plan.practise + " min" : "") + ", " + repeat;
  }
  const times = slotTimes(plan.time, plan.inDay);
  const when = plan.rolling && plan.inDay
    ? times.length + " times, " + plan.inDay.hours + " h after the last, from " + displayTime(plan.time)
    : times.length > 1 && times.length <= 4 ? times.map(displayTime).join(" and ")
    : times.length > 4 ? times.length + " times from " + displayTime(plan.time)
    : plan.time ? displayTime(plan.time) : "any time";
  return "Reminder · " + when + ", " + repeat;
}

function Ring({ percent, big, small, tone = "accent" }: { percent: number; big: string; small: string; tone?: string }) {
  const r = 50, c = 2 * Math.PI * r, value = Math.max(0, Math.min(100, percent));
  return (
    <svg width="118" height="118" viewBox="0 0 120 120" role="img" aria-label={big + " " + small} className="detail-ring" data-tone={tone}>
      <circle cx="60" cy="60" r={r} className="detail-ring-track" />
      <circle cx="60" cy="60" r={r} className="detail-ring-value" strokeDasharray={c} strokeDashoffset={c * (1 - value / 100)} transform="rotate(-90 60 60)" />
      <text x="60" y="56" textAnchor="middle" className="detail-ring-big">{big}</text>
      <text x="60" y="78" textAnchor="middle" className="detail-ring-small">{small}</text>
    </svg>
  );
}

/* The period switch shared by every item page: Day, Week, Month, Year or Custom. Week by default. */
type Span = "Day" | "Week" | "Month" | "Year" | "Custom";
const spans: Span[] = ["Day", "Week", "Month", "Year", "Custom"];
type Range = { start: string; end: string };
const monthEnd = (day: string) => moveDay(monthStart(moveDay(monthStart(day), 32)), -1);
function rangeOf(span: Span, anchor: string, custom: Range): Range {
  if (span === "Day") return { start: anchor, end: anchor };
  if (span === "Week") { const start = weekStart(anchor); return { start, end: moveDay(start, 6) }; }
  if (span === "Month") return { start: monthStart(anchor), end: monthEnd(anchor) };
  if (span === "Year") return { start: anchor.slice(0, 4) + "-01-01", end: anchor.slice(0, 4) + "-12-31" };
  return custom;
}
function shiftAnchor(span: Span, anchor: string, step: 1 | -1) {
  if (span === "Day") return moveDay(anchor, step);
  if (span === "Week") return moveDay(anchor, 7 * step);
  if (span === "Month") { const d = dateObj(monthStart(anchor)); d.setUTCMonth(d.getUTCMonth() + step); return d.toISOString().slice(0, 10); }
  return Number(anchor.slice(0, 4)) + step + "-01-01";
}
const daysIn = (range: Range) => daysBetween(range.start, range.end) + 1;
const eachDay = (range: Range) => Array.from({ length: Math.max(0, daysIn(range)) }, (_, i) => moveDay(range.start, i));
const eachMonth = (range: Range) => {
  const out: string[] = [];
  for (let m = monthStart(range.start); m <= range.end; m = monthStart(moveDay(m, 32))) out.push(m);
  return out;
};
function usePeriod(today: string) {
  const [span, setSpan] = useState<Span>("Week");
  const [anchor, setAnchor] = useState(today);
  const [custom, setCustom] = useState<Range>({ start: moveDay(today, -29), end: today });
  const range = rangeOf(span, anchor, custom);
  // Only days up to today count; a week or month in progress stops at today.
  const through = range.end > today ? today : range.end;
  const counted: Range = { start: range.start, end: through };
  const label = span === "Day" ? (anchor === today ? "Today" : displayDay(anchor, { weekday: "short", day: "numeric", month: "short", year: "numeric" }))
    : span === "Week" ? (range.start === weekStart(today) ? "This week" : shortDay(range.start) + " – " + shortDay(range.end))
    : span === "Month" ? monthName(range.start)
    : span === "Year" ? range.start.slice(0, 4)
    : longDay(range.start) + " – " + longDay(range.end);
  return { span, setSpan, anchor, setAnchor, custom, setCustom, range, counted, label, today };
}
type Period = ReturnType<typeof usePeriod>;
function PeriodBar({ period }: { period: Period }) {
  const { span, setSpan, anchor, setAnchor, custom, setCustom, range, label, today } = period;
  return (
    <div className="period-bar">
      <div className="follow-tabs period-switch" role="group" aria-label="Period">
        {spans.map((s) => (
          <button key={s} type="button" aria-pressed={span === s} onClick={() => { setSpan(s); setAnchor(today); }}>{s}</button>
        ))}
      </div>
      {span === "Custom" ? (
        <div className="custom-range">
          <label>From<input type="date" max={custom.end} value={custom.start}
            onChange={(e) => e.target.value && e.target.validity.valid && setCustom({ ...custom, start: e.target.value })} /></label>
          <label>To<input type="date" min={custom.start} max={today} value={custom.end}
            onChange={(e) => e.target.value && e.target.validity.valid && setCustom({ ...custom, end: e.target.value })} /></label>
        </div>
      ) : (
        <div className="period-nav">
          <button type="button" className="detail-round" aria-label="Previous" onClick={() => setAnchor(shiftAnchor(span, anchor, -1))}><ChevronLeft size={18} /></button>
          <b>{label}</b>
          <button type="button" className="detail-round" aria-label="Next" disabled={range.end >= today} onClick={() => setAnchor(shiftAnchor(span, anchor, 1))}><ChevronRight size={18} /></button>
        </div>
      )}
    </div>
  );
}

/* Reminders: did it, or not. */
function ReminderDetail({ plan, today, now, history, busy, actions }: {
  plan: Habit; today: string; now: Date; history: Row[]; busy: boolean; actions: DetailActions;
}) {
  const period = usePeriod(today);
  const { span, range, counted } = period;
  const [allMissed, setAllMissed] = useState(false);
  const todayRows = history.filter((row) => reminderDay(row) === today && !row.outsideDay);
  const doneToday = todayRows.filter((row) => row.status === "Done").length;
  const next = todayRows.find((row) => row.status === "Pending" && row.next);
  // Earlier days count, and today's doses once answered. An unanswered dose today is
  // still due, not missed, until the day is over.
  const isCounted = (row: Row) => !row.outsideDay && (reminderDay(row) < today || row.status !== "Pending");
  const missedRow = (row: Row) => isCounted(row) && row.status !== "Done";
  const lastMiss = history.find(missedRow);
  const firstDay = history.at(-1)?.day;
  const inRange = history.filter((row) => row.day >= counted.start && row.day <= counted.end && !row.outsideDay);
  const due = inRange.filter(isCounted), done = due.filter((row) => row.status === "Done");
  const late = done.filter((row) => row.actualTime && row.time && !row.rolling)
    .map((row) => minutesOf(row.actualTime!) - minutesOf(row.time)).filter((m) => m > 0);
  const lateAvg = late.length ? Math.round(late.reduce((a, b) => a + b, 0) / late.length) : 0;
  const missed = inRange.filter(missedRow);
  const rowsOn = (day: string) => history.filter((row) => row.day === day && !row.outsideDay);
  const days = eachDay(range);
  const monthly = daysIn(range) > 62;
  const lead = span === "Month" ? (dateObj(range.start).getUTCDay() + 6) % 7 : 0;
  return (
    <>
      <div className="detail-hero">
        <Ring percent={todayRows.length ? (doneToday * 100) / todayRows.length : 0} big={doneToday + " of " + todayRows.length} small="today" />
        <div>
          <b>{next ? (!next.time ? "Any time today" : (isOverdue(next, now) ? "Due since " : "Next at ") + displayTime(next.time)) : !todayRows.length ? "Not today" : doneToday === todayRows.length ? "All done today" : "Nothing left today"}</b>
          {todayRows.filter((row) => row.status === "Done" && row.actualTime).map((row) => (
            <small key={row.slot}>Done at {displayTime(row.actualTime!)}</small>
          ))}
          <small>{lastMiss ? (reminderDay(lastMiss) === today ? "Skipped today" : "Last missed " + (lastMiss.day === moveDay(today, -1) ? "yesterday" : shortDay(lastMiss.day))) : firstDay ? "None missed since " + shortDay(firstDay) : ""}</small>
        </div>
      </div>
      {next && (
        <div className="today-actions">
          <button type="button" className="today-btn" disabled={busy} onClick={() => actions.onMark(next, "Skipped")}>{next.checkInStyle === "watched-missed" ? checkInLabel(next, "Skipped") : "Skip"}</button>
          <button type="button" className="today-btn" data-tone="primary" disabled={busy} onClick={() => actions.onMark(next, "Done")}>{next.checkInStyle === "watched-missed" ? checkInLabel(next, "Done") : "Done"}</button>
        </div>
      )}
      <h2 className="detail-subhead">Report</h2>
      <PeriodBar period={period} />
      <div className="detail-stats">
        <div><b>{due.length ? Math.round((done.length * 100) / due.length) + "%" : "–"}</b><small>done</small></div>
        <div><b>{due.length - done.length}</b><small>missed</small></div>
        <div><b>{lateAvg ? lateAvg + " min" : "–"}</b><small>late on average</small></div>
        <span>{done.length} of {plural(due.length, "time")} done{range.end > today && range.start <= today ? " so far" : ""}.</span>
      </div>
      {span === "Day" ? (
        <section className="detail-list">
          {rowsOn(range.start).length ? rowsOn(range.start).map((row) => (
            <div key={row.slot} className="detail-line">
              <span>{row.time ? displayTime(row.time) : "Any time"}</span>
              <small>{row.status === "Done" ? "Done" + (row.actualTime ? " at " + displayTime(row.actualTime) : "") : row.status === "Skipped" ? "Skipped" : isCounted(row) ? "No answer" : isOverdue(row, now) ? "Due, not answered" : "Not yet"}</small>
            </div>
          )) : <p className="follow-empty">Not scheduled on this day.</p>}
        </section>
      ) : monthly ? (
        <section className="detail-card">
          <div className="detail-card-head"><h2>Done each month</h2><small>Percent of times</small></div>
          <div className="detail-bars" style={{ gridTemplateColumns: "repeat(" + eachMonth(range).length + ", minmax(0, 1fr))" }}>
            {eachMonth(range).map((m) => {
              const rows = history.filter((row) => row.day >= m && row.day <= monthEnd(m) && row.day <= counted.end && isCounted(row));
              const pct = rows.length ? Math.round((rows.filter((row) => row.status === "Done").length * 100) / rows.length) : 0;
              return (
                <span key={m}>
                  <small>{rows.length ? pct : ""}</small>
                  <i style={{ height: (rows.length ? Math.max(4, pct) : 0) + "%" }} data-low={rows.length && pct < 90 || undefined} />
                  <small>{displayDay(m, { month: "narrow" })}</small>
                </span>
              );
            })}
          </div>
          <small className="detail-note">Lighter bars are below 90%.</small>
        </section>
      ) : (
        <section className="detail-card">
          <div className="detail-card-head"><h2>{period.label}</h2><small>Each bar is one time in the day</small></div>
          <div className="detail-month">
            {span !== "Custom" && ["M", "T", "W", "T", "F", "S", "S"].map((d, i) => <small key={i}>{d}</small>)}
            {Array.from({ length: lead }, (_, i) => <span key={"blank" + i} />)}
            {days.map((day) => {
              const rows = rowsOn(day);
              return (
                <span key={day} className="detail-day" data-today={day === today || undefined} aria-label={shortDay(day) + ": " + rows.filter((r) => r.status === "Done").length + " of " + rows.length + " done"}>
                  <span className="detail-day-bars">
                    {rows.slice(0, 6).map((row) => <i key={row.slot} data-status={day > today || (!isCounted(row) && row.status === "Pending") ? "later" : row.status} />)}
                  </span>
                  <small>{span === "Week" ? weekdayNames[dateObj(day).getUTCDay()].slice(0, 2) + " " + Number(day.slice(8)) : Number(day.slice(8))}</small>
                </span>
              );
            })}
          </div>
          <div className="detail-legend"><span><i data-status="Done" />Done</span><span><i data-status="Skipped" />Missed or skipped</span><span><i data-status="later" />Not yet</span></div>
        </section>
      )}
      {span !== "Day" && missed.length > 0 && (
        <section className="detail-list">
          <h2>Missed ({missed.length})</h2>
          {missed.slice(0, allMissed ? 400 : 5).map((row) => (
            <div key={row.day + row.slot} className="detail-line">
              <span>{shortDay(row.day)}{row.time ? " · " + displayTime(row.time) : ""}</span>
              <small>{row.status === "Skipped" ? "Skipped" + (row.note ? ": " + row.note : "") : "No answer"}</small>
            </div>
          ))}
          {missed.length > 5 && (
            <button type="button" className="today-btn" onClick={() => setAllMissed((value) => !value)}>{allMissed ? "Show fewer" : "Show all " + missed.length}</button>
          )}
        </section>
      )}
      <div className="today-actions detail-downloads">
        <button type="button" className="today-btn" data-tone="outline" onClick={() => window.print()}><Printer size={16} aria-hidden="true" /> Print or PDF</button>
        <button type="button" className="today-btn" data-tone="outline" onClick={() => actions.onExport(plan, inRange)}><Download size={16} aria-hidden="true" /> Excel file</button>
      </div>
    </>
  );
}
const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
const periodDays = (period: "Day" | "Week" | "Month") => (period === "Day" ? 1 : period === "Week" ? 7 : 30);

/* Goals: an amount toward a target. */
function GoalDetail({ plan, today, history, progress, dayValue, health, busy, actions }: {
  plan: Habit; today: string; history: Row[]; progress?: GoalProgress; dayValue: (day: string) => number;
  health?: (day: string) => HealthDay | undefined; busy: boolean; actions: DetailActions;
}) {
  const goal = plan.goal!;
  const period = usePeriod(today);
  const { span, range, counted } = period;
  const row = history.find((item) => item.day === today);
  const value = progress?.value ?? 0, left = Math.max(0, goal.target - value);
  const minutes = isMinutes(goal.unit);
  const step = minutes && goal.target >= 15 ? 5 : counterStep(goal.target);
  // A weekly or monthly goal shown day by day: the amount a day that keeps it on track.
  const perDay = goal.target / periodDays(goal.period);
  const days = eachDay(range);
  // Count from the day the goal began, not before it existed.
  const since = history.at(-1)?.day ?? plan.start;
  const countedDays = eachDay({ start: counted.start > since ? counted.start : since, end: counted.end });
  const total = countedDays.reduce((sum, day) => sum + dayValue(day), 0);
  const target = goal.period === span ? goal.target : perDay * Math.max(1, countedDays.length);
  const monthly = daysIn(range) > 62;
  const values = monthly
    ? eachMonth(range).map((m) => eachDay({ start: m, end: monthEnd(m) < counted.end ? monthEnd(m) : counted.end }).reduce((sum, d) => sum + (d >= m ? dayValue(d) : 0), 0))
    : days.map((day) => (day > today ? 0 : dayValue(day)));
  const line = monthly ? perDay * 30.4 : perDay;
  const top = Math.max(line * 1.3, ...values, 1);
  let streak = 0;
  if (goal.period === "Day")
    for (let day = dayValue(today) >= goal.target ? today : moveDay(today, -1); dayValue(day) >= goal.target && streak < 400; day = moveDay(day, -1)) streak++;
  const met = monthly ? 0 : days.filter((d) => d <= today && dayValue(d) >= perDay).length;
  return (
    <>
      <div className="detail-hero">
        <Ring percent={(value * 100) / goal.target} big={format(value)} small={"of " + format(goal.target) + " " + goal.unit} tone="highlight" />
        <div>
          <b>{left ? format(left) + " " + goal.unit + " to go" : "Goal reached"}</b>
          <small>{goal.period === "Day" ? "Today" : "This " + goal.period.toLowerCase()}{goal.period !== "Day" ? " · about " + format(Math.ceil(perDay)) + " " + goal.unit + " a day" : ""}</small>
          {progress?.steps ? <small>{progress.steps.toLocaleString("en-IN")} steps today</small> : null}
          {progress?.synced && <small>Synced from Health Connect</small>}
          {goal.period === "Day" && <small>{streak ? plural(streak, "day") + " in a row" : "Start a streak today"}</small>}
        </div>
      </div>
      {row && !progress?.phoneCounts && (
        <section className="detail-section">
          <h2>Log today</h2>
          <div className="detail-log-buttons">
            <button type="button" className="today-btn" disabled={busy || !(row.status === "Done" && (row.measurement?.value ?? 0) > 0)} aria-label={"Remove " + step + " " + goal.unit} onClick={() => actions.onAdjust(row, -step)}><Minus size={16} aria-hidden="true" />{format(step)}</button>
            {[step, step * 2, step * 3].map((amount) => (
              <button key={amount} type="button" className="today-btn" data-tone="outline" disabled={busy} aria-label={"Add " + amount + " " + goal.unit} onClick={() => actions.onAdjust(row, amount)}>
                <Plus size={16} aria-hidden="true" />{format(amount)}
              </button>
            ))}
          </div>
        </section>
      )}
      <h2 className="detail-subhead">Progress</h2>
      <PeriodBar period={period} />
      <div className="detail-stats detail-stats-light">
        <div><b>{format(total)}</b><small>{goal.unit}{range.end > today && range.start <= today ? " so far" : ""}</small></div>
        <div><b>{format(Math.round(target))}</b><small>target for this {span === "Custom" ? "range" : span.toLowerCase()}</small></div>
        <div><b>{countedDays.length ? format(Math.round((total / countedDays.length) * 10) / 10) : "–"}</b><small>a day on average</small></div>
        <span>{total >= target && target > 0 ? "Target reached." : format(Math.max(0, Math.round(target - total))) + " " + goal.unit + " short of the target."}</span>
      </div>
      {span !== "Day" && (
        <section className="detail-card">
          <div className="detail-card-head"><h2>{monthly ? "Each month" : "Each day"}</h2>{!monthly && <small>{met} of {days.filter((d) => d <= today).length} days on track</small>}</div>
          <div className="detail-chart" style={{ gridTemplateColumns: "repeat(" + values.length + ", minmax(0, 1fr))", gap: values.length > 14 ? 3 : 8 }}
            role="img" aria-label={(monthly ? eachMonth(range) : days).map((d, i) => shortDay(d) + " " + format(values[i])).join(", ")}>
            <span className="detail-target" style={{ bottom: (line / top) * 100 + "%" }} />
            {values.map((v, i) => (
              <i key={i} style={{ height: (v / top) * 100 + "%" }} data-met={v >= line || undefined} data-today={!monthly && days[i] === today || undefined} />
            ))}
          </div>
          {values.length <= 14 && (
            <div className="detail-week detail-week-labels" style={{ gridTemplateColumns: "repeat(" + values.length + ", minmax(0, 1fr))" }}>
              {(monthly ? eachMonth(range) : days).map((d, i) => (
                <span key={d}>{monthly ? displayDay(d, { month: "short" }) : d === today ? "Today" : weekdayNames[dateObj(d).getUTCDay()]}<b>{!monthly && d > today ? "–" : format(values[i])}</b></span>
              ))}
            </div>
          )}
          <small className="detail-note">
            Dashed line: {format(Math.round(line * 10) / 10)} {goal.unit} a {monthly ? "month" : "day"}
            {goal.period !== "Day" ? ", to reach " + format(goal.target) + " a " + goal.period.toLowerCase() : ""}. Dark bars are on track.
          </small>
        </section>
      )}
      <GoalDetails plan={plan} today={today} history={history} days={countedDays} perDay={perDay} dayValue={dayValue} health={health} monthly={monthly} />
    </>
  );
}

/* A goal's details for the chosen period: active days, best day and, for walking, steps, distance and calories. */
function GoalDetails({ plan, today, history, days, perDay, dayValue, health, monthly }: {
  plan: Habit; today: string; history: Row[]; days: string[]; perDay: number;
  dayValue: (day: string) => number; health?: (day: string) => HealthDay | undefined; monthly: boolean;
}) {
  const goal = plan.goal!;
  const walking = isWalkingHabit(plan.title) && isMinutes(goal.unit);
  const [more, setMore] = useState(false);
  const info = days.map((day) => {
    const row = history.find((item) => item.day === day && item.status === "Done");
    const hc = walking ? health?.(day) : undefined;
    const value = dayValue(day);
    return {
      day, value, hc,
      logged: row?.measurement?.value ?? 0,
      at: row?.actualTime,
      source: hc?.minutes !== undefined ? "Health Connect" : value > 0 ? "Logged by you" : "",
    };
  });
  const active = info.filter((d) => d.value > 0);
  const onTrack = info.filter((d) => d.value >= perDay);
  const best = active.reduce<(typeof info)[number] | undefined>((top, d) => (!top || d.value > top.value ? d : top), undefined);
  let run = 0, longest = 0;
  for (const d of info) { run = d.value >= perDay ? run + 1 : 0; longest = Math.max(longest, run); }
  const sum = (pick: (hc: HealthDay) => number | undefined) =>
    info.reduce((total, d) => total + (d.hc ? pick(d.hc) ?? 0 : 0), 0);
  const steps = sum((hc) => hc.steps), meters = sum((hc) => hc.meters), kcal = sum((hc) => hc.kcal);
  const synced = info.some((d) => d.hc);
  // Pace only from days that have both minutes and distance.
  const paceDays = info.filter((d) => d.hc?.minutes && d.hc?.meters);
  const km = (m: number) => (m / 1000).toLocaleString("en-IN", { maximumFractionDigits: 1 });
  const listed = [...info].reverse().filter((d) => d.value > 0 || d.hc);
  if (!days.length) return null;
  return (
    <>
      <section className="detail-card">
        <div className="detail-card-head"><h2>Details</h2><small>{days.length === 1 ? shortDay(days[0]) : plural(days.length, "day") + " so far"}</small></div>
        <div className="detail-facts">
          <div><small>Active days</small><b>{active.length} of {days.length}</b></div>
          <div><small>On track</small><b>{onTrack.length} {onTrack.length === 1 ? "day" : "days"}</b></div>
          <div><small>Best day</small><b>{best ? format(best.value) + " " + goal.unit : "–"}</b>{best && <small>{shortDay(best.day)}</small>}</div>
          <div><small>Longest run on track</small><b>{plural(longest, "day")}</b></div>
          {walking && <div><small>Steps</small><b>{synced ? steps.toLocaleString("en-IN") : "–"}</b>{synced && days.length > 1 && <small>{Math.round(steps / days.length).toLocaleString("en-IN")} a day</small>}</div>}
          {walking && <div><small>Distance</small><b>{synced && meters ? km(meters) + " km" : "–"}</b></div>}
          {walking && <div><small>Active calories</small><b>{synced && kcal ? Math.round(kcal).toLocaleString("en-IN") + " kcal" : "–"}</b></div>}
          {walking && <div><small>Pace</small><b>{paceDays.length ? (paceDays.reduce((t, d) => t + d.hc!.minutes!, 0) / (paceDays.reduce((t, d) => t + d.hc!.meters!, 0) / 1000)).toFixed(1) + " min/km" : "–"}</b></div>}
        </div>
        {walking && !synced && <small className="detail-note">Steps, distance and calories come from Health Connect in the Android app.</small>}
      </section>
      {!monthly && (
        <section className="detail-list">
          <h2>Day by day</h2>
          {listed.length ? listed.slice(0, more ? 400 : 7).map((d) => (
            <div key={d.day} className="detail-walk">
              <div>
                <b>{d.day === today ? "Today" : shortDay(d.day)}</b>
                <span data-met={d.value >= perDay || undefined}>{format(d.value)} {goal.unit}</span>
              </div>
              <small>
                {[
                  d.source,
                  d.hc && d.hc.minutes === undefined && !d.value ? "No walking workout recorded" : "",
                  d.hc?.steps !== undefined ? d.hc.steps.toLocaleString("en-IN") + " steps" : "",
                  d.hc?.meters ? km(d.hc.meters) + " km" : "",
                  d.hc?.kcal ? Math.round(d.hc.kcal) + " kcal" : "",
                  d.hc?.minutes !== undefined && d.logged ? "your " + format(d.logged) + " " + goal.unit + " log not added" : "",
                  !d.hc && d.at && d.day !== today ? "" : !d.hc && d.at ? "last logged " + displayTime(d.at) : "",
                ].filter(Boolean).join(" · ")}
              </small>
            </div>
          )) : <p className="follow-empty">Nothing logged in this period.</p>}
          {listed.length > 7 && (
            <button type="button" className="today-btn" onClick={() => setMore((value) => !value)}>{more ? "Show fewer" : "Show all " + listed.length + " days"}</button>
          )}
        </section>
      )}
    </>
  );
}

/* Learning: learn and practise, with a note each time. */
function LearningDetail({ plan, today, history, dayValue, busy, startLog, actions }: {
  plan: Habit; today: string; history: Row[]; dayValue: (day: string) => number; busy: boolean; startLog?: boolean; actions: DetailActions;
}) {
  const row = history.find((item) => item.day === today);
  const [logging, setLogging] = useState(Boolean(startLog && row));
  const period = usePeriod(today);
  const { span, range, counted } = period;
  const learnTarget = plan.goal && isMinutes(plan.goal.unit) ? plan.goal.target / periodDays(plan.goal.period) : 0;
  const practiseTarget = plan.practise ?? 0;
  const learnt = (day: string) => dayValue(day);
  const practised = (day: string) => history.find((item) => item.day === day)?.practised ?? 0;
  const nextStep = history.find((item) => item.status === "Done" && item.nextStep)?.nextStep;
  const days = eachDay(range);
  const countedDays = eachDay(counted);
  const monthly = daysIn(range) > 62;
  const learnTotal = countedDays.reduce((sum, d) => sum + learnt(d), 0);
  const practiseTotal = countedDays.reduce((sum, d) => sum + practised(d), 0);
  const log = useMemo(() => history.filter((item) => item.status === "Done" && item.day >= counted.start && item.day <= counted.end).flatMap((item) => {
    const sessions = item.sessions?.length
      ? [...item.sessions].reverse().map((session) => ({ day: item.day, ...session }))
      : [{ day: item.day, kind: "learn" as const, minutes: item.measurement?.value ?? 0, note: item.note, at: item.actualTime }];
    return sessions.filter((session) => session.note || session.minutes);
  }), [history, counted.start, counted.end]);
  const bar = (name: string, value: number, target: number) => (
    <div className="detail-part">
      <div><b>{name}</b><span>{format(value)}{target ? " of " + format(Math.round(target)) : ""} min</span></div>
      {target > 0 && <div className="today-bar"><i style={{ width: Math.min(100, (value * 100) / target) + "%" }} /></div>}
    </div>
  );
  const state = (value: number, target: number, day: string) =>
    day > today ? "later" : value >= Math.max(1, target) ? "met" : value > 0 ? "part" : "none";
  return (
    <>
      <div className="detail-hero detail-hero-stack">
        <small className="detail-eyebrow">Today</small>
        {bar("Learn", learnt(today), learnTarget)}
        {practiseTarget > 0 && bar("Practise", practised(today), practiseTarget)}
        {nextStep && <div className="detail-next"><small>Next step, from your last session</small><b>{nextStep}</b></div>}
        {row && <button type="button" className="today-btn detail-cta" disabled={busy} onClick={() => setLogging(true)}>Log a session</button>}
      </div>
      <h2 className="detail-subhead">Progress</h2>
      <PeriodBar period={period} />
      <div className="detail-stats detail-stats-light">
        <div><b>{format(learnTotal)}</b><small>min learning</small></div>
        <div><b>{format(practiseTotal)}</b><small>min practice</small></div>
        <div><b>{log.length}</b><small>{log.length === 1 ? "session" : "sessions"}</small></div>
      </div>
      {span !== "Day" && !monthly && (
        <section className="detail-card">
          <div className="detail-card-head"><h2>Each day</h2><small>Learn {days.filter((d) => d <= today && learnt(d) >= Math.max(1, learnTarget)).length} of {days.filter((d) => d <= today).length}{practiseTarget ? " · Practise " + days.filter((d) => d <= today && practised(d) >= practiseTarget).length : ""}</small></div>
          <div className="detail-grid" style={{ gridTemplateColumns: "70px repeat(" + days.length + ", minmax(0, 1fr))", gap: days.length > 14 ? 2 : 6 }}>
            <span />{days.map((d) => <small key={d}>{days.length <= 7 ? weekdayNames[dateObj(d).getUTCDay()].slice(0, 1) : Number(d.slice(8)) % 5 === 1 ? Number(d.slice(8)) : ""}</small>)}
            <b>Learn</b>{days.map((d) => <i key={d} data-state={state(learnt(d), learnTarget, d)} />)}
            {practiseTarget > 0 && <><b>Practise</b>{days.map((d) => <i key={d} data-state={state(practised(d), practiseTarget, d)} />)}</>}
          </div>
        </section>
      )}
      {monthly && (
        <section className="detail-card">
          <div className="detail-card-head"><h2>Each month</h2><small>Minutes learning and practising</small></div>
          {eachMonth(range).map((m) => {
            const md = eachDay({ start: m, end: monthEnd(m) < counted.end ? monthEnd(m) : counted.end });
            const l = md.reduce((s, d) => s + learnt(d), 0), p = md.reduce((s, d) => s + practised(d), 0);
            return <div key={m} className="detail-line"><span>{displayDay(m, { month: "long", year: "numeric" })}</span><small>Learn {format(l)} · Practise {format(p)} min</small></div>;
          })}
        </section>
      )}
      <section className="detail-list">
        <h2>Learning log</h2>
        {log.length ? log.slice(0, 60).map((entry, i) => (
          <div key={entry.day + i} className="detail-entry">
            <div><small>{entry.day === today ? "Today" : shortDay(entry.day)}{entry.at ? ", " + displayTime(entry.at) : ""}{entry.minutes ? " · " + entry.minutes + " min" : ""}</small><b data-kind={entry.kind}>{entry.kind === "practise" ? "Practise" : "Learn"}</b></div>
            {entry.note && <p>{entry.note}</p>}
          </div>
        )) : <p className="follow-empty">No sessions in this period.</p>}
      </section>
      {logging && row && (
        <SessionForm plan={plan} busy={busy} onClose={() => setLogging(false)}
          onSave={async (session, next) => { if (await actions.onLogSession(row, session, next)) setLogging(false); }} />
      )}
    </>
  );
}

function SessionForm({ plan, busy, onClose, onSave }: {
  plan: Habit; busy: boolean; onClose: () => void; onSave: (session: Session, next: string) => void;
}) {
  const [kind, setKind] = useState<Session["kind"]>(plan.practise ? "practise" : "learn");
  const [minutes, setMinutes] = useState(20);
  const [note, setNote] = useState(""), [next, setNext] = useState("");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    onSave({ kind, minutes, ...(note.trim() ? { note: note.trim() } : {}), at: indiaTime() }, next.trim());
  };
  return (
    <div className="detail-sheet" role="dialog" aria-modal="true" aria-label={"Log a session: " + plan.title}>
      <form onSubmit={submit}>
        <div className="detail-card-head"><h2>Log a session</h2><button type="button" className="detail-edit" onClick={onClose}>Close</button></div>
        <div className="follow-tabs" role="group" aria-label="Kind of session">
          <button type="button" aria-pressed={kind === "learn"} onClick={() => setKind("learn")}>Learn</button>
          <button type="button" aria-pressed={kind === "practise"} onClick={() => setKind("practise")}>Practise</button>
        </div>
        <div className="detail-chips" role="group" aria-label="Minutes">
          {[10, 15, 20, 30, 45].map((m) => <button key={m} type="button" aria-pressed={minutes === m} onClick={() => setMinutes(m)}>{m} min</button>)}
          <input aria-label="Other minutes" type="number" min={1} max={600} value={minutes} onChange={(e) => setMinutes(Math.max(0, Math.min(600, Math.round(Number(e.target.value) || 0))))} />
        </div>
        <label>{kind === "learn" ? "What did you learn?" : "What did you practise, and what did you notice?"}
          <textarea rows={4} maxLength={300} value={note} placeholder={kind === "practise" && plan.prompt ? plan.prompt : "One or two lines is enough."} onChange={(e) => setNote(e.target.value)} />
        </label>
        <label>Next step
          <input maxLength={300} value={next} placeholder="Where to start next time" onChange={(e) => setNext(e.target.value)} />
        </label>
        <button className="today-btn detail-cta" disabled={busy || minutes <= 0}>{busy ? "Saving…" : "Save session"}</button>
      </form>
    </div>
  );
}

/* Follow-ups: chase once, or come back every so often. */
function FollowUpDetail({ plan, today, history, busy, startLog, actions }: {
  plan: Habit; today: string; history: Row[]; busy: boolean; startLog?: boolean; actions: DetailActions;
}) {
  const every = plan.followUp?.every;
  const log = [...(plan.followUp?.log ?? [])].sort((a, b) => b.day.localeCompare(a.day));
  const last = log[0]?.day;
  const next = plan.start;
  const row = history.find((item) => item.day === next);
  const finished = history.find((item) => item.status === "Done");
  const [visiting, setVisiting] = useState(Boolean(startLog));
  const [visitDay, setVisitDay] = useState(today), [visitNote, setVisitNote] = useState("");
  const [rebook, setRebook] = useState(false), [newDay, setNewDay] = useState(next || today);
  const sinceLast = last ? daysBetween(last, today) : null;
  const toNext = next ? daysBetween(today, next) : null;
  const span = last && next ? Math.max(1, daysBetween(last, next)) : 0;
  const saveVisit = async (e: FormEvent) => {
    e.preventDefault();
    const nextStart = every ? nextFollowUp(visitDay, every) : moveDay(today, 3);
    if (await actions.onFollowUpLog(plan, { day: visitDay, ...(visitNote.trim() ? { note: visitNote.trim() } : {}) }, nextStart)) {
      setVisiting(false);
      setVisitNote("");
    }
  };
  return (
    <>
      <div className="detail-card follow-facts" data-late={toNext !== null && toNext < 0 || undefined}>
        <div>
          <small>{every ? "Last time" : "Started"}</small>
          <b>{last ? longDay(last) : every ? "Not yet" : longDay(plan.start || today)}</b>
          {sinceLast !== null && <small>{sinceLast === 0 ? "Today" : plural(sinceLast, "day") + " ago"}</small>}
        </div>
        <div>
          <small>{finished ? "Done" : every ? "Next time" : "Follow up on"}</small>
          <b>{finished ? longDay(finished.day) : next ? longDay(next) : "No date yet"}</b>
          {!finished && toNext !== null && <small data-late={toNext < 0 || undefined}>{toNext === 0 ? "Today" : toNext > 0 ? "In " + plural(toNext, "day") : "Overdue by " + plural(-toNext, "day")}</small>}
        </div>
        {span > 0 && !finished && (
          <div className="follow-span" aria-hidden="true"><i style={{ width: Math.min(100, Math.max(0, (daysBetween(last!, today) * 100) / span)) + "%" }} /></div>
        )}
      </div>
      {!finished && (
        <div className="today-actions">
          <button type="button" className="today-btn" data-tone="outline" disabled={busy} onClick={() => { setRebook(true); setNewDay(next || today); }}>{every ? "Booked a date" : "Change date"}</button>
          <button type="button" className="today-btn" data-tone="primary" disabled={busy} onClick={() => setVisiting(true)}>{every ? "I visited" : "I followed up"}</button>
        </div>
      )}
      {!finished && !every && (
        <button type="button" className="today-btn detail-wide" disabled={busy} onClick={() => actions.onFinish(plan, row)}>Mark done</button>
      )}
      <small className="detail-note">
        {every ? "“I visited” saves the day and sets the next visit " + plural(every.n, every.unit) + " later." : "“I followed up” notes the day and asks you again in 3 days."}
      </small>
      {rebook && (
        <form className="detail-sheet-inline" onSubmit={async (e) => { e.preventDefault(); if (await actions.onReschedule(plan, newDay)) setRebook(false); }}>
          <label>{every ? "Booked for" : "Follow up on"}<input type="date" required min={today} value={newDay} onChange={(e) => setNewDay(e.target.value)} /></label>
          <div className="today-actions"><button type="button" className="today-btn" onClick={() => setRebook(false)}>Cancel</button><button className="today-btn" data-tone="primary" disabled={busy}>Save date</button></div>
        </form>
      )}
      {visiting && (
        <form className="detail-sheet-inline" onSubmit={saveVisit}>
          <label>{every ? "Visited on" : "Followed up on"}<input type="date" required max={today} value={visitDay} onChange={(e) => setVisitDay(e.target.value)} /></label>
          <label>Note (optional)<input maxLength={200} value={visitNote} placeholder={every ? "e.g. BP 132/84, same dose" : "e.g. Called, they will reply Friday"} onChange={(e) => setVisitNote(e.target.value)} /></label>
          {every && <small className="detail-note">Next visit: {longDay(nextFollowUp(visitDay, every))}</small>}
          <div className="today-actions"><button type="button" className="today-btn" onClick={() => setVisiting(false)}>Cancel</button><button className="today-btn" data-tone="primary" disabled={busy}>Save</button></div>
        </form>
      )}
      <section className="detail-list">
        <h2>History</h2>
        {log.length ? log.map((entry, i) => (
          <div key={entry.day + i} className="detail-entry">
            <div><small>{longDay(entry.day)}{log[i + 1] ? " · " + plural(daysBetween(log[i + 1].day, entry.day), "day") + " after the last" : ""}</small></div>
            {entry.note && <p>{entry.note}</p>}
          </div>
        )) : <p className="follow-empty">{every ? "Visits you save show here." : "Each time you follow up shows here."}</p>}
      </section>
    </>
  );
}
