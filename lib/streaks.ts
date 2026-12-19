import { dateObj, isTask, moveDay, type Row } from "./habits";

export type HabitStreak = { id: string; title: string; category: string; current: number; best: number };
export type WeekTotals = { done: number; total: number };

// Days in a row a repeating habit was fully done. Days it was not scheduled are skipped, today
// can still be done so it never breaks a streak, and a missed or skipped day ends it.
export function habitStreaks(rows: Row[], today: string): HabitStreak[] {
  const habits = new Map<string, { title: string; category: string; days: Map<string, Row[]> }>();
  for (const row of rows) {
    if (isTask(row) || row.outsideDay || row.day > today) continue;
    const habit = habits.get(row.id) ?? { title: row.title, category: row.category, days: new Map() };
    habit.days.set(row.day, [...(habit.days.get(row.day) ?? []), row]);
    habits.set(row.id, habit);
  }
  const result: HabitStreak[] = [];
  for (const [id, habit] of habits) {
    let run = 0, best = 0;
    for (const day of [...habit.days.keys()].sort()) {
      const list = habit.days.get(day)!;
      if (list.every((row) => row.status === "Done")) run += 1;
      else if (day === today) continue;
      else run = 0;
      best = Math.max(best, run);
    }
    if (best > 0) result.push({ id, title: habit.title, category: habit.category, current: run, best });
  }
  return result.sort((a, b) => b.current - a.current || b.best - a.best || a.title.localeCompare(b.title));
}

export const weekStart = (day: string) => moveDay(day, -((dateObj(day).getUTCDay() + 6) % 7));

// Check-ins this week (Monday to today) and the whole of last week.
export function weekTotals(rows: Row[], today: string) {
  const thisStart = weekStart(today), lastStart = moveDay(thisStart, -7);
  const sum = (from: string, to: string): WeekTotals => {
    const inRange = rows.filter((row) => !row.outsideDay && row.day >= from && row.day <= to);
    return { done: inRange.filter((row) => row.status === "Done").length, total: inRange.length };
  };
  return { thisWeek: sum(thisStart, today), lastWeek: sum(lastStart, moveDay(thisStart, -1)) };
}
