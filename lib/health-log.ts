// Daily walking totals that Habit Grove Health reads from Health Connect are
// saved in the journal, so the website, other devices and backups see the
// same steps, walking time, distance and calories as the phone.
import type { Entry } from "./habits";
import type { Change } from "./journal-storage";
import type { WalkingReport } from "@/components/walking-performance";

// All health days share one journal stream; each event covers one IST day.
export const HEALTH_STREAM = "00000000-0000-4000-8000-0000000000a1";

export type HealthDay = {
  steps?: number;
  minutes?: number;
  meters?: number;
  kcal?: number;
  source: "health-connect";
};

const limits = { steps: [300_000, true], minutes: [1440, false], meters: [500_000, false], kcal: [50_000, false] } as const;

export function validHealthDay(value: unknown): HealthDay | null {
  if (!value || typeof value !== "object") return null;
  const input = value as Record<string, unknown>;
  if (input.source !== "health-connect") return null;
  const day: HealthDay = { source: "health-connect" };
  for (const [key, [max, whole]] of Object.entries(limits) as [keyof typeof limits, readonly [number, boolean]][]) {
    const amount = input[key];
    if (amount === undefined) continue;
    if (typeof amount !== "number" || !Number.isFinite(amount) || amount < 0 || amount > max ||
        (whole && !Number.isInteger(amount))) return null;
    day[key] = amount;
  }
  return Object.keys(day).length > 1 ? day : null;
}

// The newest saved totals for each day.
export function savedHealth(entries: readonly Entry[]) {
  const days = new Map<string, HealthDay>();
  for (const entry of entries)
    if (entry.kind === "health" && entry.habit === HEALTH_STREAM) days.set(entry.day, entry.payload as HealthDay);
  return days;
}

// A walking report built from saved totals, for places without Health Connect.
export function savedReport(saved: ReadonlyMap<string, HealthDay>, start: string, end: string): WalkingReport | undefined {
  const days: WalkingReport["days"] = [];
  const steps: NonNullable<WalkingReport["steps"]> = [];
  for (const [date, day] of [...saved].sort(([a], [b]) => a.localeCompare(b))) {
    if (date < start || date > end) continue;
    if (day.minutes !== undefined || day.meters !== undefined || day.kcal !== undefined)
      days.push({
        date,
        meters: day.meters ?? null,
        kcal: day.kcal ?? null,
        durationMs: day.minutes === undefined ? null : day.minutes * 60_000,
      });
    if (day.steps !== undefined) steps.push({ date, steps: day.steps });
  }
  if (!days.length && !steps.length) return undefined;
  return {
    access: "connected",
    days,
    steps,
    historyLimited: false,
    includesDuration: true,
    includesSteps: true,
    stepsAccess: true,
  };
}

// Today's count keeps rising, so it is saved again only after a real change.
function same(previous: HealthDay | undefined, next: HealthDay, isToday: boolean) {
  if (!previous) return false;
  const close = (a: number | undefined, b: number | undefined, gap: number) =>
    a === b || (a !== undefined && b !== undefined && Math.abs(a - b) < gap);
  return close(previous.steps, next.steps, isToday ? 250 : 1) &&
    close(previous.minutes, next.minutes, isToday ? 2 : 0.1) &&
    close(previous.meters, next.meters, isToday ? 200 : 5) &&
    close(previous.kcal, next.kcal, isToday ? 20 : 1);
}

// Journal changes for the days the phone just read that differ from what is saved.
export function healthChanges(
  report: WalkingReport | undefined,
  saved: ReadonlyMap<string, HealthDay>,
  today: string,
): Change[] {
  if (report?.access !== "connected") return [];
  const read = new Map<string, Omit<HealthDay, "source">>();
  const day = (date: string) => read.get(date) ?? read.set(date, {}).get(date)!;
  for (const walk of report.days) {
    const totals = day(walk.date);
    if (report.includesDuration && walk.durationMs != null) totals.minutes = Math.round(walk.durationMs / 6_000) / 10;
    if (walk.meters != null) totals.meters = Math.round(walk.meters);
    if (walk.kcal != null) totals.kcal = Math.round(walk.kcal);
  }
  if (report.stepsAccess) for (const count of report.steps ?? []) day(count.date).steps = Math.round(count.steps);
  const changes: Change[] = [];
  for (const [date, totals] of [...read].sort(([a], [b]) => a.localeCompare(b))) {
    if (date > today || !Object.keys(totals).length) continue;
    const previous = saved.get(date);
    const next = validHealthDay({ ...previous, ...totals, source: "health-connect" });
    if (!next || same(previous, next, date === today)) continue;
    changes.push({ uid: crypto.randomUUID(), habit: HEALTH_STREAM, kind: "health", day: date, payload: next });
  }
  return changes;
}
