"use client";
import { useMemo, useState, type FormEvent } from "react";
import { ChevronLeft, Download, Minus, Plus, Printer } from "lucide-react";
import { counterStep } from "@/components/goal-counters";
import { plural, type GoalProgress } from "@/components/today-view";
import { checkInLabel } from "@/lib/check-in-labels";
import { slotTimes } from "@/lib/interval";
import { weekStart } from "@/lib/streaks";
import {
  dateObj,
  daysBetween,
  displayDay,
  displayTime,
  indiaTime,
  isOverdue,
  isTask,
  moveDay,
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
      {kind === "goal" && <GoalDetail plan={plan} today={today} history={history} progress={progress} dayValue={dayValue} busy={busy} actions={actions} />}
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

/* Reminders: did it, or not. */
function ReminderDetail({ plan, today, now, history, busy, actions }: {
  plan: Habit; today: string; now: Date; history: Row[]; busy: boolean; actions: DetailActions;
}) {
  const [period, setPeriod] = useState<"month" | "year">("month");
  const todayRows = history.filter((row) => row.day === today && !row.outsideDay);
  const doneToday = todayRows.filter((row) => row.status === "Done").length;
  const next = todayRows.find((row) => row.status === "Pending" && row.next);
  // Past doses count, and today's once answered or overdue.
  const counted = (row: Row) => !row.outsideDay && (row.day < today || row.status !== "Pending" || isOverdue(row, now));
  const missedRow = (row: Row) => counted(row) && row.status !== "Done";
  const lastMiss = history.find(missedRow);
  const firstDay = history.at(-1)?.day;
  const week = weekStart(today);
  const days = Array.from({ length: 7 }, (_, i) => moveDay(week, i));
  const summary = (rows: Row[]) => {
    const due = rows.filter(counted), done = due.filter((row) => row.status === "Done");
    const late = done.filter((row) => row.actualTime && row.time && !row.rolling)
      .map((row) => minutesOf(row.actualTime!) - minutesOf(row.time)).filter((m) => m > 0);
    return {
      due: due.length,
      done: done.length,
      percent: due.length ? Math.round((done.length * 100) / due.length) : 0,
      late: late.length ? Math.round(late.reduce((a, b) => a + b, 0) / late.length) : 0,
    };
  };
  const month = monthStart(today);
  const monthRows = history.filter((row) => row.day >= month);
  const yearStart = monthStart(moveDay(month, -334));
  const yearRows = history.filter((row) => row.day >= yearStart);
  const stats = summary(period === "month" ? monthRows : yearRows);
  const months = Array.from({ length: 12 }, (_, i) => {
    const d = dateObj(month); d.setUTCMonth(d.getUTCMonth() - 11 + i);
    const start = d.toISOString().slice(0, 10);
    const end = moveDay(monthStart(moveDay(start, 32)), -1);
    return { start, ...summary(history.filter((row) => row.day >= start && row.day <= end)) };
  });
  const lead = (dateObj(month).getUTCDay() + 6) % 7;
  const monthDays = Array.from({ length: daysBetween(month, moveDay(monthStart(moveDay(month, 32)), -1)) + 1 }, (_, i) => moveDay(month, i));
  const missed = monthRows.filter(missedRow);
  const [allMissed, setAllMissed] = useState(false);
  return (
    <>
      <div className="detail-hero">
        <Ring percent={todayRows.length ? (doneToday * 100) / todayRows.length : 0} big={doneToday + " of " + todayRows.length} small="today" />
        <div>
          <b>{next ? "Next at " + (next.time ? displayTime(next.time) : "any time") : todayRows.length ? "All done today" : "Not today"}</b>
          {todayRows.filter((row) => row.status === "Done" && row.actualTime).map((row) => (
            <small key={row.slot}>Done at {displayTime(row.actualTime!)}</small>
          ))}
          <small>{lastMiss ? "None missed since " + shortDay(moveDay(lastMiss.day, 1)) : firstDay ? "None missed since " + shortDay(firstDay) : ""}</small>
        </div>
      </div>
      {next && (
        <div className="today-actions">
          <button type="button" className="today-btn" disabled={busy} onClick={() => actions.onMark(next, "Skipped")}>{next.checkInStyle === "watched-missed" ? checkInLabel(next, "Skipped") : "Skip"}</button>
          <button type="button" className="today-btn" data-tone="primary" disabled={busy} onClick={() => actions.onMark(next, "Done")}>{next.checkInStyle === "watched-missed" ? checkInLabel(next, "Done") : "Done"}</button>
        </div>
      )}
      <section className="detail-card">
        <div className="detail-card-head"><h2>This week</h2><small>{summary(history.filter((row) => row.day >= week)).done} done</small></div>
        <div className="detail-week">
          {days.map((day) => {
            const rows = history.filter((row) => row.day === day && !row.outsideDay);
            const done = rows.filter((row) => row.status === "Done").length;
            const miss = rows.some(missedRow);
            return (
              <span key={day} data-future={day > today || undefined}>
                {day === today ? "Today" : weekdayNames[dateObj(day).getUTCDay()]}
                <b data-miss={miss || undefined}>{rows.length ? day > today ? "–" : done + "/" + rows.length : "–"}</b>
              </span>
            );
          })}
        </div>
      </section>
      <h2 className="detail-subhead">Report</h2>
      <div className="follow-tabs detail-tabs" role="tablist" aria-label="Report period">
        <button type="button" role="tab" aria-selected={period === "month"} onClick={() => setPeriod("month")}>This month</button>
        <button type="button" role="tab" aria-selected={period === "year"} onClick={() => setPeriod("year")}>12 months</button>
      </div>
      <div className="detail-stats">
        <div><b>{stats.due ? stats.percent + "%" : "–"}</b><small>done</small></div>
        <div><b>{stats.due - stats.done}</b><small>missed</small></div>
        <div><b>{stats.late ? stats.late + " min" : "–"}</b><small>late on average</small></div>
        <span>{stats.done} of {plural(stats.due, "time")} done {period === "month" ? "in " + monthName(today) + " so far" : "in the last 12 months"}.</span>
      </div>
      {period === "month" ? (
        <>
          <section className="detail-card">
            <div className="detail-card-head"><h2>{monthName(today)}</h2><small>Each bar is one time in the day</small></div>
            <div className="detail-month">
              {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => <small key={i}>{d}</small>)}
              {Array.from({ length: lead }, (_, i) => <span key={"blank" + i} />)}
              {monthDays.map((day) => {
                const rows = history.filter((row) => row.day === day && !row.outsideDay);
                return (
                  <span key={day} className="detail-day" data-today={day === today || undefined} aria-label={shortDay(day) + ": " + rows.filter((r) => r.status === "Done").length + " of " + rows.length + " done"}>
                    <span className="detail-day-bars">
                      {rows.slice(0, 6).map((row) => <i key={row.slot} data-status={day > today || (!counted(row) && row.status === "Pending") ? "later" : row.status} />)}
                    </span>
                    <small>{Number(day.slice(8))}</small>
                  </span>
                );
              })}
            </div>
            <div className="detail-legend"><span><i data-status="Done" />Done</span><span><i data-status="Skipped" />Missed or skipped</span><span><i data-status="later" />Not yet</span></div>
          </section>
          {missed.length > 0 && (
            <section className="detail-list">
              <h2>Missed this month ({missed.length})</h2>
              {missed.slice(0, allMissed ? 62 : 5).map((row) => (
                <div key={row.day + row.slot} className="detail-line">
                  <span>{shortDay(row.day)}{row.time ? " · " + displayTime(row.time) : ""}</span>
                  <small>{row.status === "Skipped" ? "Skipped" + (row.note ? ": " + row.note : "") : "No answer"}</small>
                </div>
              ))}
              {missed.length > 5 && (
                <button type="button" className="today-btn" onClick={() => setAllMissed((value) => !value)}>
                  {allMissed ? "Show fewer" : "Show all " + missed.length}
                </button>
              )}
            </section>
          )}
        </>
      ) : (
        <section className="detail-card">
          <div className="detail-card-head"><h2>Done each month</h2><small>{monthName(months[0].start, false)} to {monthName(months[11].start, false)}</small></div>
          <div className="detail-bars" role="img" aria-label={months.map((m) => monthName(m.start, false) + " " + (m.due ? m.percent + "%" : "none")).join(", ")}>
            {months.map((m) => (
              <span key={m.start}>
                <small>{m.due ? m.percent : ""}</small>
                <i style={{ height: (m.due ? Math.max(4, m.percent) : 0) + "%" }} data-low={m.due && m.percent < 90 || undefined} />
                <small>{displayDay(m.start, { month: "narrow" })}</small>
              </span>
            ))}
          </div>
          <small className="detail-note">Percent of times done. Lighter bars are below 90%.</small>
        </section>
      )}
      <div className="today-actions detail-downloads">
        <button type="button" className="today-btn" data-tone="outline" onClick={() => window.print()}><Printer size={16} aria-hidden="true" /> Print or PDF</button>
        <button type="button" className="today-btn" data-tone="outline" onClick={() => actions.onExport(plan, period === "month" ? monthRows : yearRows)}><Download size={16} aria-hidden="true" /> Excel file</button>
      </div>
    </>
  );
}
const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

