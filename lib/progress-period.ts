import { dateObj, displayDay, moveDay, type Row } from "./habits";

// "12 months" is kept for older links and tests; the tabs show Day, Week, Month, Year and Custom.
export type ProgressPeriod = "Day" | "1 week" | "1 month" | "12 months" | "Year" | "Custom";
export const periods: readonly ProgressPeriod[] = ["Day", "1 week", "1 month", "Year", "Custom"];
export const periodLabel = (period: ProgressPeriod) =>
  ({ "1 week": "Week", "1 month": "Month" } as Partial<Record<ProgressPeriod, string>>)[period] ?? period;
export type DateRange = { start: string; end: string };
const spanDays = (range: DateRange) => Math.round((dateObj(range.end).getTime() - dateObj(range.start).getTime()) / 86_400_000) + 1;
// Long ranges are shown month by month; up to about two months, day by day.
export const hasMonthlyTrend = (period: ProgressPeriod, range?: DateRange) =>
  period === "Year" || period === "12 months" || (period === "Custom" && !!range && spanDays(range) > 62);
function monthStart(date: string, offset = 0) {
  const first = dateObj(date.slice(0, 7) + "-01");
  first.setUTCMonth(first.getUTCMonth() + offset);
  return first.toISOString().slice(0, 10);
}
export function periodBounds(
  period: ProgressPeriod,
  selected: string,
  today: string,
  custom?: DateRange,
) {
  if (period === "Day") return { start: selected, end: selected };
  if (period === "Custom") {
    const range = custom ?? { start: moveDay(today, -29), end: today };
    const end = range.end > today ? today : range.end;
    return { start: range.start <= end ? range.start : end, end };
  }
  const anchor = selected > today ? today : selected;
  if (period === "Year") {
    const year = anchor.slice(0, 4);
    return { start: year + "-01-01", end: year === today.slice(0, 4) ? today : year + "-12-31" };
  }
  const start =
    period === "1 week"
      ? moveDay(anchor, -((dateObj(anchor).getUTCDay() + 6) % 7))
      : monthStart(anchor, period === "12 months" ? -11 : 0);
  const nominalEnd =
    period === "1 week"
      ? moveDay(start, 6)
      : moveDay(monthStart(anchor, 1), -1);
  return { start, end: nominalEnd > today ? today : nominalEnd };
}
export function shiftPeriod(period: ProgressPeriod, day: string, step: -1 | 1) {
  if (period === "Custom") return day;
  if (period === "Day" || period === "1 week")
    return moveDay(day, (period === "Day" ? 1 : 7) * step);
  if (period === "Year") return monthStart(day.slice(0, 4) + "-01-01", 12 * step);
  return monthStart(day, step * (period === "12 months" ? 12 : 1));
}

export function comparisonRanges(period: ProgressPeriod, range: DateRange, today: string) {
  if (period !== "1 month" && period !== "Year") return;
  const current = { ...range, end: range.end === today ? moveDay(today, -1) : range.end };
  const previousStart = shiftPeriod(period, range.start, -1);
  const previousEnd = moveDay(range.start, -1);
  const inProgress = range.end === today;
  if (inProgress && current.end >= current.start) {
    if (period === "1 month") {
      const days = Math.min(Number(current.end.slice(-2)), Number(previousEnd.slice(-2)));
      current.end = moveDay(current.start, days - 1);
      return { current, previous: { start: previousStart, end: moveDay(previousStart, days - 1) } };
    }
    // Compare the same calendar date, clamping February 29 to February 28.
    const previousMonth = previousStart.slice(0, 4) + current.end.slice(4, 7) + "-01";
    const lastDay = Number(moveDay(monthStart(previousMonth, 1), -1).slice(-2));
    return { current, previous: {
      start: previousStart,
      end: moveDay(previousMonth, Math.min(Number(current.end.slice(-2)), lastDay) - 1),
    } };
  }
  return { current, previous: { start: previousStart, end: inProgress ? moveDay(previousStart, -1) : previousEnd } };
}
export function trendBuckets(
  start: string,
  end: string,
  period: ProgressPeriod,
  rows: Row[],
) {
  const monthly = hasMonthlyTrend(period, { start, end });
  const buckets = new Map<
    string,
    { day: string; label: string; total: number; done: number }
  >();
  for (
    let d = start;
    d <= end;
    d = monthly ? monthStart(d, 1) : moveDay(d, 1)
  ) {
    const key = monthly ? d.slice(0, 7) : d;
    buckets.set(key, {
      day: d,
      label: displayDay(
        d,
        monthly
          ? { month: "short", year: "numeric" }
          : { weekday: "short", day: "numeric", month: "short" },
      ),
      total: 0,
      done: 0,
    });
  }
  for (const row of rows) {
    if (row.outsideDay) continue;
    const bucket = buckets.get(monthly ? row.day.slice(0, 7) : row.day);
    if (!bucket) continue;
    bucket.total++;
    if (row.status === "Done") bucket.done++;
  }
  return [...buckets.values()];
}
