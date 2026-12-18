import { displayDay, moveDay, type HabitGoal, type Row } from "./habits";

export const DAILY_STEP_TARGET = 10_000;
export const isStepUnit = (unit: string) => /^steps?$/i.test(unit.trim());
export type StepDay = { date: string; steps: number };
export type StepSource = "health" | "logged";
export type StepPoint = {
  date: string;
  label: string;
  achieved: number | null;
  target: number;
  source: StepSource | null;
};

// A steps goal on the walking habit replaces the 10,000-step default. Weekly
// and monthly goals are spread evenly across their days.
export function dailyStepTarget(goal?: HabitGoal) {
  if (!goal || !isStepUnit(goal.unit)) return DAILY_STEP_TARGET;
  const days = goal.period === "Day" ? 1 : goal.period === "Week" ? 7 : 30;
  return Math.max(1, Math.round(goal.target / days));
}

// Health Connect totals take priority. Steps logged on a check-in fill the days
// the phone has no count for, so the same day is never counted twice.
export function stepPoints(
  start: string,
  end: string,
  today: string,
  target: number,
  synced: StepDay[] | undefined,
  rows: Row[],
): StepPoint[] {
  const health = new Map((synced ?? []).map((day) => [day.date, day.steps]));
  const logged = new Map<string, number>();
  for (const row of rows) {
    const amount = row.measurement;
    if (row.status !== "Done" || !amount || !isStepUnit(amount.unit)) continue;
    logged.set(row.day, (logged.get(row.day) ?? 0) + amount.value);
  }
  const last = end > today ? today : end;
  const points: StepPoint[] = [];
  for (let date = start; date <= last; date = moveDay(date, 1)) {
    const fromHealth = health.get(date);
    const fromLog = logged.get(date);
    points.push({
      date,
      label: displayDay(date, { weekday: "short", day: "numeric", month: "short" }),
      achieved: fromHealth ?? fromLog ?? null,
      target,
      source: fromHealth !== undefined ? "health" : fromLog !== undefined ? "logged" : null,
    });
  }
  return points;
}

export function stepSummary(points: StepPoint[], today: string) {
  const tracked = points.filter((point) => point.achieved !== null);
  const achieved = tracked.reduce((total, point) => total + (point.achieved ?? 0), 0);
  // Days without any step data (phone left behind, no history access) are left
  // out of the target, so they don't read as missed steps.
  const target = (tracked.length ? tracked : points).reduce((total, point) => total + point.target, 0);
  const hit = (point: StepPoint) => point.achieved !== null && point.achieved >= point.target;
  let best: StepPoint | undefined;
  for (const point of tracked)
    if (!best || (point.achieved ?? 0) > (best.achieved ?? 0)) best = point;
  // Today is still in progress, so a day short of the target doesn't end the streak yet.
  let streak = 0;
  for (let i = points.length - 1; i >= 0; i--) {
    if (hit(points[i])) streak++;
    else if (!(points[i].date === today && i === points.length - 1)) break;
  }
  return {
    achieved,
    target,
    percent: target ? Math.round((achieved * 100) / target) : 0,
    daysHit: points.filter(hit).length,
    days: points.length,
    tracked: tracked.length,
    average: tracked.length ? Math.round(achieved / tracked.length) : 0,
    best,
    streak,
    sources: new Set(tracked.map((point) => point.source)),
  };
}

// For a year or 12 months, each bar is that month's average per tracked day.
export function monthlyStepPoints(points: StepPoint[]): StepPoint[] {
  const months = new Map<string, { total: number; tracked: number; target: number; source: StepSource | null }>();
  for (const point of points) {
    const key = point.date.slice(0, 7) + "-01";
    const month = months.get(key) ?? { total: 0, tracked: 0, target: point.target, source: null };
    if (point.achieved !== null) {
      month.total += point.achieved;
      month.tracked++;
      month.source = month.source === "health" ? "health" : point.source;
    }
    months.set(key, month);
  }
  return [...months].map(([date, month]) => ({
    date,
    label: displayDay(date, { month: "short", year: "numeric" }),
    achieved: month.tracked ? Math.round(month.total / month.tracked) : null,
    target: month.target,
    source: month.source,
  }));
}

export const formatSteps = (value: number) =>
  value >= 100_000
    ? Math.round(value / 1000).toLocaleString("en-IN") + "k"
    : value.toLocaleString("en-IN");