/* Goals: an amount toward a target. */
function GoalDetail({ plan, today, history, progress, dayValue, busy, actions }: {
  plan: Habit; today: string; history: Row[]; progress?: GoalProgress; dayValue: (day: string) => number; busy: boolean; actions: DetailActions;
}) {
  const goal = plan.goal!;
  const row = history.find((item) => item.day === today);
  const value = progress?.value ?? 0, left = Math.max(0, goal.target - value);
  const minutes = isMinutes(goal.unit);
  const step = minutes && goal.target >= 15 ? 5 : counterStep(goal.target);
  const steps = [step, step * 2, step * 3];
  const week = weekStart(today);
  const days = Array.from({ length: 7 }, (_, i) => moveDay(week, i));
  const values = days.map((day) => (day > today ? 0 : dayValue(day)));
  const top = Math.max(goal.target * 1.3, ...values, 1);
  const month = monthStart(today);
  const monthDays = Array.from({ length: daysBetween(month, today) + 1 }, (_, i) => moveDay(month, i));
  const met = monthDays.filter((day) => dayValue(day) >= goal.target).length;
  let streak = 0;
  for (let day = dayValue(today) >= goal.target ? today : moveDay(today, -1); dayValue(day) >= goal.target && streak < 400; day = moveDay(day, -1)) streak++;
  return (
    <>
      <div className="detail-hero">
        <Ring percent={(value * 100) / goal.target} big={format(value)} small={"of " + format(goal.target) + " " + goal.unit} tone="highlight" />
        <div>
          <b>{left ? format(left) + " " + goal.unit + " to go" : "Goal reached"}</b>
          {progress?.steps ? <small>{progress.steps.toLocaleString("en-IN")} steps today</small> : null}
          {progress?.synced && <small>Synced from Health Connect</small>}
          <small>{streak ? plural(streak, "day") + " in a row" : "Start a streak today"}</small>
        </div>
      </div>
      {row && (
        <section className="detail-section">
          <h2>Log</h2>
          <div className="detail-log-buttons">
            <button type="button" className="today-btn" disabled={busy || !(row.status === "Done" && (row.measurement?.value ?? 0) > 0)} aria-label={"Remove " + step + " " + goal.unit} onClick={() => actions.onAdjust(row, -step)}><Minus size={16} aria-hidden="true" />{step}</button>
            {steps.map((amount) => (
              <button key={amount} type="button" className="today-btn" data-tone="outline" disabled={busy} aria-label={"Add " + amount + " " + goal.unit} onClick={() => actions.onAdjust(row, amount)}>
                <Plus size={16} aria-hidden="true" />{amount}
              </button>
            ))}
          </div>
          <small className="detail-note">In {goal.unit}.{progress?.synced ? " Walks from Health Connect are added for you." : ""}</small>
        </section>
      )}
      <section className="detail-card">
        <div className="detail-card-head"><h2>This week</h2><small>{values.filter((v, i) => days[i] <= today && v >= goal.target).length} of {days.filter((d) => d <= today).length} days met</small></div>
        <div className="detail-chart" role="img" aria-label={days.map((d, i) => weekdayNames[dateObj(d).getUTCDay()] + " " + format(values[i])).join(", ")}>
          {goal.period === "Day" && <span className="detail-target" style={{ bottom: (goal.target / top) * 100 + "%" }} />}
          {days.map((day, i) => (
            <i key={day} style={{ height: (values[i] / top) * 100 + "%" }} data-met={values[i] >= goal.target || undefined} data-today={day === today || undefined} />
          ))}
        </div>
        <div className="detail-week detail-week-labels">
          {days.map((day, i) => (
            <span key={day}>{day === today ? "Today" : weekdayNames[dateObj(day).getUTCDay()]}<b>{day > today ? "–" : format(values[i])}</b></span>
          ))}
        </div>
        {goal.period === "Day" && <small className="detail-note">Red line: your {format(goal.target)} {goal.unit} goal. Dark bars: goal met.</small>}
      </section>
      <div className="detail-stats detail-stats-light">
        <div><b>{met}</b><small>days met in {monthName(today, false)}</small></div>
        <div><b>{format(monthDays.reduce((total, day) => total + dayValue(day), 0))}</b><small>{goal.unit} this month</small></div>
        <div><b>{streak}</b><small>day streak</small></div>
      </div>
    </>
  );
}

