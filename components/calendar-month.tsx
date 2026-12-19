"use client";
import { useMemo } from "react";
import { Check, SkipForward } from "lucide-react";
import { dateObj, displayDay, displayTime, moveDay, type Row } from "@/lib/habits";
import { calendarState, calendarStateLabel } from "@/components/calendar-view";

const MAX_CHIPS = 3;
const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const byTime = (a: Row, b: Row) => (a.time || "").localeCompare(b.time || "") || a.title.localeCompare(b.title);

// Month overview: a chip per check-in, a "+n more" link for crowded days, and a
// tap on any date to open it in Day view.
export function MonthView({
  anchor, rowsFor, today, now, onPickDay, onOpen,
}: {
  anchor: string;
  rowsFor: (day: string) => Row[];
  today: string;
  now: Date;
  onPickDay: (day: string) => void;
  onOpen: (row: Row) => void;
}) {
  const month = anchor.slice(0, 7);
  const cells = useMemo(() => {
    const first = month + "-01";
    const lead = (dateObj(first).getUTCDay() + 6) % 7;
    const length = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
    const start = moveDay(first, -lead);
    return Array.from({ length: Math.ceil((lead + length) / 7) * 7 }, (_, i) => {
      const day = moveDay(start, i);
      return { day, inMonth: day.startsWith(month), rows: rowsFor(day).slice().sort(byTime) };
    });
  }, [month, rowsFor]);

  return (
    <section className="calendar cal-month" aria-label="Month calendar">
      <div className="cal-month-head" aria-hidden="true">
        {weekdays.map((name) => <span key={name}>{name}</span>)}
      </div>
      <div className="cal-month-grid">
        {cells.map(({ day, inMonth, rows }) => (
          <div key={day} className="cal-month-cell" data-out={!inMonth || undefined} data-today={day === today || undefined}>
            <button
              type="button"
              className="cal-month-date"
              aria-current={day === today ? "date" : undefined}
              aria-label={"Open " + displayDay(day, { weekday: "long", day: "numeric", month: "long" })}
              onClick={() => onPickDay(day)}
            >
              {Number(day.slice(-2))}
            </button>
            {rows.slice(0, MAX_CHIPS).map((row) => {
              const state = calendarState(row, now, today);
              return (
                <button
                  type="button"
                  key={`${row.id}|${row.day}|${row.slot}`}
                  className="cal-chip"
                  data-category={row.category}
                  data-state={state}
                  onClick={() => onOpen(row)}
                  aria-label={`${row.time ? displayTime(row.time) : "Any time"}, ${row.title}, ${calendarStateLabel[state]}`}
                >
                  {state === "done" && <Check size={11} aria-hidden="true" />}
                  {state === "skipped" && <SkipForward size={11} aria-hidden="true" />}
                  <span>{row.time && !row.outsideDay ? displayTime(row.time).replace(":00", "").replace(" ", "").toLowerCase() + " " : ""}{row.title}</span>
                </button>
              );
            })}
            {rows.length > MAX_CHIPS && (
              <button type="button" className="cal-more" onClick={() => onPickDay(day)}>
                +{rows.length - MAX_CHIPS} more
              </button>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

// Agenda: the next days that have something planned, as a plain list.
export function AgendaView({
  start, count, rowsFor, today, now, onPickDay, onOpen,
}: {
  start: string;
  count: number;
  rowsFor: (day: string) => Row[];
  today: string;
  now: Date;
  onPickDay: (day: string) => void;
  onOpen: (row: Row) => void;
}) {
  const groups = useMemo(
    () => Array.from({ length: count }, (_, i) => moveDay(start, i))
      .map((day) => ({ day, rows: rowsFor(day).slice().sort(byTime) }))
      .filter((group) => group.rows.length),
    [start, count, rowsFor],
  );
  return (
    <section className="calendar cal-agenda" aria-label="Agenda">
      {groups.length === 0 && <p className="empty">Nothing planned in these {count} days.</p>}
      {groups.map(({ day, rows }) => (
        <div key={day} className="cal-agenda-day">
          <button type="button" className="cal-agenda-date" data-today={day === today || undefined} onClick={() => onPickDay(day)}>
            <strong>{Number(day.slice(-2))}</strong>
            <span>{displayDay(day, { weekday: "short", month: "short" })}</span>
          </button>
          <ul>
            {rows.map((row) => {
              const state = calendarState(row, now, today);
              return (
                <li key={`${row.id}|${row.day}|${row.slot}`}>
                  <button type="button" data-category={row.category} data-state={state} onClick={() => onOpen(row)}>
                    <time>{row.time && !row.outsideDay ? displayTime(row.time) : "Any time"}</time>
                    <span className="cal-agenda-title">{row.title}</span>
                    <small>{calendarStateLabel[state]}</small>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </section>
  );
}
