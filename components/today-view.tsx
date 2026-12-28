"use client";
import { Bell, Check, ChevronRight, Droplet, GraduationCap, Minus, Pill, Plus, Target } from "lucide-react";
import { counterStep } from "@/components/goal-counters";
import { checkInLabel } from "@/lib/check-in-labels";
import { displayDay, displayTime, isOverdue, isTask, wantsLog, type Row } from "@/lib/habits";

export type GoalProgress = { value: number; synced: boolean; steps?: number;
  /** The phone already counts today's steps, so adding by hand would change nothing. */
  phoneCounts?: boolean };
export type FollowUpSummary = { due: number; first?: { title: string; overdueDays: number } };

// Reminders (did it or not), goals (an amount toward a target), learning, and what to chase today.
export function TodayView({
  today,
  now,
  rows,
  busy,
  followUps,
  goalProgress,
  onMark,
  onAdjust,
  onOpen,
  onLog,
  onFollowUps,
  onAdd,
  onSound,
}: {
  today: string;
  now: Date;
  rows: Row[];
  busy: boolean;
  followUps: FollowUpSummary;
  goalProgress: (row: Row) => GoalProgress;
  onMark: (row: Row, status: string) => void;
  onAdjust: (row: Row, delta: number) => void;
  onOpen: (row: Row) => void;
  onLog: (row: Row) => void;
  onFollowUps: () => void;
  onAdd: () => void;
  onSound: () => void;
}) {
  const visible = rows.filter((row) => !isTask(row) && !row.outsideDay);
  const learning = visible.filter((row) => wantsLog(row));
  const goals = visible.filter((row) => row.goal && !wantsLog(row));
  const reminderRows = visible.filter((row) => !row.goal && !wantsLog(row));
  // One card per reminder, holding all of its doses for the day.
  const reminders = [...new Map(reminderRows.map((row) => [row.id, reminderRows.filter((r) => r.id === row.id)])).values()];
  const doses = reminderRows.length, dosesDone = reminderRows.filter((row) => row.status !== "Pending").length;
  const goalsMet = goals.filter((row) => goalProgress(row).value >= row.goal!.target).length;
  const empty = !reminders.length && !goals.length && !learning.length;

  return (
    <div className="today">
      <div className="today-head today-head-row">
        <div>
          <h1>Today</h1>
          <span>{displayDay(today, { weekday: "long", day: "numeric", month: "long" })}</span>
        </div>
        <button type="button" className="today-sound" aria-label="Reminder sound" title="Reminder sound" onClick={onSound}>
          <Bell size={20} aria-hidden="true" />
        </button>
      </div>

      {!empty && (
        <div className="today-tiles">
          <div className="today-tile" data-tone="dark">
            <small>Reminders</small>
            <b>{dosesDone} of {doses}</b>
            <small>done today</small>
          </div>
          <div className="today-tile">
            <small>Goals</small>
            <b>{goalsMet} of {goals.length}</b>
            <small>reached today</small>
          </div>
        </div>
      )}

      {empty && (
        <div className="today-empty">
          <b>Nothing planned for today</b>
          <p>Add a reminder for something to do on time, like a medicine, or a goal to build up to, like walking.</p>
          <button type="button" className="today-btn" data-tone="accent" onClick={onAdd}><Plus size={18} aria-hidden="true" /> Add</button>
        </div>
      )}

      {reminders.length > 0 && (
        <section className="today-section" aria-labelledby="today-reminders">
          <div className="today-section-head"><h2 id="today-reminders">Reminders</h2><small>Tap a name for details</small></div>
          {reminders.map((group) => {
            const first = group[0];
            const next = group.find((row) => row.status === "Pending" && row.next);
            const due = next ? isOverdue(next, now) : false;
            const done = group.filter((row) => row.status === "Done").length;
            const several = group.length > 1;
            const last = group.filter((row) => row.status === "Done" && row.actualTime).at(-1);
            return (
              <article key={first.id} className="today-card" data-due={due || undefined}>
                <div className="today-card-row">
                  <span className="today-icon" data-tone={due ? "due" : undefined} aria-hidden="true">
                    {due ? <Bell size={19} /> : /medic|tablet|pill|bp\b|essence|drop|vitamin/i.test(first.title) ? <Pill size={19} /> : <Check size={19} />}
                  </span>
                  <button type="button" className="today-name" onClick={() => onOpen(first)}>
                    <b>{first.title}</b>
                    <small>
                      {next
                        ? (next.time ? displayTime(next.time) : "Any time") +
                          (due ? " · due now" : "") +
                          (several && next.rolling && last ? " · counted from " + displayTime(last.actualTime!) : "")
                        : several ? "All done for today" : statusText(first)}
                    </small>
                  </button>
                  {several
                    ? <span className="today-count">{done} of {group.length}</span>
                    : first.status !== "Pending" && <span className="today-chip" data-status={first.status}>{first.status === "Done" && <Check size={13} aria-hidden="true" />}{checkInLabel(first, first.status)}</span>}
                </div>
                {several && (
                  <div className="today-doses" aria-label={done + " of " + group.length + " done"}>
                    {group.map((row) => <i key={row.slot} data-status={row.status} />)}
                  </div>
                )}
                {next && (
                  <div className="today-actions">
                    <button type="button" className="today-btn" disabled={busy} onClick={() => onMark(next, "Skipped")}>
                      {next.checkInStyle === "watched-missed" ? checkInLabel(next, "Skipped") : "Skip"}
                    </button>
                    <button type="button" className="today-btn" data-tone="primary" disabled={busy} onClick={() => onMark(next, "Done")}>
                      {next.checkInStyle === "watched-missed" ? checkInLabel(next, "Done") : "Done"}
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </section>
      )}

      {goals.length > 0 && (
        <section className="today-section" aria-labelledby="today-goals">
          <div className="today-section-head"><h2 id="today-goals">Goals</h2><small>Build up to a target</small></div>
          {goals.map((row) => {
            const goal = row.goal!, progress = goalProgress(row);
            const percent = Math.min(100, Math.round((progress.value * 100) / goal.target));
            const step = /^(?:min|mins|minute|minutes)$/i.test(goal.unit) && goal.target >= 15 ? 5 : counterStep(goal.target);
            const left = Math.max(0, goal.target - progress.value);
            return (
              <article key={row.id + row.slot} className="today-card">
                <div className="today-card-row">
                  <span className="today-icon" data-tone="solid" aria-hidden="true">
                    {/water|glass/i.test(row.title + goal.unit) ? <Droplet size={19} /> : <Target size={19} />}
                  </span>
                  <button type="button" className="today-name" onClick={() => onOpen(row)}>
                    <b>{row.title}</b>
                    <small>
                      {format(progress.value)} of {format(goal.target)} {goal.unit}
                      {goal.period !== "Day" ? " this " + goal.period.toLowerCase() : ""}
                      {progress.steps ? " · " + progress.steps.toLocaleString("en-IN") + " steps" : ""}
                    </small>
                  </button>
                  <b className="today-percent">{percent}%</b>
                </div>
                <div className="today-bar" aria-hidden="true"><i style={{ width: percent + "%" }} /></div>
                <div className="today-meta">
                  <small>{progress.synced ? "Synced from Health Connect" : left ? format(left) + " " + goal.unit + " to go" : "Goal reached"}</small>
                </div>
                {!progress.phoneCounts && <div className="today-actions">
                  <button type="button" className="today-btn" disabled={busy || !(row.status === "Done" && (row.measurement?.value ?? 0) > 0)}
                    aria-label={"Remove " + step + " " + goal.unit + " from " + row.title} onClick={() => onAdjust(row, -step)}>
                    <Minus size={16} aria-hidden="true" /> {step.toLocaleString("en-IN")}
                  </button>
                  <button type="button" className="today-btn" data-tone="outline" disabled={busy}
                    aria-label={"Add " + step + " " + goal.unit + " to " + row.title} onClick={() => onAdjust(row, step)}>
                    <Plus size={16} aria-hidden="true" /> {step.toLocaleString("en-IN")}{/^(?:min|mins|minute|minutes)$/i.test(goal.unit) ? " min" : ""}
                  </button>
                </div>}
              </article>
            );
          })}
        </section>
      )}

      {learning.length > 0 && (
        <section className="today-section" aria-labelledby="today-learning">
          <div className="today-section-head"><h2 id="today-learning">Learning</h2><small>Learn and practise</small></div>
          {learning.map((row) => {
            const learnt = row.goal ? goalProgress(row).value : 0;
            const part = (name: string, value: number, target: number) => (
              <div className="today-part" key={name}>
                <span><b>{name}</b><small>{format(value)}{target ? " / " + format(target) : ""} min</small></span>
                {target > 0 && <span className="today-bar" aria-hidden="true"><i style={{ width: Math.min(100, (value * 100) / target) + "%" }} /></span>}
              </div>
            );
            const minutes = row.goal && /^(?:min|mins|minute|minutes)$/i.test(row.goal.unit);
            return (
              <article key={row.id + row.slot} className="today-card">
                <div className="today-card-row">
                  <span className="today-icon" data-tone="solid" aria-hidden="true"><GraduationCap size={19} /></span>
                  <button type="button" className="today-name" onClick={() => onOpen(row)}>
                    <b>{row.title}</b>
                    <small>
                      {row.status === "Done" ? (row.sessions?.length ? plural(row.sessions.length, "session") + " today" : "Session logged") : row.time ? displayTime(row.time) : "Any time today"}
                      {row.nextStep ? " · next: " + row.nextStep : ""}
                    </small>
                  </button>
                </div>
                {(minutes || row.practise) && (
                  <div className="today-parts">
                    {minutes && part("Learn", learnt, row.goal!.target)}
                    {row.practise ? part("Practise", row.practised ?? 0, row.practise) : null}
                  </div>
                )}
                <div className="today-actions">
                  <button type="button" className="today-btn" data-tone="primary" disabled={busy} onClick={() => onLog(row)}>
                    Log a session
                  </button>
                </div>
              </article>
            );
          })}
        </section>
      )}

      {followUps.due > 0 && (
        <button type="button" className="today-follow" onClick={onFollowUps}>
          <i aria-hidden="true" />
          <span>
            <b>{followUps.first ? "Follow up: " + followUps.first.title : "Follow-ups"}</b>
            <small>
              {followUps.first && followUps.first.overdueDays > 0 ? "Overdue by " + plural(followUps.first.overdueDays, "day") + " · " : ""}
              {plural(followUps.due, "follow-up")} to chase
            </small>
          </span>
          <ChevronRight size={18} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

function statusText(row: Row) {
  if (row.status === "Done") return (row.time ? displayTime(row.time) + " · " : "") + (row.actualTime ? "done at " + displayTime(row.actualTime) : "done");
  if (row.status === "Skipped") return (row.time ? displayTime(row.time) + " · " : "") + "skipped";
  return row.time ? displayTime(row.time) : "Any time today";
}
const format = (value: number) => (Number.isInteger(value) ? value : Math.round(value * 10) / 10).toLocaleString("en-IN");
export const plural = (n: number, word: string) => n + " " + word + (n === 1 ? "" : "s");
