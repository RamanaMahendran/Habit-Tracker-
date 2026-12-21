import { checkInLabel, customCheckInStatus } from "../lib/check-in-labels";
import { productivityArea } from "../lib/productivity";
import { formatRecoveryCode, parseRecoveryCode } from "../lib/journal-key";
import {
  comparisonRanges,
  periodBounds,
  shiftPeriod,
  trendBuckets,
} from "../lib/progress-period";
import { classification, suggestCategory, timeBand } from "../lib/categories";
import { progressStatus, timingNote } from "../components/daily-progress";
import assert from "node:assert/strict";
import { indexJournal, isInboxTask, isOverdue, type Entry, type Habit, type Row } from "../lib/habits";
import { dailyStepTarget, monthlyStepPoints, stepPoints, stepSummary } from "../lib/steps";
import { HEALTH_STREAM, healthChanges, savedHealth, savedReport, validHealthDay } from "../lib/health-log";
import { answerPlan } from "../lib/planning-assistant";
import { quickAddTask } from "../lib/quick-add";
import { todayTimeline } from "../lib/today-timeline";
import { countGoalCheckIns, parseGoalMapChange, readGoalMap } from "../lib/goal-map";

const goalPlan: Habit = {
  id: "walk-goal", title: "Walk", category: "Wellness", repeat: "Daily",
  start: "2026-12-31", time: "07:00",
};
const goalEvents: Entry[] = [
  { kind: "plan", habit: goalPlan.id, day: goalPlan.start, payload: goalPlan },
  { kind: "status", habit: goalPlan.id, day: "2026-12-31", payload: { status: "Done", note: "" } },
  { kind: "goal-map", habit: goalPlan.id, day: "2027-01-01", payload: { area: "Health", type: "link", linked: true } },
  { kind: "goal-map", habit: "vision", day: "2027-01-01", payload: { area: "Health", type: "vision", vision: "Walk regularly" } },
  { kind: "status", habit: goalPlan.id, day: "2027-01-01", payload: { status: "Done", note: "" } },
].map((event, i) => ({ ...event, seq: i + 1, created: "2027-01-01T09:00:00Z" } as Entry));
const mapped = readGoalMap(goalEvents).get("Health");
assert.equal(mapped?.vision, "Walk regularly");
assert.ok(mapped?.actions.has(goalPlan.id));
assert.equal(parseGoalMapChange({ area: "unknown", type: "vision", vision: "Example" }), null);
const mapJournal = indexJournal(goalEvents);
assert.equal(mapJournal.current.length, 1);
const mapRows = ["2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03"]
  .flatMap((date) => mapJournal.rows(date));
assert.deepEqual(countGoalCheckIns(mapRows, mapped!.actions, "2027-01-02").get(goalPlan.id), { done: 1, scheduled: 2 });
const unlinked = readGoalMap([...goalEvents, {
  seq: 6, day: "2027-01-02", created: "2027-01-02T09:00:00Z", kind: "goal-map",
  habit: goalPlan.id, payload: { area: "Health", type: "link", linked: false },
}]);
assert.equal(unlinked.get("Health")?.actions.size, 0);
console.log("Goal Map links and calendar-year check-in tracking checks passed.");
import { completionRate, habitComparisons } from "../lib/progress-comparison";

const day = "2026-11-25";
const at = (clock: string) => new Date(day + "T" + clock + "+05:30");
const flower: Habit = {
  id: "flower",
  title: "Flower Essence",
  time: "08:00",
  start: day,
  repeat: "Daily",
  category: "Personal",
  rolling: true,
  inDay: { hours: 2, count: 5 },
};
const walk = {
  ...flower,
  id: "walk",
  title: "Walking",
  time: "19:00",
  rolling: false,
  inDay: undefined,
};
const anytime = { ...walk, id: "notes", title: "Notes", time: "" };
const entries: Entry[] = [flower, walk, anytime].map((h, i) => ({
  seq: i + 1,
  day,
  created: at("00:00").toISOString(),
  habit: h.id,
  kind: "plan",
  payload: h,
}));
let journal = indexJournal(entries);
const overdue = (when: string) =>
  journal.rows(day).filter((r) => isOverdue(r, at(when)));
