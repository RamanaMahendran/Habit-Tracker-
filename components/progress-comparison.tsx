import { displayDay } from "@/lib/habits";
import { completionRate, habitComparisons, type PeriodComparisonData } from "@/lib/progress-comparison";
import type { DateRange } from "@/lib/progress-period";

const label = (date: string) => displayDay(date, { day: "numeric", month: "short", year: "numeric" });
const rangeLabel = (range: DateRange) => range.start === range.end
  ? label(range.start)
  : label(range.start) + " – " + label(range.end);

function Rate({ rate }: { rate: ReturnType<typeof completionRate> }) {
  return rate.percent === null
    ? <span className="comparison-empty">No schedule</span>
    : <><strong>{rate.percent}%</strong> <small>{rate.done}/{rate.total}</small></>;
}

function Change({ current, previous }: { current: number | null; previous: number | null }) {
  if (current === null || previous === null) return <span aria-label="No comparison">—</span>;
  const change = current - previous;
  return <span className="comparison-change" data-change={Math.sign(change)}>
    {change > 0 ? "+" : ""}{change} pp
  </span>;
}

export function PeriodComparison({ data, year, byHabit }: {
  data: PeriodComparisonData;
  year: boolean;
  byHabit: boolean;
}) {
  const heading = year ? "Year comparison" : "Month comparison";
  if (data.current.end < data.current.start) {
    return <section className="progress-comparison" aria-label={heading}>
      <h3>{heading}</h3>
      <p>The comparison starts after the first full day.</p>
    </section>;
  }
  const current = completionRate(data.currentRows);
  const previous = completionRate(data.previousRows);
  const habits = byHabit ? habitComparisons(data.currentRows, data.previousRows) : [];
  return (
    <section className="progress-comparison" aria-label={heading}>
      <div className="comparison-heading">
        <h3>{heading}</h3>
        <Change current={current.percent} previous={previous.percent} />
      </div>
      <div className="comparison-rates">
        <div>
          <b>{year ? "Selected year" : "Selected month"}</b>
          <small>{rangeLabel(data.current)}</small>
          <div><Rate rate={current} /></div>
        </div>
        <div>
          <b>{year ? "Previous year" : "Previous month"}</b>
          <small>{rangeLabel(data.previous)}</small>
          <div><Rate rate={previous} /></div>
        </div>
      </div>
      <p className="comparison-note">Completed / scheduled check-ins. Change is in percentage points.</p>
      {habits.length > 0 && (
        <table className="habit-comparison" aria-label="Monthly comparison by habit">
          <colgroup><col className="habit-comparison-name" /><col /><col /><col /></colgroup>
          <thead><tr>
            <th scope="col">Habit</th>
            <th scope="col">Selected</th>
            <th scope="col">Previous</th>
            <th scope="col">Change</th>
          </tr></thead>
          <tbody>
            {habits.map((habit) => (
              <tr key={habit.id}>
                <th scope="row">{habit.title}</th>
                <td><Rate rate={habit.current} /></td>
                <td><Rate rate={habit.previous} /></td>
                <td><Change current={habit.current.percent} previous={habit.previous.percent} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
