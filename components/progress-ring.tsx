// A ring showing how much of a period is done.
export function ProgressRing({ percent, size = 64, label }: { percent: number; size?: number; label: string }) {
  const radius = (size - 10) / 2, circumference = 2 * Math.PI * radius;
  const value = Math.max(0, Math.min(100, percent));
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} className="progress-ring">
      <circle cx={size / 2} cy={size / 2} r={radius} className="ring-track" />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        className="ring-value"
        strokeDasharray={circumference}
        strokeDashoffset={circumference * (1 - value / 100)}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
      />
      <text x="50%" y="50%" textAnchor="middle" dominantBaseline="central">{Math.round(value)}%</text>
    </svg>
  );
}