assert.equal(overdue("07:59:59").length, 0);
assert.equal(overdue("08:00:00").length, 0);
assert.deepEqual(
  overdue("08:00:01").map((r) => r.time),
  ["08:00"],
);
assert.deepEqual(
  overdue("18:00").map((r) => r.time),
  ["08:00"],
);
entries.push({
  seq: 4,
  habit: "flower",
  kind: "status",
  day,
  created: at("09:30").toISOString(),
  payload: { slot: "", actualTime: "09:30", status: "Done", note: "" },
});
journal = indexJournal(entries);
assert.deepEqual(overdue("11:29:59"), []);
assert.deepEqual(
  overdue("11:30:01").map((r) => r.time),
  ["11:30"],
);
assert.deepEqual(
  overdue("19:00:01").map((r) => r.time),
  ["11:30", "19:00"],
);
assert(!journal.rows("2026-11-26").some((r) => isOverdue(r, at("23:59"))));
assert.equal(journal.rows(day).filter((r) => r.id === "flower").length, 5);
const ask = (s: string) => answerPlan(s, journal, day, at("11:00"));
assert.match(ask("What’s next?").text, /11:30 AM.*Flower Essence/);
assert.match(ask("What's overdue?").text, /No overdue/);
assert.match(ask("Plan my day").text, /Next scheduled: 11:30 AM/);
assert.match(
  ask("Show my progress this week").text,
  /This week so far: 1 completed/,
);
assert.match(
  ask("Show tomorrow's schedule").text,
  /Thu, 26 Nov|Thu, Nov 26|Thu 26 Nov/,
);
const edit = ask("Move Walking to 7:30 pm").edit!;
assert.equal(edit.id, walk.id);
assert.equal(edit.time, "19:30");
assert.equal(walk.time, "19:00");
const follow = ask("Move Walking").followUp;
assert.equal(
  answerPlan("8 pm", journal, day, at("11:00"), follow).edit?.time,
  "20:00",
);
assert.equal(
  ask("Change Flower Essence to every 3 hours five times").edit?.rolling,
  true,
);
assert.equal(
  ask("Remind me to read tomorrow at 7 pm").create?.[0].start,
  "2026-11-26",
);
assert.equal(
  ask("How can I build a reading routine?").create?.[0].title,
  "Read 2 pages",
);
assert.equal(ask("Hello").create, undefined);
assert.deepEqual(suggestCategory("Take BP medicine after lunch", "12:30"), {
  category: "Health",
  subcategory: "Medication",
});
assert.equal(
  suggestCategory("Check blood pressure", "08:00").subcategory,
  "Measurements",
);
assert.equal(
  ask("What category is BP medicine?").text.includes("Health → Medication"),
  true,
);
assert.equal(
  classification({ ...walk, title: "Take BP medicine", category: "Personal" })
    .category,
  "Personal",
);
assert.deepEqual(
  [
    "04:59",
    "05:00",
    "11:59",
    "12:00",
    "16:59",
    "17:00",
    "20:59",
    "21:00",
    "",
  ].map(timeBand),
  [
    "Night",
    "Morning",
    "Morning",
    "Afternoon",
    "Afternoon",
    "Evening",
    "Evening",
    "Night",
    "Anytime",
  ],
);
assert.equal(suggestCategory("Review my list", "19:00").subcategory, "Evening");
const states = journal
  .rows(day)
  .filter((r) => r.id === flower.id)
  .map((r) => progressStatus(r, at("11:31"), day));
assert.match(
  timingNote(
    journal.rows(day).find((r) => r.id === flower.id && r.status === "Done")!,
  ),
  /90 min after reminder/,
);
assert.deepEqual(states, [
  "Done",
  "Overdue",
  "Estimated",
  "Estimated",
  "Estimated",
]);
assert.equal(
  ask("Remind me to take BP tablets at 8 am").create?.[0].subcategory,
  "Medication",
);
console.log("Planner, categories, daily dashboard and reminder checks passed.");

assert.deepEqual(periodBounds("1 week", "2026-11-25", day), {
  start: "2026-11-23",
  end: day,
});
assert.deepEqual(periodBounds("1 week", "2026-01-01", day), {
  start: "2025-12-29",
  end: "2026-01-04",
});
assert.deepEqual(periodBounds("1 month", "2024-02-07", day), {
  start: "2024-02-01",
  end: "2024-02-29",
});
const year = periodBounds("12 months", day, day);
assert.deepEqual(year, { start: "2025-12-01", end: day });
assert.equal(shiftPeriod("1 month", "2024-03-31", -1), "2024-02-01");
assert.equal(shiftPeriod("12 months", day, -1), "2025-11-01");
const sample = journal.rows(day).filter((r) => r.id === flower.id);
const yearTrend = trendBuckets(year.start, year.end, "12 months", [
  ...sample,
  { ...sample[0], outsideDay: true },
]);
assert.equal(yearTrend.length, 12);
assert.equal(yearTrend[0].total, 0);
assert.deepEqual([yearTrend[11].total, yearTrend[11].done], [5, 1]);
assert.equal(
  trendBuckets("2024-02-01", "2024-02-29", "1 month", []).length,
  29,
);
console.log("Calendar ranges and progress totals passed.");

