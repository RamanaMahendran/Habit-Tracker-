"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { displayDay, type Row } from "@/lib/habits";
import { hasMonthlyTrend, type ProgressPeriod } from "@/lib/progress-period";
import type { AndroidBridge } from "@/lib/android-bridge";
import type { StepDay } from "@/lib/steps";

export const isWalkingHabit = (title: string) => /\bwalk(?:s|ing)?\b/i.test(title);
export const isMinuteUnit = (unit: string) => /^(?:min|mins|minute|minutes)$/i.test(unit.trim());
type WalkingDay = {
  date: string;
  meters: number | null;
  kcal: number | null;
  durationMs?: number | null;
};
export type WalkingReport = {
  access: "connected" | "permission";
  days: WalkingDay[];
  historyLimited: boolean;
  historySupported?: boolean;
  includesDuration?: boolean;
  // Sent by the Android app (Steps for Android 1.3, now Steps for Android) and newer.
  includesSteps?: boolean;
  stepsAccess?: boolean;
  steps?: StepDay[];
};

export function walkingGoalProgress(rows: Row[], report?: WalkingReport) {
  const durations = (report?.days ?? []).filter((day) => day.durationMs != null);
  const syncedDates = new Set(durations.map((day) => day.date));
  const syncedMinutes = durations.reduce((total, day) => total + (day.durationMs ?? 0), 0) / 60_000;
  const manualMinutes = rows.reduce((total, row) => {
    const amount = row.measurement;
    return amount && isMinuteUnit(amount.unit) && !syncedDates.has(row.day)
      ? total + amount.value
      : total;
  }, 0);
  return { minutes: syncedMinutes + manualMinutes, synced: durations.length > 0, manual: manualMinutes > 0 };
}

const metric = (value: number | null, divisor: number, digits: number) =>
  value === null
    ? "—"
    : (value / divisor).toLocaleString(undefined, {
        maximumFractionDigits: digits,
      });

