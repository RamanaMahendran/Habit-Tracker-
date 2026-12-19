import { DEFAULT_DURATION, displayTime, type Row } from "@/lib/habits";
import { minutes } from "@/lib/interval";

const clock = (total: number) =>
  String(Math.floor(total / 60) % 24).padStart(2, "0") + ":" + String(total % 60).padStart(2, "0");

// The day in order, as a plain list: what is planned, when, and whether it is done.
export function DayList({ rows, onOpen }: { rows: Row[]; onOpen: (row: Row) => void }) {
  const sorted = rows.filter((row) => !row.outsideDay).sort((a, b) => (a.time || "99").localeCompare(b.time || "99"));
  if (!sorted.length) return null;
  const planned = sorted.reduce((sum, row) => sum + (row.time ? row.duration ?? DEFAULT_DURATION : 0), 0);
  const done = sorted.filter((row) => row.status === "Done").length;
  return (
    <section className="day-list" aria-label="The day">
      <h3>
        The day <small>{sorted.length} items · {done} done · {Math.floor(planned / 60)} h {planned % 60} min planned</small>
      </h3>
      <ol>
        {sorted.map((row) => (
          <li key={row.id + row.slot} data-status={row.status} data-category={row.category}>
            <button type="button" onClick={() => onOpen(row)}>
              <time>
                {row.time
                  ? displayTime(row.time) + " – " + displayTime(clock(minutes(row.time) + (row.duration ?? DEFAULT_DURATION)))
                  : "Anytime"}
              </time>
              <b>{row.title}</b>
              <span>{row.status === "Pending" ? "" : row.status}</span>
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}
