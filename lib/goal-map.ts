import type { Entry, Row } from "./habits";

export const goalMapYear = 2027;
export const goalMapStart = `${goalMapYear}-01-01`;
export const goalMapEnd = `${goalMapYear}-12-31`;
export const goalVisionLimit = 360;
export const goalAreas = [
  "Career", "Finances", "Health", "Family", "Relationships", "Learning", "Hobbies", "Mindset",
] as const;
export type GoalArea = (typeof goalAreas)[number];
export type GoalMapChange = {
  area: GoalArea;
} & ({ type: "vision"; vision: string } | { type: "link"; linked: boolean });

export function parseGoalMapChange(value: unknown): GoalMapChange | null {
  if (!value || typeof value !== "object") return null;
  const change = value as Record<string, unknown>;
  const area = goalAreas.find((item) => item === change.area);
  if (!area) return null;
  if (change.type === "vision" && typeof change.vision === "string" &&
      change.vision.trim() && change.vision.length <= goalVisionLimit)
    return { area, type: "vision", vision: change.vision.trim() };
  if (change.type === "link" && typeof change.linked === "boolean")
    return { area, type: "link", linked: change.linked };
  return null;
}

export function readGoalMap(entries: Entry[]) {
  const goals = new Map<GoalArea, { vision: string; actions: Set<string> }>();
  for (const entry of entries) {
    if (entry.kind !== "goal-map") continue;
    const change = entry.payload as GoalMapChange;
    const goal = goals.get(change.area) ?? { vision: "", actions: new Set<string>() };
    if (change.type === "vision") goal.vision = change.vision;
    else if (change.linked) goal.actions.add(entry.habit);
    else goal.actions.delete(entry.habit);
    goals.set(change.area, goal);
  }
  return goals;
}

export function countGoalCheckIns(rows: Row[], ids: ReadonlySet<string>, through: string) {
  const counts = new Map<string, { done: number; scheduled: number }>();
  const end = through < goalMapEnd ? through : goalMapEnd;
  for (const row of rows) {
    if (row.day < goalMapStart || row.day > end || row.outsideDay || !ids.has(row.id)) continue;
    const count = counts.get(row.id) ?? { done: 0, scheduled: 0 };
    count.scheduled++;
    if (row.status === "Done") count.done++;
    counts.set(row.id, count);
  }
  return counts;
}