const compare = (period: "Year" | "1 month", date: string, today = date) =>
  comparisonRanges(period, periodBounds(period, date, today), today);
assert.deepEqual(compare("1 month", "2026-12-07"), {
  current: { start: "2026-12-01", end: "2026-12-06" },
  previous: { start: "2026-11-01", end: "2026-11-06" },
});
assert.deepEqual(compare("1 month", "2026-03-31"), {
  current: { start: "2026-03-01", end: "2026-03-28" },
  previous: { start: "2026-02-01", end: "2026-02-28" },
});
assert.deepEqual(compare("1 month", "2026-02-12", "2026-12-07"), {
  current: { start: "2026-02-01", end: "2026-02-28" },
  previous: { start: "2026-01-01", end: "2026-01-31" },
});
assert.deepEqual(compare("Year", "2024-03-01"), {
  current: { start: "2024-01-01", end: "2024-02-29" },
  previous: { start: "2023-01-01", end: "2023-02-28" },
});
assert.deepEqual(compare("Year", "2026-01-01"), {
  current: { start: "2026-01-01", end: "2025-12-31" },
  previous: { start: "2025-01-01", end: "2024-12-31" },
});
assert.equal(shiftPeriod("Year", "2026-11-25", -1), "2025-01-01");
assert.equal(trendBuckets("2026-01-01", "2026-11-25", "Year", sample).length, 11);
assert.deepEqual(completionRate(sample), { done: 1, total: 5, percent: 20 });
assert.equal(completionRate([]).percent, null);
const compareHabits = habitComparisons([...sample, { ...sample[0], id: "task", repeat: "Once" }],
  [{ ...sample[0], title: "Old name", status: "Done" }]);
assert.equal(compareHabits.length, 1);
assert.equal(compareHabits[0].title, "Flower Essence");
assert.equal(compareHabits[0].previous.percent, 100);
console.log("Monthly comparisons and calendar-year progress checks passed.");

const sampleKey = "0123456789abcdef".repeat(4);
const code = formatRecoveryCode(sampleKey);
assert.equal(parseRecoveryCode(code), sampleKey);
assert.equal(
  parseRecoveryCode(
    "Habit Grove recovery code\r\n\r\n" + code + "\r\n\r\nKeep this private.",
  ),
  sampleKey,
);
assert.equal(
  parseRecoveryCode(code.replaceAll("-", "–").replace("89ab", "89\u200bab")),
  sampleKey,
);
assert.equal(parseRecoveryCode(code.slice(0, -1)), null);
assert.equal(parseRecoveryCode(code + "xyz"), null);
console.log("Journal recovery code checks passed.");

assert.equal(productivityArea("Work"), "Work");
assert.equal(productivityArea("Learning"), "Personal");
assert.equal(productivityArea("Routines"), "Personal");
for (const category of ["Health", "Wellness", "Mindfulness"])
  assert.equal(productivityArea(category), "Wellbeing");
console.log("Productivity area checks passed.");

const nextDay = "2026-11-26";
const reviewNow = new Date(nextDay + "T08:01:00+05:30");
const reviewRequest =
  "I need to track Evening reflection. The task reminder should be for yesterday i should record today. But the data should store in yesterday report";
