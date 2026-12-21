"use client";
import { useMemo } from "react";
import { Flame, Footprints, Target, Trophy } from "lucide-react";
import type { Habit, Row } from "@/lib/habits";
import { displayDay } from "@/lib/habits";
import { hasMonthlyTrend, type ProgressPeriod } from "@/lib/progress-period";
import {
  dailyStepTarget,
  formatSteps,
  isStepUnit,
  monthlyStepPoints,
  stepPoints,
  stepSummary,
  type StepPoint,
} from "@/lib/steps";
import type { useWalkingReport } from "@/components/walking-performance";
import { Ring } from "@/components/ring";

function StepBars({ points, monthly }: { points: StepPoint[]; monthly: boolean }) {
  const target = points[0]?.target ?? 0;
  const top = Math.max(target * 1.25, ...points.map((point) => point.achieved ?? 0)) || 1;
  const every = points.length > 14 ? Math.ceil(points.length / 8) : 1;
  return (
    <figure className="step-chart">
      <figcaption>
        {monthly ? "Average steps per day, by month" : "Steps each day"}
        <span className="step-legend" aria-hidden="true">
          <i data-hit="true" /> On target
          <i data-hit="false" /> Below target
          <i className="step-legend-line" /> {formatSteps(target)} target
        </span>
      </figcaption>
      <div className="step-plot" style={{ ["--cols" as string]: points.length }}>
        <span
          className="step-target-line"
          style={{ ["--t" as string]: (target * 100) / top }}
          aria-hidden="true"
        />
        {points.map((point, index) => {
          const hit = point.achieved !== null && point.achieved >= point.target;
          const name = monthly
            ? displayDay(point.date, { month: "long", year: "numeric" })
            : displayDay(point.date, { weekday: "long", day: "numeric", month: "long" });
          const detail = point.achieved === null
            ? "no step data"
            : `${point.achieved.toLocaleString("en-IN")} steps${monthly ? " a day on average" : ""}, ${
              hit ? "target reached" : `${(point.target - point.achieved).toLocaleString("en-IN")} short of target`}`;
          return (
            <div
              key={point.date}
              className="step-col"
              style={{ ["--h" as string]: point.achieved === null ? 0 : Math.max(1.5, (point.achieved * 100) / top) }}
              tabIndex={0}
              aria-label={`${name}: ${detail}`}
            >
              <span
                className="step-bar"
                data-hit={point.achieved === null ? undefined : hit}
              />
              <span className="step-tip" aria-hidden="true">
                <b>{monthly ? displayDay(point.date, { month: "short", year: "numeric" }) : point.label}</b>
                {point.achieved === null ? "No data" : formatSteps(point.achieved) + " steps"}
              </span>
              <small aria-hidden="true">
                {index % every === 0 || index === points.length - 1
                  ? monthly
                    ? displayDay(point.date, { month: "short" })
                    : points.length <= 7
                      ? displayDay(point.date, { weekday: "short" })
                      : Number(point.date.slice(-2))
                  : ""}
              </small>
            </div>
          );
        })}
      </div>
    </figure>
  );
}

