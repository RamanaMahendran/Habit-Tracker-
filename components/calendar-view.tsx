"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Check, SkipForward } from "lucide-react";
import { DEFAULT_DURATION, displayDay, displayTime, indiaTime, isOverdue, isTask, type Row } from "@/lib/habits";
import { minutes } from "@/lib/interval";

// A business-calendar style schedule: hours down the side, one column per day,
// and every habit or task check-in as a block at its time. Habits have no
// length, so each block covers half an hour; blocks that overlap sit side by side.
const SLOT = 30;
const STEP = 15;
const lengthOf = (row: Row) => row.duration ?? DEFAULT_DURATION;
const clock = (total: number) =>
  String(Math.floor(total / 60) % 24).padStart(2, "0") + ":" + String(total % 60).padStart(2, "0");
const hourLabel = (hour: number) =>
  hour % 24 === 0 ? "12 AM" : `${hour % 12 || 12} ${hour % 24 < 12 ? "AM" : "PM"}`;
const rowKey = (row: Row) => `${row.id}|${row.day}|${row.slot}`;

type Placed = { row: Row; start: number; length: number; column: number; columns: number };

function place(rows: Row[]): Placed[] {
  const timed = rows
    .map((row) => ({ row, start: minutes(row.time) }))
    .sort((a, b) => a.start - b.start || a.row.title.localeCompare(b.row.title));
  const placed: Placed[] = [];
  let cluster: Placed[] = [];
  let clusterEnd = -1;
  const close = () => {
    const columns = Math.max(1, ...cluster.map((item) => item.column + 1));
    for (const item of cluster) item.columns = columns;
    cluster = [];
  };
  for (const { row, start } of timed) {
    if (start >= clusterEnd) close();
    const busy = new Set(cluster.filter((item) => item.start + item.length > start).map((item) => item.column));
    let column = 0;
    while (busy.has(column)) column++;
    const length = lengthOf(row);
    const item = { row, start, length, column, columns: 1 };
    cluster.push(item);
    placed.push(item);
    clusterEnd = Math.max(clusterEnd, start + length);
  }
  close();
  return placed;
}

export function calendarState(row: Row, now: Date, today: string) {
  if (row.status === "Done") return "done";
  if (row.status === "Skipped") return "skipped";
  if (row.day < today) return "missed";
  return isOverdue(row, now) ? "overdue" : "upcoming";
}

export const calendarStateLabel: Record<string, string> = {
  done: "Done",
  skipped: "Skipped",
  missed: "Not recorded",
  overdue: "Due now",
  upcoming: "Upcoming",
};