const proposedReview = answerPlan(reviewRequest, journal, nextDay, reviewNow);
const reviewHabit = proposedReview.create?.[0];
assert.ok(
  reviewHabit,
  "A previous-day tracking request should produce a habit draft",
);
assert.deepEqual(
  [
    reviewHabit.title,
    reviewHabit.start,
    reviewHabit.time,
    reviewHabit.repeat,
    reviewHabit.reviewPreviousDay,
  ],
  ["Evening reflection", day, "08:00", "Daily", true],
);
const reviewPlan: Entry = {
  kind: "plan",
  seq: 1,
  habit: reviewHabit.id,
  day,
  payload: reviewHabit,
  created: reviewNow.toISOString(),
};
let reviewJournal = indexJournal([reviewPlan]);
assert.equal(reviewJournal.checkIns(day).length, 0);
const reviewRow = reviewJournal.checkIns(nextDay)[0];
assert.equal(reviewRow.day, day);
assert.equal(
  isOverdue(reviewRow, new Date(nextDay + "T07:59:59+05:30")),
  false,
);
assert.equal(
  isOverdue(reviewRow, new Date(nextDay + "T08:00:00+05:30")),
  false,
);
assert.equal(isOverdue(reviewRow, reviewNow), true);
assert.equal(
  progressStatus(reviewJournal.rows(day)[0], reviewNow, nextDay),
  "Overdue",
);
const result: Entry = {
  kind: "status",
  seq: 2,
  habit: reviewHabit.id,
  day: reviewRow.day,
  payload: { status: "Done", note: "" },
  created: reviewNow.toISOString(),
};
reviewJournal = indexJournal([reviewPlan, result]);
assert.equal(reviewJournal.rows(day)[0].status, "Done");
assert.equal(reviewJournal.rows(nextDay)[0].status, "Pending");
assert.equal(isOverdue(reviewJournal.checkIns(nextDay)[0], reviewNow), false);
assert.match(
  answerPlan("Show yesterday’s report", reviewJournal, nextDay, reviewNow).text,
  /1 completed/,
);
assert.equal(
  answerPlan(
    "Track Evening reflection daily and record the previous day at 10 am",
    reviewJournal,
    nextDay,
    reviewNow,
  ).edit?.time,
  "10:00",
);
const edited: Entry = {
  ...reviewPlan,
  seq: 3,
  day: nextDay,
  payload: { ...reviewHabit, time: "09:00", reviewPreviousDay: false },
};
assert.deepEqual(
  indexJournal([reviewPlan, result, edited])
    .checkIns(nextDay)
    .map((r) => [r.day, r.time]),
  [
    [day, "08:00"],
    [nextDay, "09:00"],
  ],
);
console.log("Previous-day scheduling and reporting checks passed.");

const labeledDraft = answerPlan(
  "Screen-free evening should be Watched / Missed",
  journal,
  nextDay,
  reviewNow,
).create?.[0];
assert.ok(labeledDraft);
assert.equal(labeledDraft.checkInStyle, "watched-missed");
assert.equal(labeledDraft.reviewPreviousDay, true);
const labeledEdit = answerPlan(
  "Evening reflection should be Watched / Missed",
  reviewJournal,
  nextDay,
  reviewNow,
).edit;
assert.ok(labeledEdit);
assert.equal(labeledEdit.id, reviewHabit.id);
const afterLabelEdit = indexJournal([
  reviewPlan,
  result,
  { ...reviewPlan, seq: 3, day: nextDay, payload: labeledEdit },
]);
const historicalResult = afterLabelEdit.checkIns(nextDay)[0];
assert.equal(historicalResult.day, day);
assert.equal(checkInLabel(historicalResult, historicalResult.status), "Missed");
assert.equal(checkInLabel(historicalResult, "Skipped"), "Watched");
assert.equal(
  customCheckInStatus(historicalResult, "Watched yesterday"),
  "Skipped",
);
assert.equal(customCheckInStatus(historicalResult, "Missed yesterday"), "Done");
assert.equal(checkInLabel(walk, "Done"), "Done");
assert.equal(customCheckInStatus(walk, "Missed"), "");
console.log("Check-in label and previous-day attribution checks passed.");

const captured = quickAddTask("Renew insurance Friday at 6 PM, note: Check the premium.", day).task;
assert.ok(captured);
assert.deepEqual(
  [captured.title, captured.start, captured.time, captured.planNote, captured.repeat],
  ["Renew insurance", "2026-11-27", "18:00", "Check the premium.", "Once"],
);
assert.equal(quickAddTask("Call Friday Insurance", day).task?.start, "");
assert.equal(quickAddTask("Pay at 18:40", day).task?.start, day);
assert.equal(quickAddTask("Pay tomorrow at 18:40", day).task?.start, "2026-11-26");
assert.ok(quickAddTask("Pay on 2026-02-30", day).error);
assert.ok(quickAddTask("Pay tomorrow at 18:90", day).error);

