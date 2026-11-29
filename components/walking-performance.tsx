"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { displayDay } from "@/lib/habits";
import type { ProgressPeriod } from "@/lib/progress-period";
import type { AndroidBridge } from "@/lib/android-bridge";

export const isWalkingHabit = (title: string) => /\bwalk(?:s|ing)?\b/i.test(title);
export const isMinuteUnit = (unit: string) => /^(?:min|mins|minute|minutes)$/i.test(unit.trim());
type WalkingDay = {
  date: string;
  meters: number | null;
  kcal: number | null;
  durationMs?: number | null;
};
type WalkingReport = {
  access: "connected" | "permission";
  days: WalkingDay[];
  historyLimited: boolean;
  includesDuration?: boolean;
};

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

export function WalkingPerformance({
  android,
  start,
  end,
  period,
  completedDays,
}: {
  android?: AndroidBridge;
  start: string;
  end: string;
  period: ProgressPeriod;
  completedDays?: ReadonlySet<string>;
}) {
  const [report, setReport] = useState<WalkingReport>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const sequence = useRef(0);
  const read = useCallback(
    async (ask: boolean) => {
      if (!android) return;
      const request = ++sequence.current;
      setBusy(true);
      setError("");
      try {
        const result = await android.request<WalkingReport>("walking", {
          start,
          end,
          ask,
        });
        if (request === sequence.current) setReport(result);
      } catch (err) {
        if (request === sequence.current) {
          setReport(undefined);
          setError(err instanceof Error ? err.message : "Could not read Health Connect.");
        }
      } finally {
        if (request === sequence.current) setBusy(false);
      }
    },
    [android, start, end],
  );
  useEffect(() => {
    setReport(undefined);
    void read(false);
    return () => { sequence.current++; };
  }, [read]);
  const daily = period === "Day";
  const monthly = period === "12 months";
  const days = useMemo(
    () => (report?.days ?? []).filter((day) => !completedDays || completedDays.has(day.date)),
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
        <strong>{daily ? "Walking totals for this date" : "Walking totals on completed days"}</strong>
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
      {!android ? (
        <small>Open the Habit Grove Android app to see measurements from Health Connect.</small>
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
          {!report.includesDuration && <small>Walking time from Health Connect awaits a new Android release. Use Log minutes in the Activity log to record a completed walk manually.</small>}
          {report.historyLimited && <p>Older dates require Health Connect history access.</p>}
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
        <small>Allow read access to walking workouts, distance and active calories. The measurements stay on this device.</small>
      )}
    </section>
  );
}
