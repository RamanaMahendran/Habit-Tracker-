"use client";
import { useState } from "react";
import { Plus } from "lucide-react";
import { plural } from "@/components/today-view";
import { dateObj, displayDay, reminderDay, type Habit, type Row } from "@/lib/habits";

export type FollowUpItem = { plan: Habit; row?: Row };
type Tab = "chase" | "waiting" | "done";
const daysBetween = (from: string, to: string) => Math.round((dateObj(to).getTime() - dateObj(from).getTime()) / 86_400_000);
const shortDay = (day: string) => displayDay(day, { weekday: "short", day: "numeric", month: "short" });

// Things waiting on other people: chase the ones that are due, wait on the rest.
export function FollowUps({
  today,
  open,
  done,
  busy,
  onFollowedUp,
  onDone,
  onEdit,
  onAdd,
}: {
  today: string;
  open: FollowUpItem[];
  done: Row[];
  busy: boolean;
  onFollowedUp: (item: FollowUpItem) => void;
  onDone: (item: FollowUpItem) => void;
  onEdit: (plan: Habit) => void;
  onAdd: () => void;
}) {
  const due = (item: FollowUpItem) => (item.row ? reminderDay(item.row) : item.plan.start);
  const chase = open.filter((item) => !due(item) || due(item) <= today);
  const waiting = open.filter((item) => due(item) && due(item) > today);
  const [tab, setTab] = useState<Tab>(chase.length ? "chase" : "waiting");
  const tabs: [Tab, string][] = [["chase", "Chase (" + chase.length + ")"], ["waiting", "Waiting (" + waiting.length + ")"], ["done", "Done"]];
  const list = tab === "chase" ? chase : tab === "waiting" ? waiting : [];
  return (
    <div className="follow">
      <div className="today-head">
        <h1>Follow-ups</h1>
        <span>Things waiting on other people</span>
      </div>
      <div className="follow-tabs" role="tablist" aria-label="Follow-ups">
        {tabs.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>{label}</button>
        ))}
      </div>
      {tab !== "done" && !list.length && (
        <p className="follow-empty">{tab === "chase" ? "Nothing to chase today." : "Nothing waiting."}</p>
      )}
      {list.map((item) => {
        const when = due(item), late = when ? daysBetween(when, today) : 0;
        return (
          <article key={item.plan.id} className="today-card follow-card" data-due={tab === "chase" || undefined}>
            <button type="button" className="today-name" onClick={() => onEdit(item.plan)}>
              <b>{item.plan.title}</b>
              {item.plan.planNote && <small>{item.plan.planNote}</small>}
              <small className="follow-when" data-late={late > 0 || undefined}>
                {!when ? "No date yet" : late > 0 ? "Overdue by " + plural(late, "day") : late === 0 ? "Follow up today" : "Follow up on " + shortDay(when)}
              </small>
            </button>
            <div className="today-actions">
              {tab === "chase" && (
                <button type="button" className="today-btn" data-tone="outline" disabled={busy} onClick={() => onFollowedUp(item)}>
                  I followed up
                </button>
              )}
              <button type="button" className="today-btn" data-tone="primary" disabled={busy} onClick={() => onDone(item)}>Done</button>
            </div>
            {tab === "chase" && <small className="follow-hint">“I followed up” asks you again in 3 days.</small>}
          </article>
        );
      })}
      {tab === "done" && (
        done.length
          ? done.slice(0, 30).map((row) => (
            <article key={row.id + row.day} className="today-card follow-card">
              <button type="button" className="today-name" onClick={() => onEdit(row)}>
                <b className="follow-done">{row.title}</b>
                <small>{row.status === "Done" ? "Done" : "Dropped"} · {shortDay(reminderDay(row))}</small>
              </button>
            </article>
          ))
          : <p className="follow-empty">Nothing finished yet.</p>
      )}
      <button type="button" className="follow-add" onClick={onAdd}><Plus size={17} aria-hidden="true" /> New follow-up</button>
    </div>
  );
}
