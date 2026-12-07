import { isTask, type Row } from "./habits";
import type { DateRange } from "./progress-period";

export type PeriodComparisonData = {
  current: DateRange;
  previous: DateRange;
  currentRows: Row[];
  previousRows: Row[];
};

export function completionRate(rows: Row[]) {
  const scheduled = rows.filter((row) => !row.outsideDay);
  const done = scheduled.filter((row) => row.status === "Done").length;
  const total = scheduled.length;
  return { done, total, percent: total ? Math.round(done * 100 / total) : null };
}

export function habitComparisons(current: Row[], previous: Row[]) {
  const habits = new Map<string, { title: string; current: Row[]; previous: Row[] }>();
  for (const [period, rows] of [["current", current], ["previous", previous]] as const) {
    for (const row of rows) {
      if (isTask(row) || row.outsideDay) continue;
      const habit = habits.get(row.id) ?? { title: row.title, current: [], previous: [] };
      habit[period].push(row);
      habits.set(row.id, habit);
    }
  }
  return [...habits].map(([id, habit]) => ({
    id,
    title: habit.title,
    current: completionRate(habit.current),
    previous: completionRate(habit.previous),
  })).sort((a, b) => a.title.localeCompare(b.title));
}