/* Learning: learn and practise, with a note each time. */
function LearningDetail({ plan, today, history, dayValue, busy, startLog, actions }: {
  plan: Habit; today: string; history: Row[]; dayValue: (day: string) => number; busy: boolean; startLog?: boolean; actions: DetailActions;
}) {
  const row = history.find((item) => item.day === today);
  const [logging, setLogging] = useState(Boolean(startLog && row));
  const learnTarget = plan.goal && isMinutes(plan.goal.unit) ? plan.goal.target : 0;
  const practiseTarget = plan.practise ?? 0;
  const learnt = (day: string) => dayValue(day);
  const practised = (day: string) => history.find((item) => item.day === day)?.practised ?? 0;
  const nextStep = history.find((item) => item.status === "Done" && item.nextStep)?.nextStep;
  const week = weekStart(today);
  const days = Array.from({ length: 7 }, (_, i) => moveDay(week, i));
  const log = useMemo(() => history.filter((item) => item.status === "Done").flatMap((item) => {
    const sessions = item.sessions?.length
      ? [...item.sessions].reverse().map((session) => ({ day: item.day, ...session }))
      : [{ day: item.day, kind: "learn" as const, minutes: item.measurement?.value ?? 0, note: item.note, at: item.actualTime }];
    return sessions.filter((session) => session.note || session.minutes);
  }).slice(0, 30), [history]);
  const bar = (name: string, value: number, target: number) => (
    <div className="detail-part">
      <div><b>{name}</b><span>{format(value)}{target ? " of " + target : ""} min</span></div>
      {target > 0 && <div className="today-bar"><i style={{ width: Math.min(100, (value * 100) / target) + "%" }} /></div>}
    </div>
  );
  return (
    <>
      <div className="detail-hero detail-hero-stack">
        <small className="detail-eyebrow">Today</small>
        {bar("Learn", learnt(today), learnTarget)}
        {practiseTarget > 0 && bar("Practise", practised(today), practiseTarget)}
        {nextStep && <div className="detail-next"><small>Next step, from your last session</small><b>{nextStep}</b></div>}
        {row && <button type="button" className="today-btn detail-cta" disabled={busy} onClick={() => setLogging(true)}>Log a session</button>}
      </div>
      <section className="detail-card">
        <div className="detail-card-head"><h2>This week</h2><small>Learn {days.filter((d) => d <= today && learnt(d) >= Math.max(1, learnTarget)).length} of {days.filter((d) => d <= today).length}{practiseTarget ? " · Practise " + days.filter((d) => d <= today && practised(d) >= practiseTarget).length : ""}</small></div>
        <div className="detail-grid">
          <span />{days.map((d) => <small key={d}>{weekdayNames[dateObj(d).getUTCDay()].slice(0, 1)}</small>)}
          <b>Learn</b>{days.map((d) => <i key={d} data-state={d > today ? "later" : learnt(d) >= Math.max(1, learnTarget) ? "met" : learnt(d) > 0 ? "part" : "none"} />)}
          {practiseTarget > 0 && <><b>Practise</b>{days.map((d) => <i key={d} data-state={d > today ? "later" : practised(d) >= practiseTarget ? "met" : practised(d) > 0 ? "part" : "none"} />)}</>}
        </div>
      </section>
      <section className="detail-list">
        <h2>Learning log</h2>
        {log.length ? log.map((entry, i) => (
          <div key={entry.day + i} className="detail-entry">
            <div><small>{entry.day === today ? "Today" : shortDay(entry.day)}{entry.at ? ", " + displayTime(entry.at) : ""}{entry.minutes ? " · " + entry.minutes + " min" : ""}</small><b data-kind={entry.kind}>{entry.kind === "practise" ? "Practise" : "Learn"}</b></div>
            {entry.note && <p>{entry.note}</p>}
          </div>
        )) : <p className="follow-empty">Log a session to start your learning log.</p>}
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