export function StepTarget({
  period,
  start,
  end,
  today,
  rows,
  habit,
  data: { android, report, busy, error, read },
  onSetGoal,
}: {
  period: ProgressPeriod;
  start: string;
  end: string;
  today: string;
  rows: Row[];
  habit?: Habit;
  data: ReturnType<typeof useWalkingReport>;
  onSetGoal?: () => void;
}) {
  const target = dailyStepTarget(habit?.goal);
  const stepGoal = habit?.goal && isStepUnit(habit.goal.unit);
  const synced = report?.access === "connected" && report.stepsAccess ? report.steps : undefined;
  // Count from the day the walking habit started, not from before it existed.
  const from = habit?.start && habit.start > start ? habit.start : start;
  const points = useMemo(
    () => stepPoints(from, end, today, target, synced, rows),
    [from, end, today, target, synced, rows],
  );
  const summary = useMemo(() => stepSummary(points, today), [points, today]);
  const monthly = hasMonthlyTrend(period, { start, end });
  const bars = useMemo(() => (monthly ? monthlyStepPoints(points) : points), [monthly, points]);
  const single = period === "Day";
  const future = from > today || from > end;
  const remaining = Math.max(0, summary.target - summary.achieved);
  const source = summary.sources.has("health")
    ? summary.sources.has("logged") ? "Health Connect + logged" : "Health Connect"
    : summary.sources.has("logged") ? "Logged on check-ins" : "No step data yet";

  let note: React.ReactNode = null;
  if (!android) {
    note = report
      ? <>Synced from Steps for Android on your phone. Open the app to update it.</>
      : <>Open Steps for Android on Android to count steps automatically.</>;
  } else if (busy) {
    note = <span role="status">Reading steps from Health Connect…</span>;
  } else if (error) {
    note = <span role="status">{error}</span>;
  } else if (report?.access !== "connected") {
    note = <button className="secondary" onClick={() => void read(true)}>Connect Health Connect</button>;
  } else if (!report.includesSteps) {
    note = <>Update Steps for Android from <b>App updates</b> to read your step count.</>;
  } else if (!report.stepsAccess) {
    note = <button className="secondary" onClick={() => void read(false, false, true)}>Allow step count</button>;
  } else if (report.historyLimited) {
    note = <>Health Connect shares the last 30 days until you allow older history below.</>;
  }

  return (
    <section className="step-target" aria-labelledby="step-target-heading">
      <div className="step-head">
        <div>
          <span className="eyebrow"><Footprints size={15} /> Walking target</span>
          <h3 id="step-target-heading">Steps · target vs achieved</h3>
        </div>
        <span className="step-source">{source}</span>
      </div>
      {future ? (
        <p className="empty">No steps to compare: this period is before your walking habit started or hasn’t begun yet.</p>
      ) : (
        <>
          <div className="step-hero">
            <Ring
              className="step-ring"
              value={summary.achieved}
              max={summary.target}
              label={`${summary.achieved.toLocaleString("en-IN")} of ${summary.target.toLocaleString("en-IN")} steps, ${summary.percent}% of target`}
            >
              <strong>{formatSteps(summary.achieved)}</strong>
              <span>of {formatSteps(summary.target)}</span>
              <em>{summary.percent}%</em>
            </Ring>
            <dl className="step-stats">
              <div data-stat="target">
                <dt><Target size={14} /> Target</dt>
                <dd>{target.toLocaleString("en-IN")}<small> steps a day</small></dd>
              </div>
              {single ? (
                <div data-stat="left">
                  <dt><Footprints size={14} /> {remaining ? "Still to go" : "Achieved"}</dt>
                  <dd>
                    {remaining
                      ? remaining.toLocaleString("en-IN")
                      : "Target reached"}
                    {remaining > 0 && <small> steps</small>}
                  </dd>
                </div>
              ) : (
                <>
                  <div data-stat="days">
                    <dt><Target size={14} /> Days on target</dt>
                    <dd>{summary.daysHit}<small> of {summary.tracked} tracked</small></dd>
                  </div>
                  <div data-stat="average">
                    <dt><Footprints size={14} /> Daily average</dt>
                    <dd>{summary.tracked ? summary.average.toLocaleString("en-IN") : "—"}</dd>
                  </div>
                  <div data-stat="best">
                    <dt><Trophy size={14} /> Best day</dt>
                    <dd>
                      {summary.best ? formatSteps(summary.best.achieved ?? 0) : "—"}
                      {summary.best && <small> {displayDay(summary.best.date, { day: "numeric", month: "short" })}</small>}
                    </dd>
                  </div>
                </>
              )}
              {!single && (
                <div data-stat="streak">
                  <dt><Flame size={14} /> Streak</dt>
                  <dd>{summary.streak}<small> {summary.streak === 1 ? "day" : "days"}</small></dd>
                </div>
              )}
            </dl>
          </div>
          {!single && bars.length > 1 && <StepBars points={bars} monthly={monthly} />}
          {!single && summary.tracked > 0 && (
            <details className="step-table">
              <summary>Show as a table</summary>
              <div className="scrolltable">
                <table>
                  <thead>
                    <tr>
                      <th>{monthly ? "Month" : "Date"}</th>
                      <th>{monthly ? "Average a day" : "Achieved"}</th>
                      <th>Target</th>
                      <th>Result</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bars.map((point) => (
                      <tr key={point.date}>
                        <td>{point.label}</td>
                        <td>{point.achieved === null ? "—" : point.achieved.toLocaleString("en-IN")}</td>
                        <td>{point.target.toLocaleString("en-IN")}</td>
                        <td>
                          {point.achieved === null
                            ? "No data"
                            : point.achieved >= point.target
                              ? "On target"
                              : `${(point.target - point.achieved).toLocaleString("en-IN")} short`}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          )}
        </>
      )}
      <div className="step-notes">
        {!single && summary.tracked > 0 && summary.tracked < summary.days && (
          <small>
            {summary.days - summary.tracked} {summary.days - summary.tracked === 1 ? "day has" : "days have"} no step data and{" "}
            {summary.days - summary.tracked === 1 ? "isn’t" : "aren’t"} counted toward the target.
          </small>
        )}
        {note && <p>{note}</p>}
        {habit && !habit.archived && !habit.goal && onSetGoal && (
          <p>
            Add a daily steps goal to <b>{habit.title}</b> to log steps when you check in.{" "}
            <button className="linkbtn" onClick={onSetGoal}>Set 10,000-step goal</button>
          </p>
        )}
        {habit?.goal && !stepGoal && (
          <small>
            {habit.title} has a goal in {habit.goal.unit}, so steps use the 10,000-a-day target.
          </small>
        )}
      </div>
    </section>
  );
}
