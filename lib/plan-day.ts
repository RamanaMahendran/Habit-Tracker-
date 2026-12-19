import { DEFAULT_DURATION, type Habit, type Row } from "./habits";
import { minutes } from "./interval";

export type PlanSlot = { id: string; title: string; time: string; duration: number };

const clock = (total: number) =>
  String(Math.floor(total / 60)).padStart(2, "0") + ":" + String(total % 60).padStart(2, "0");

// Puts tasks that have no time into the free gaps of a day, earliest first. Blocks already on the
// day stay where they are. Nothing is placed before `from` (for today, the next quarter hour).
export function planDay(
  rows: Row[],
  items: Pick<Habit, "id" | "title" | "duration">[],
  opts: { from?: number; start?: number; end?: number } = {},
): { placed: PlanSlot[]; left: string[] } {
  const start = opts.start ?? 8 * 60, end = opts.end ?? 21 * 60, from = Math.max(start, opts.from ?? start);
  const busy = rows
    .filter((row) => row.time && row.status !== "Skipped")
    .map((row) => {
      const begin = minutes(row.time);
      return [begin, begin + (row.duration ?? DEFAULT_DURATION)] as const;
    })
    .sort((a, b) => a[0] - b[0]);
  const placed: PlanSlot[] = [], left: string[] = [];
  for (const item of items) {
    const duration = item.duration ?? DEFAULT_DURATION;
    let at = Math.ceil(from / 15) * 15;
    for (;;) {
      const clash = busy.find(([a, b]) => at < b && at + duration > a);
      if (!clash) break;
      at = Math.ceil(clash[1] / 15) * 15;
    }
    if (at + duration > end) {
      left.push(item.title);
      continue;
    }
    busy.push([at, at + duration]);
    busy.sort((a, b) => a[0] - b[0]);
    placed.push({ id: item.id, title: item.title, time: clock(at), duration });
  }
  return { placed, left };
}
