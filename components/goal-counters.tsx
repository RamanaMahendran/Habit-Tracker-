import { Minus, Plus } from "lucide-react";
import type { Row } from "@/lib/habits";

// How much one tap adds: about a tenth of a big target, so 10,000 steps goes up by 1,000.
export const counterStep = (target: number) =>
  target >= 10_000 ? 1_000 : target >= 5_000 ? 500 : target >= 1_000 ? 100 : target >= 200 ? 10 : target >= 50 ? 5 : 1;

// Today's habits with an amount to reach, such as pages read or glasses of water.
export function GoalCounters({
  rows,
  busy,
  onAdjust,
}: {
  rows: Row[];
  busy: boolean;
  onAdjust: (row: Row, delta: number) => void;
}) {
  if (!rows.length) return null;
  return (
    <section className="goal-counters" aria-label="Daily goals">
      <h3>Daily goals</h3>
      <ul>
        {rows.map((row) => {
          const goal = row.goal!, value = row.status === "Done" ? row.measurement?.value ?? 0 : 0;
          const step = counterStep(goal.target), percent = Math.min(100, Math.round((value * 100) / goal.target));
          return (
            <li key={row.id + row.slot} data-category={row.category}>
              <b>{row.title}</b>
              <span className="goal-count">{value} / {goal.target} {goal.unit}</span>
              <span className="goal-bar" aria-hidden="true"><i style={{ width: percent + "%" }} /></span>
              <button type="button" className="secondary" disabled={busy || value <= 0} aria-label={"Remove " + step + " from " + row.title} onClick={() => onAdjust(row, -step)}>
                <Minus size={14} aria-hidden="true" />
              </button>
              <button type="button" className="secondary" disabled={busy} aria-label={"Add " + step + " to " + row.title} onClick={() => onAdjust(row, step)}>
                <Plus size={14} aria-hidden="true" />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