function groupDays(days: WalkingDay[], monthly: boolean) {
  const grouped = new Map<string, WalkingDay>();
  for (const day of days) {
    const date = monthly ? day.date.slice(0, 7) + "-01" : day.date;
    const next = grouped.get(date) ?? { date, meters: null, kcal: null, durationMs: null };
    if (day.meters !== null) next.meters = (next.meters ?? 0) + day.meters;
    if (day.kcal !== null) next.kcal = (next.kcal ?? 0) + day.kcal;
    if (day.durationMs != null) next.durationMs = (next.durationMs ?? 0) + day.durationMs;
    grouped.set(date, next);
  }
  return [...grouped.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export function useWalkingReport(android: AndroidBridge | undefined, start: string, end: string) {
  const [result, setResult] = useState<{ start: string; end: string; report: WalkingReport }>();
  const report = result?.start === start && result.end === end ? result.report : undefined;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const sequence = useRef(0);
  const read = useCallback(
    async (ask: boolean, askHistory = false, askSteps = false) => {
      if (!android) return;
      const request = ++sequence.current;
      setBusy(true);
      setError("");
      try {
        const reply = await android.request<WalkingReport>("walking", {
          start,
          end,
          ask,
          askHistory,
          askSteps,
        });
        if (request === sequence.current) setResult({ start, end, report: reply });
      } catch (err) {
        if (request === sequence.current) {
          setResult(undefined);
          setError(err instanceof Error ? err.message : "Could not read Health Connect.");
        }
      } finally {
        if (request === sequence.current) setBusy(false);
      }
    },
    [android, start, end],
  );
  useEffect(() => {
    // A stale report is already hidden: `report` only matches the current range.
    // Starts the Health Connect read for the selected range.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void read(false);
    return () => { sequence.current++; };
  }, [read]);
  useEffect(() => {
    // Also after a failed read, so one error does not stop later ones.
    if (!android || busy) return;
    const refresh = () => { void read(false); };
    window.addEventListener("habit-grove-android-resumed", refresh);
    return () => window.removeEventListener("habit-grove-android-resumed", refresh);
  }, [android, busy, read]);
  return { android, report, busy, error, read };
}

export function WalkingPerformance({
  start,
  end,
  period,
  completedDays,
  data: { android, report, busy, error, read },
}: {
  start: string;
  end: string;
  period: ProgressPeriod;
  completedDays?: ReadonlySet<string>;
  data: ReturnType<typeof useWalkingReport>;
}) {
  const daily = period === "Day";
  const monthly = hasMonthlyTrend(period, { start, end });
  const days = useMemo(
    () => (report?.days ?? []).filter((day) =>
      report?.includesDuration || !completedDays || completedDays.has(day.date)),
    [report, completedDays],
  );
  const rows = useMemo(() => groupDays(days, monthly), [days, monthly]);
  const total = useMemo(
    () => groupDays(days.map((day) => ({ ...day, date: start })), false)[0],
    [days, start],
  );
  const measurements = total?.durationMs != null || total?.meters != null || total?.kcal != null;
  return (
    <section className="walking-performance" aria-label="Walking activity from Health Connect">
      <div className="row walking-heading">
        <strong>{daily ? "Walking totals for this date" :
          report?.includesDuration ? "Walking totals for this period" : "Walking totals on completed days"}</strong>
        {android && (
          <button
            className="secondary"
            disabled={busy}
            onClick={() => void read(report?.access !== "connected")}
          >
            {report?.access === "connected" ? "Refresh Health Connect" : "Connect Health Connect"}
          </button>
        )}
      </div>
      {!android && !report ? (
        <small>Open Steps for Android on Android to see measurements from Health Connect.</small>
      ) : busy ? (
        <p role="status">Reading walking workouts…</p>
      ) : error ? (
        <p role="status">{error}</p>
      ) : report?.access === "connected" ? (
        <>
          {measurements && (
            <dl className="walking-totals">
              {report.includesDuration && (
                <div>
                  <dt>Walking time</dt>
                  <dd>{total?.durationMs == null ? "—" : metric(total.durationMs, 60_000, 1) + " min"}</dd>
                </div>
              )}
              <div>
                <dt>Distance</dt>
                <dd>{total?.meters == null ? "—" : metric(total.meters, 1000, 2) + " km"}</dd>
              </div>
              <div>
                <dt>Active calories</dt>
                <dd>{total?.kcal == null ? "—" : metric(total.kcal, 1, 0) + " kcal"}</dd>
              </div>
            </dl>
          )}
          {!report.includesDuration && <small>Install Steps for Android from Updates to read walking minutes automatically.</small>}
          {report.historyLimited && (
            <p>
              Older dates require Health Connect history access.{" "}
              {report.historySupported && <button className="linkbtn" onClick={() => void read(false, true)}>Allow older history</button>}
            </p>
          )}
          {!measurements ? (
            !report.historyLimited && <small>No walking measurements found. Check that your fitness app synced this workout to Health Connect.</small>
          ) : !daily && (
            <div className="scrolltable">
              <table>
                <thead>
                  <tr>
                    <th>{monthly ? "Month" : "Date"}</th>
                    {report.includesDuration && <th>Time (min)</th>}
                    <th>Distance (km)</th>
                    <th>Active calories (kcal)</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.date}>
                      <td>{displayDay(row.date, monthly ? { month: "short", year: "numeric" } : { weekday: "short", day: "numeric", month: "short" })}</td>
                      {report.includesDuration && <td>{metric(row.durationMs ?? null, 60_000, 1)}</td>}
                      <td>{metric(row.meters, 1000, 2)}</td>
                      <td>{metric(row.kcal, 1, 0)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      ) : (
        <small>Allow read access to walking workouts, distance and active calories. Daily totals are saved to your private journal.</small>
      )}
    </section>
  );
}

export function DailyWalkingPerformance({ android, date }: { android?: AndroidBridge; date: string }) {
  const data = useWalkingReport(android, date, date);
  return <WalkingPerformance start={date} end={date} period="Day" data={data} />;
}
