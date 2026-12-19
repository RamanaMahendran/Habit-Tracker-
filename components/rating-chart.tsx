import type { Row } from "@/lib/habits";

// A small line of how each learning session went (1 hard to 5 great), oldest to newest.
export function RatingChart({ entries }: { entries: Row[] }) {
  const rated = entries.filter((entry) => entry.rating).sort((a, b) => a.day.localeCompare(b.day));
  if (rated.length < 2) return null;
  const width = 300, height = 64, pad = 8;
  const x = (i: number) => pad + (i * (width - pad * 2)) / (rated.length - 1);
  const y = (rating: number) => height - pad - ((rating - 1) * (height - pad * 2)) / 4;
  const points = rated.map((entry, i) => x(i) + "," + y(entry.rating!));
  const average = (list: Row[]) => list.reduce((sum, entry) => sum + entry.rating!, 0) / list.length;
  const half = Math.floor(rated.length / 2);
  const change = average(rated.slice(rated.length - half)) - average(rated.slice(0, half));
  const trend = Math.abs(change) < 0.25 ? "steady" : change > 0 ? "improving" : "getting harder";
  return (
    <figure className="rating-chart">
      <svg viewBox={`0 0 ${width} ${height}`} role="img"
        aria-label={`How each session went, from ${rated[0].rating} to ${rated[rated.length - 1].rating} out of 5`}>
        {[1, 3, 5].map((level) => (
          <line key={level} x1={pad} x2={width - pad} y1={y(level)} y2={y(level)} className="rating-grid" />
        ))}
        <polyline points={points.join(" ")} className="rating-line" />
        {rated.map((entry, i) => (
          <circle key={entry.day + entry.slot} cx={x(i)} cy={y(entry.rating!)} r="3.5" className="rating-dot">
            <title>{entry.day + ": " + entry.rating + " of 5"}</title>
          </circle>
        ))}
      </svg>
      <figcaption>
        Average {average(rated).toFixed(1)} of 5 over {rated.length} sessions · {trend}
      </figcaption>
    </figure>
  );
}
