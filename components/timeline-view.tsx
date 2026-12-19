import { displayDay } from "@/lib/habits";

export type TimelineItem = {
  id: string;
  title: string;
  category: string;
  task: boolean;
  /** One entry per week: how many check-ins were done and how many were planned. */
  weeks: { done: number; total: number }[];
};

// Weeks across, items down. Habits shade by how much was done, tasks show a dot in their week.
export function TimelineView({
  weeks,
  today,
  items,
  onPrev,
  onNext,
  onThisWeek,
}: {
  weeks: string[];
  today: string;
  items: TimelineItem[];
  onPrev: () => void;
  onNext: () => void;
  onThisWeek: () => void;
}) {
  const level = (done: number, total: number) => (done >= total ? 4 : Math.ceil((done * 3) / total));
  return (
    <div className="timeline">
      <div className="row timeline-nav">
        <button type="button" className="secondary" onClick={onPrev} aria-label="Earlier weeks">‹ Earlier</button>
        <button type="button" className="secondary" onClick={onThisWeek}>This week</button>
        <button type="button" className="secondary" onClick={onNext} aria-label="Later weeks">Later ›</button>
      </div>
      {items.length ? (
        <div className="timeline-scroll">
          <div className="timeline-grid" style={{ gridTemplateColumns: `minmax(150px, 1.4fr) repeat(${weeks.length}, minmax(54px, 1fr))` }}>
            <span className="timeline-corner" />
            {weeks.map((start) => (
              <b key={start} className="timeline-week" data-now={weeks.indexOf(start) >= 0 && start <= today && today < nextWeek(start) || undefined}>
                {displayDay(start, { day: "numeric", month: "short" })}
              </b>
            ))}
            {items.map((item) => (
              <div key={item.id} className="timeline-line" data-category={item.category}>
                <span className="timeline-name" title={item.title}>{item.title}</span>
                {item.weeks.map((cell, index) => (
                  <span
                    key={weeks[index]}
                    className="timeline-cell"
                    data-task={item.task || undefined}
                    data-level={cell.total && (cell.done > 0 || nextWeek(weeks[index]) <= today) ? level(cell.done, cell.total) : undefined}
                    title={cell.total ? `${cell.done} of ${cell.total} done` : "Nothing planned"}
                  >
                    {cell.total
                      ? item.task ? (cell.done ? "✓" : "●") : `${cell.done}/${cell.total}`
                      : ""}
                  </span>
                ))}
              </div>
            ))}
          </div>
        </div>
      ) : (
        <p className="empty">Nothing planned in these weeks.</p>
      )}
    </div>
  );
}

function nextWeek(start: string) {
  const date = new Date(start + "T12:00:00Z");
  date.setUTCDate(date.getUTCDate() + 7);
  return date.toISOString().slice(0, 10);
}