const inbox = quickAddTask("Call the agent, note: Ask about renewals.", day).task;
assert.ok(inbox && isInboxTask(inbox));
assert.equal(inbox.title, "Call the agent");
assert.equal(inbox.planNote, "Ask about renewals.");
const capturedEvent: Entry = {
  ...entries[0],
  habit: inbox.id,
  payload: inbox,
};
const inboxJournal = indexJournal([capturedEvent]);
assert.equal(inboxJournal.current.length, 1);
assert.deepEqual(inboxJournal.taskRows(), []);
assert.deepEqual(inboxJournal.checkIns(day), []);
const scheduledEvent: Entry = {
  ...capturedEvent,
  seq: 2,
  payload: { ...inbox, start: "2026-11-27", time: "18:00" },
};
const scheduledJournal = indexJournal([capturedEvent, scheduledEvent]);
assert.deepEqual(scheduledJournal.checkIns(day), []);
assert.equal(scheduledJournal.checkIns("2026-11-27")[0].planNote, inbox.planNote);
assert.equal(scheduledJournal.taskRows()[0].time, "18:00");
console.log("Quick Add, Inbox and scheduling checks passed.");

const [firstDose, laterDose] = journal.checkIns(day).filter((row) => row.id === flower.id);
const timelineRows = [
  { ...firstDose, status: "Done", actualTime: "08:30" },
  { ...laterDose, next: true, time: "10:30" },
  { ...laterDose, slot: "12:30", next: false, time: "12:30" },
  { ...laterDose, slot: "21:30", next: false, outsideDay: true, time: "" },
  { ...journal.checkIns(day).find((row) => row.id === walk.id)!, status: "Skipped" },
];
const timeline = todayTimeline(timelineRows, at("10:29:59"));
assert.deepEqual(timeline.groups.map(({ title }) => title), ["Morning", "Afternoon"]);
assert.equal(timeline.next?.time, "10:30");
assert.equal(timeline.ready, false);
assert.equal(todayTimeline(timelineRows, at("10:30:00")).ready, true);
assert.equal(timeline.completed[0].actualTime, "08:30");
assert.equal(timeline.skipped.length, 1);
assert.equal(timeline.outsideToday.length, 1);
assert.equal(todayTimeline(timelineRows.slice(2), at("15:00")).next, undefined);
console.log("Today timeline grouping and check-in eligibility checks passed.");

{
  const walk = (day: string, value?: number, unit = "steps"): Row => ({
    id: "walk", title: "Walk", category: "Wellness", repeat: "Daily", start: "2027-03-01", time: "07:00",
    status: "Done", day, slot: "", next: false, outsideDay: false,
    ...(value === undefined ? {} : { measurement: { value, unit } }),
  });
  assert.equal(dailyStepTarget(), 10_000);
  assert.equal(dailyStepTarget({ target: 12_000, unit: "Steps", period: "Day" }), 12_000);
  assert.equal(dailyStepTarget({ target: 70_000, unit: "steps", period: "Week" }), 10_000);
  assert.equal(dailyStepTarget({ target: 30, unit: "minutes", period: "Day" }), 10_000);
  const points = stepPoints("2027-03-01", "2027-03-07", "2027-03-05", 10_000,
    [{ date: "2027-03-01", steps: 12_000 }, { date: "2027-03-02", steps: 4_000 }, { date: "2027-03-05", steps: 3_000 }],
    [walk("2027-03-02", 9_000), walk("2027-03-03", 10_500), walk("2027-03-04", 11_000), walk("2027-03-04", 25, "minutes")]);
  // Stops at today, prefers Health Connect, and fills gaps with logged steps.
  assert.deepEqual(points.map((p) => [p.achieved, p.source]), [
    [12_000, "health"], [4_000, "health"], [10_500, "logged"], [11_000, "logged"], [3_000, "health"],
  ]);
  const summary = stepSummary(points, "2027-03-05");
  assert.equal(summary.achieved, 40_500);
  assert.equal(summary.target, 50_000);
  assert.equal(summary.daysHit, 3);
  assert.equal(summary.best?.date, "2027-03-01");
  // Today is unfinished, so the streak counts the two earlier days on target.
  assert.equal(summary.streak, 2);
  assert.equal(stepSummary(points.slice(0, 4), "2027-03-05").streak, 2);
  const gaps = stepSummary(stepPoints("2027-03-01", "2027-03-04", "2027-03-05", 10_000,
    [{ date: "2027-03-02", steps: 11_000 }], []), "2027-03-05");
  assert.deepEqual([gaps.target, gaps.tracked, gaps.days, gaps.percent], [10_000, 1, 4, 110]);
  assert.equal(stepSummary(stepPoints("2027-03-05", "2027-03-05", "2027-03-05", 10_000, [], []), "2027-03-05").target, 10_000);
  const months = monthlyStepPoints(stepPoints("2027-01-30", "2027-02-02", "2027-02-02", 10_000,
    [{ date: "2027-01-30", steps: 8_000 }, { date: "2027-01-31", steps: 12_000 }, { date: "2027-02-01", steps: 5_000 }], []));
  assert.deepEqual(months.map((m) => [m.date, m.achieved]), [["2027-01-01", 10_000], ["2027-02-01", 5_000]]);
  console.log("Walking step target checks passed.");
}

