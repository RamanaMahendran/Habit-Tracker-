import { timeBand } from "./categories";
import { reminderAt, type Row } from "./habits";

const sections = ["Early morning", "Morning", "Afternoon", "Evening", "Night", "Anytime"] as const;

function sectionFor(row: Row) {
  const band = timeBand(row.time);
  return band === "Night" && row.time < "05:00" ? "Early morning" : band;
}

export function todayTimeline(rows: Row[], now: Date) {
  const active = rows.filter((row) => row.status === "Pending" && !row.outsideDay);
  // Journal check-ins are already in time order, with untimed items last.
  const next = active.find((row) => row.next);
  return {
    next,
    ready: Boolean(next && (!next.time || reminderAt(next) <= now.getTime())),
    groups: sections.map((title) => ({
      title,
      rows: active.filter((row) => sectionFor(row) === title),
    })).filter((group) => group.rows.length),
    completed: rows.filter((row) => row.status === "Done"),
    skipped: rows.filter((row) => row.status === "Skipped"),
    outsideToday: rows.filter((row) => row.outsideDay),
  };
}