export function CalendarView({
  days,
  rowsFor,
  today,
  now,
  onOpen,
  onPickDay,
  onCreate,
  canMove,
  onMove,
  canResize,
  onResize,
}: {
  days: string[];
  rowsFor: (day: string) => Row[];
  today: string;
  now: Date;
  onOpen: (row: Row) => void;
  onPickDay?: (day: string) => void;
  /** Called when an empty time slot is tapped. */
  onCreate?: (day: string, time: string) => void;
  /** Which check-ins can be dragged to another time or day. */
  canMove?: (row: Row) => boolean;
  onMove?: (row: Row, day: string, time: string) => void;
  /** Which check-ins can be stretched by dragging their bottom edge. */
  canResize?: (row: Row) => boolean;
  onResize?: (row: Row, minutes: number) => void;
}) {
  const columns = useMemo(
    () => days.map((day) => {
      const all = rowsFor(day);
      const timed = all.filter((row) => row.time && !row.outsideDay);
      return { day, timed: place(timed), untimed: all.filter((row) => !row.time || row.outsideDay) };
    }),
    [days, rowsFor],
  );
  // Show 6 AM to 11 PM, widened to fit anything earlier or later.
  const times = columns.flatMap((column) => column.timed.map((item) => item.start));
  const first = Math.min(6, ...times.map((t) => Math.floor(t / 60)));
  const last = Math.max(23, ...columns.flatMap((column) => column.timed.map((item) => Math.ceil((item.start + item.length) / 60))));
  const hours = Array.from({ length: last - first }, (_, i) => first + i);
  const nowMinutes = minutes(indiaTime(now));
  const showsToday = days.includes(today);
  const scroller = useRef<HTMLDivElement>(null);
  // The block being moved, shown as a ghost at the spot where it would land.
  const [drag, setDrag] = useState<{ key: string; row: Row; day: string; start: number; length: number } | null>(null);
  const suppressClick = useRef(false);
  // The block being stretched, so it follows the pointer before the change is saved.
  const [resizing, setResizing] = useState<{ key: string; length: number } | null>(null);
  // Turns a pointer position in a day column into the quarter hour it falls in.
  const slotAt = (column: HTMLElement, clientY: number) => {
    const rect = column.getBoundingClientRect();
    const slots = hours.length * (60 / STEP);
    const index = Math.min(slots - 1, Math.max(0, Math.floor(((clientY - rect.top) / rect.height) * slots)));
    return clock(first * 60 + index * STEP);
  };
  // Moves a block with a mouse, pen or finger. A mouse starts after a few pixels of
  // movement, a finger after a short hold so the page can still be scrolled.
  const startMove = (event: React.PointerEvent<HTMLElement>, row: Row, day: string, start: number, length: number) => {
    if (event.button !== 0 || !onMove || !canMove?.(row)) return;
    if ((event.target as HTMLElement).closest(".cal-resize")) return;
    const key = rowKey(row);
    const touch = event.pointerType === "touch";
    const origin = { x: event.clientX, y: event.clientY };
    const column = event.currentTarget.closest<HTMLElement>(".cal-col")!;
    const hourPx = column.getBoundingClientRect().height / hours.length;
    const grab = event.clientY - event.currentTarget.getBoundingClientRect().top;
    let active = false;
    let target = { day, start };
    const track = (x: number, y: number) => {
      const under = document.elementFromPoint(x, y)?.closest<HTMLElement>(".cal-col[data-day]");
      const col = under ?? column;
      const rect = col.getBoundingClientRect();
      const raw = first * 60 + ((y - grab - rect.top) / hourPx) * 60;
      const snapped = Math.round(raw / STEP) * STEP;
      target = {
        day: under?.dataset.day ?? target.day,
        start: Math.min(last * 60 - length, Math.max(first * 60, snapped)),
      };
      setDrag({ key, row, day: target.day, start: target.start, length });
    };
    const timer = touch ? setTimeout(() => { active = true; track(origin.x, origin.y); }, 350) : undefined;
    const block = (e: Event) => { if (active) e.preventDefault(); };
    const move = (e: PointerEvent) => {
      if (!active) {
        if (Math.hypot(e.clientX - origin.x, e.clientY - origin.y) < 6) return;
        if (touch) return stop(false);
        active = true;
      }
      track(e.clientX, e.clientY);
    };
    const up = () => stop(true);
    const stop = (drop: boolean) => {
      clearTimeout(timer);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("touchmove", block);
      window.removeEventListener("contextmenu", block);
      const moved = drop && active;
      setDrag(null);
      if (moved) {
        suppressClick.current = true;
        setTimeout(() => { suppressClick.current = false; }, 60);
        if (target.day !== day || target.start !== start) onMove(row, target.day, clock(target.start));
      }
    };
    const cancel = () => stop(false);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("touchmove", block, { passive: false });
    window.addEventListener("contextmenu", block);
  };
  const scrolledFor = useRef("");

  // Open at the current hour on today, or at the first check-in on other days.
  useEffect(() => {
    const key = days.join(",");
    if (!scroller.current || scrolledFor.current === key) return;
    scrolledFor.current = key;
    const target = showsToday ? nowMinutes - 60 : (Math.min(...times, 8 * 60) - 30);
    const hourHeight = scroller.current.querySelector<HTMLElement>(".cal-hour")?.offsetHeight ?? 56;
    scroller.current.scrollTop = Math.max(0, ((target - first * 60) / 60) * hourHeight);
  }, [days, showsToday, nowMinutes, times, first]);

  const anyUntimed = columns.some((column) => column.untimed.length > 0);
  const week = days.length > 1;

  return (
    <section className={"calendar" + (week ? " calendar-week" : "")} aria-label="Calendar">
      {week && <p className="cal-swipe-note">Swipe to see the full week · tap a date for Day view</p>}
      <div className="cal-scroll" ref={scroller} tabIndex={0} aria-label={week ? "Scrollable week schedule" : "Scrollable day schedule"} role="region">
      <div className="cal-canvas">
      <div className="cal-head" style={{ ["--days" as string]: days.length }}>
        <span className="cal-gutter" aria-hidden="true">IST</span>
        {days.map((day) => {
          const label = (
            <>
              <small>{displayDay(day, { weekday: "short" })}</small>
              <strong>{Number(day.slice(-2))}</strong>
            </>
          );
          return week && onPickDay ? (
            <button
              key={day}
              className="cal-day-name"
              aria-current={day === today ? "date" : undefined}
              aria-label={"Open " + displayDay(day, { weekday: "long", day: "numeric", month: "long" })}
              onClick={() => onPickDay(day)}
            >
              {label}
            </button>
          ) : (
            <div key={day} className="cal-day-name" aria-current={day === today ? "date" : undefined}>
              {label}
            </div>
          );
        })}
      </div>
      {anyUntimed && (
        <div className="cal-allday" style={{ ["--days" as string]: days.length }}>
          <span className="cal-gutter">Any time</span>
          {columns.map(({ day, untimed }) => (
            <div key={day} className="cal-allday-cell">
              {untimed.map((row) => {
                const state = calendarState(row, now, today);
                return (
                  <button
                    key={rowKey(row)}
                    className="cal-chip"
                    data-category={row.category}
                    data-state={state}
                    onClick={() => onOpen(row)}
                    aria-label={`${row.title}, any time, ${calendarStateLabel[state]}`}
                  >
                    {state === "done" && <Check size={12} aria-hidden="true" />}
                    {row.title}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      )}
        <div className="cal-grid" style={{ ["--days" as string]: days.length, ["--hours" as string]: hours.length }}>
          <div className="cal-gutter cal-times" aria-hidden="true">
            {hours.map((hour) => (
              <span className="cal-hour" key={hour}>
                {hourLabel(hour)}
              </span>
            ))}
          </div>
          {columns.map(({ day, timed }) => (
            <div
              key={day}
              className="cal-col"
              data-today={day === today || undefined}
              data-day={day}
              data-creatable={onCreate ? true : undefined}
              onClick={(event) => {
                if (!onCreate || suppressClick.current || (event.target as HTMLElement).closest(".cal-event")) return;
                onCreate(day, slotAt(event.currentTarget, event.clientY));
              }}
            >
              {drag && drag.day === day && (
                <div
                  className="cal-event cal-ghost"
                  data-category={drag.row.category}
                  aria-hidden="true"
                  style={{
                    top: `calc(${(drag.start - first * 60) / 60} * var(--hour))`,
                    height: `calc(${drag.length / 60} * var(--hour) - 2px)`,
                    left: "2px",
                    width: "calc(100% - 4px)",
                  }}
                >
                  <span className="cal-event-title">{drag.row.title}</span>
                  <small>{displayTime(clock(drag.start))} – {displayTime(clock(drag.start + drag.length))}</small>
                </div>
              )}
              {hours.map((hour) => <span className="cal-hour" key={hour} aria-hidden="true" />)}
              {day === today && nowMinutes >= first * 60 && nowMinutes <= last * 60 && (
                <span
                  className="cal-now"
                  style={{ top: `calc(${(nowMinutes - first * 60) / 60} * var(--hour))` }}
                  aria-label={"Now, " + displayTime(indiaTime(now))}
                />
              )}
              {timed.map(({ row, start, length: saved, column, columns: count }) => {
                const state = calendarState(row, now, today);
                const key = rowKey(row);
                const length = resizing?.key === key ? resizing.length : saved;
                const resizable = !!onResize && !!canResize?.(row);
                return (
                  <button
                    key={rowKey(row)}
                    className="cal-event"
                    data-category={row.category}
                    data-state={state}
                    style={{
                      top: `calc(${(start - first * 60) / 60} * var(--hour))`,
                      height: `calc(${length / 60} * var(--hour) - 2px)`,
                      left: `calc(${(column * 100) / count}% + 2px)`,
                      width: `calc(${100 / count}% - 4px)`,
                    }}
                    data-movable={canMove?.(row) || undefined}
                    data-dragging={drag?.key === key || undefined}
                    onPointerDown={(event) => startMove(event, row, day, start, saved)}
                    onClick={() => {
                      if (!suppressClick.current) onOpen(row);
                    }}
                    aria-label={`${displayTime(row.time)} to ${displayTime(clock(start + length))}, ${row.title}${isTask(row) ? ", task" : ""}, ${calendarStateLabel[state]}`}
                  >
                    <span className="cal-event-title">
                      {state === "done" && <Check size={12} aria-hidden="true" />}
                      {state === "skipped" && <SkipForward size={12} aria-hidden="true" />}
                      {row.title}
                    </span>
                    {!week && (
                      <small>{displayTime(row.time)} – {displayTime(clock(start + length))}{isTask(row) ? " · Task" : ""}</small>
                    )}
                    {resizable && (
                      <span
                        className="cal-resize"
                        role="separator"
                        aria-label={`Drag to change the length of ${row.title}`}
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={(event) => event.stopPropagation()}
                        onPointerDown={(event) => {
                          // The mousedown that follows is cancelled above, so the block's own drag-to-move never starts.
                          event.stopPropagation();
                          const handle = event.currentTarget;
                          handle.setPointerCapture(event.pointerId);
                          const column = handle.closest<HTMLElement>(".cal-col")!;
                          const hourPx = column.getBoundingClientRect().height / hours.length;
                          const startY = event.clientY;
                          const grow = (clientY: number) =>
                            Math.min(720, Math.max(STEP, Math.round((saved + ((clientY - startY) / hourPx) * 60) / STEP) * STEP));
                          setResizing({ key, length: saved });
                          const move = (e: PointerEvent) => setResizing({ key, length: grow(e.clientY) });
                          const finish = (e: PointerEvent) => {
                            handle.removeEventListener("pointermove", move);
                            handle.removeEventListener("pointerup", finish);
                            handle.removeEventListener("pointercancel", finish);
                            setResizing(null);
                            const next = grow(e.clientY);
                            if (e.type === "pointerup" && next !== saved) onResize?.(row, next);
                          };
                          handle.addEventListener("pointermove", move);
                          handle.addEventListener("pointerup", finish);
                          handle.addEventListener("pointercancel", finish);
                        }}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>
      </div>
      <p className="cal-legend" aria-hidden="true">
        <span data-state="upcoming">Upcoming</span>
        <span data-state="overdue">Due now</span>
        <span data-state="done">Done</span>
        <span data-state="skipped">Skipped</span>
        <span data-state="missed">Not recorded</span>
      </p>
    </section>
  );
}