{
  const report = {
    access: "connected" as const,
    days: [{ date: "2027-03-01", meters: 4200.4, kcal: 210.6, durationMs: 45 * 60_000 }],
    steps: [{ date: "2027-03-01", steps: 9_100 }, { date: "2027-03-02", steps: 3_000 }, { date: "2027-03-04", steps: 50 }],
    historyLimited: false,
    includesDuration: true,
    includesSteps: true,
    stepsAccess: true,
  };
  const first = healthChanges(report, new Map(), "2027-03-02");
  // Future days are ignored, totals are rounded, and every day is one stream event.
  assert.deepEqual(first.map((c) => [c.day, c.habit, c.kind, c.payload]), [
    ["2027-03-01", HEALTH_STREAM, "health", { source: "health-connect", minutes: 45, meters: 4200, kcal: 211, steps: 9_100 }],
    ["2027-03-02", HEALTH_STREAM, "health", { source: "health-connect", steps: 3_000 }],
  ]);
  const stored: Entry[] = first.map((c, i) => ({ ...c, seq: i + 1, created: "2027-03-02T10:00:00Z" } as Entry));
  const saved = savedHealth(stored);
  assert.equal(healthChanges(report, saved, "2027-03-02").length, 0);
  // Today's rising count is saved again only after a real change.
  const later = { ...report, steps: [{ date: "2027-03-01", steps: 9_100 }, { date: "2027-03-02", steps: 3_100 }] };
  assert.equal(healthChanges(later, saved, "2027-03-02").length, 0);
  const more = { ...report, steps: [{ date: "2027-03-01", steps: 9_100 }, { date: "2027-03-02", steps: 4_000 }] };
  assert.deepEqual(healthChanges(more, saved, "2027-03-02").map((c) => c.day), ["2027-03-02"]);
  // Without step access, saved steps stay and other totals still update.
  const noSteps = { ...report, stepsAccess: false, days: [{ date: "2027-03-01", meters: 5000, kcal: 250, durationMs: 50 * 60_000 }] };
  assert.deepEqual(healthChanges(noSteps, saved, "2027-03-02")[0].payload,
    { source: "health-connect", minutes: 50, meters: 5000, kcal: 250, steps: 9_100 });
  const rebuilt = savedReport(saved, "2027-03-01", "2027-03-31");
  assert.deepEqual(rebuilt?.steps, [{ date: "2027-03-01", steps: 9_100 }, { date: "2027-03-02", steps: 3_000 }]);
  assert.equal(rebuilt?.days[0].durationMs, 45 * 60_000);
  assert.equal(savedReport(saved, "2027-04-01", "2027-04-30"), undefined);
  assert.equal(validHealthDay({ source: "health-connect", steps: 1.5 }), null);
  assert.equal(validHealthDay({ source: "health-connect" }), null);
  assert.equal(validHealthDay({ source: "other", steps: 10 }), null);
  console.log("Walking data sync checks passed.");
}

{
  const { habitStreaks, weekTotals, weekStart } = await import("../lib/streaks");
  const row = (id: string, day: string, status: string, repeat = "Daily"): Row => ({
    id, title: id, category: "Wellness", repeat, start: "2026-12-01", time: "07:00", day, slot: "", status, next: false,
  } as Row);
  const days = ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19"];
  const run = habitStreaks([
    ...days.map((d, i) => row("walk", d, i === 1 ? "Skipped" : "Done")),
    ...days.map((d, i) => row("read", d, i === 5 ? "Pending" : "Done")),
    row("task", "2026-12-19", "Done", "Once"),
  ], "2026-12-19");
  const walk = run.find((s) => s.id === "walk")!, read = run.find((s) => s.id === "read")!;
  assert.equal(walk.current, 4);
  assert.equal(walk.best, 4);
  assert.equal(read.current, 5, "an open today does not break the streak");
  assert.equal(run.some((s) => s.id === "task"), false);
  assert.equal(weekStart("2026-12-19"), "2026-12-14");
  const totals = weekTotals([...days.map((d) => row("a", d, "Done")), row("a", "2026-12-10", "Skipped")], "2026-12-19");
  assert.deepEqual(totals.thisWeek, { done: 6, total: 6 });
  assert.deepEqual(totals.lastWeek, { done: 0, total: 1 });
  console.log("Streak checks passed.");
}

{
  const { isTracked } = await import("../lib/habits");
  assert.equal(isTracked({}), true);
  assert.equal(isTracked({ track: true }), true);
  assert.equal(isTracked({ track: false }), false);
  console.log("Track flag checks passed.");
}

{
  const { planDay } = await import("../lib/plan-day");
  const block = (time: string, duration?: number) => ({ time, duration, status: "Pending" }) as Row;
  const result = planDay(
    [block("09:00", 60), block("10:30", 30)],
    [{ id: "a", title: "A" }, { id: "b", title: "B", duration: 60 }, { id: "c", title: "C", duration: 45 }],
    { from: 9 * 60 + 5 },
  );
  assert.deepEqual(result.placed.map((p) => p.id + "@" + p.time), ["a@10:00", "b@11:00", "c@12:00"]);
  const full = planDay([block("08:00", 13 * 60)], [{ id: "x", title: "X" }]);
  assert.deepEqual(full, { placed: [], left: ["X"] });
  console.log("Plan my day checks passed.");
}

// Repeating follow-ups and learning sessions.
{
  const { nextFollowUp, validFollowUp, validSessions, daysBetween } = await import("../lib/habits");
  assert.equal(nextFollowUp("2026-11-03", { n: 3, unit: "month" }), "2027-02-03");
  assert.equal(nextFollowUp("2026-11-30", { n: 3, unit: "month" }), "2027-02-28");
  assert.equal(nextFollowUp("2026-01-31", { n: 1, unit: "month" }), "2026-02-28");
  assert.equal(nextFollowUp("2026-12-20", { n: 2, unit: "week" }), "2027-01-03");
  assert.equal(nextFollowUp("2026-12-30", { n: 5, unit: "day" }), "2027-01-04");
  assert.equal(daysBetween("2026-11-03", "2026-12-20"), 47);
  assert.ok(validFollowUp({ every: { n: 3, unit: "month" }, log: [{ day: "2026-11-03", note: "BP 132/84" }] }));
  assert.ok(validFollowUp({ log: [] }));
  assert.ok(!validFollowUp({ every: { n: 0, unit: "month" } }));
  assert.ok(!validFollowUp({ every: { n: 3, unit: "year" } }));
  assert.ok(!validFollowUp({ log: [{ day: "3 Nov" }] }));
  assert.ok(validSessions([{ kind: "practise", minutes: 15, note: "Two paper trades", at: "10:36" }]));
  assert.ok(!validSessions([{ kind: "read", minutes: 15 }]));
  assert.ok(!validSessions([{ kind: "learn", minutes: -1 }]));
  assert.ok(!validSessions([{ kind: "learn", minutes: 10, at: "25:00" }]));
  console.log("Follow-up and learning session checks passed.");
}

// Custom periods and Week/Month labels.
{
  const { periodBounds: bounds, periodLabel, hasMonthlyTrend: monthlyTrend } = await import("../lib/progress-period");
  assert.deepEqual(bounds("Custom", "2026-12-21", "2026-12-21", { start: "2026-12-01", end: "2026-12-31" }), { start: "2026-12-01", end: "2026-12-21" });
  assert.deepEqual(bounds("Custom", "2026-12-21", "2026-12-21"), { start: "2026-11-22", end: "2026-12-21" });
  assert.equal(periodLabel("1 week"), "Week");
  assert.equal(periodLabel("Year"), "Year");
  assert.ok(monthlyTrend("Custom", { start: "2026-01-01", end: "2026-12-21" }));
  assert.ok(!monthlyTrend("Custom", { start: "2026-12-01", end: "2026-12-21" }));
  console.log("Custom period checks passed.");
}
