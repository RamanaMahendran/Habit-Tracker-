import { useEffect, useRef, useState } from "react";
import { BookOpen, Briefcase, Circle, Flower2, Heart, HeartPulse, House, LayoutGrid, Palette, Sprout, Wallet } from "lucide-react";
import { isTask, type Habit } from "@/lib/habits";
import {
  goalAreas, goalMapStart, goalMapYear, goalVisionLimit,
  type GoalArea, type GoalMapChange, type countGoalCheckIns, type readGoalMap,
} from "@/lib/goal-map";

const icons = [Briefcase, Wallet, HeartPulse, House, Heart, BookOpen, Palette, Flower2];

export function GoalMap({ goals, counts, plans, today, busy, onSave, onCreate }: {
  goals: ReturnType<typeof readGoalMap>;
  counts: ReturnType<typeof countGoalCheckIns>;
  plans: Habit[];
  today: string;
  busy: boolean;
  onSave: (change: GoalMapChange, planId?: string) => Promise<boolean>;
  onCreate: (area: GoalArea, task: boolean) => void;
}) {
  const [layout, setLayout] = useState<"cards" | "circle">("cards");
  const [selected, setSelected] = useState<GoalArea>();
  const [visionDraft, setVisionDraft] = useState<string | null>(null);
  const [linkId, setLinkId] = useState("");
  const detailHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { detailHeading.current?.focus(); }, [selected]);
  const goal = selected ? goals.get(selected) : undefined;
  const vision = visionDraft ?? goal?.vision ?? "";
  const actions = plans.filter((plan) => goal?.actions.has(plan.id));
  const available = plans.filter((plan) => !plan.archived && !goal?.actions.has(plan.id));

  return (
    <div className="goal-map">
      <div className="goal-map-toolbar">
        <p>Choose a life area to set a goal and link actions from your planner.</p>
        <div className="plan-type goal-map-toggle" role="group" aria-label="Goal Map layout">
          <button type="button" aria-pressed={layout === "cards"} onClick={() => setLayout("cards")}><LayoutGrid size={15} aria-hidden="true" /> Cards</button>
          <button type="button" aria-pressed={layout === "circle"} onClick={() => setLayout("circle")}><Circle size={15} aria-hidden="true" /> Circle</button>
        </div>
      </div>
      <div className="goal-map-body" data-layout={layout}>
      <div className={layout === "circle" ? "goal-map-circle" : "goal-map-cards"}>
        {layout === "circle" && (
          <div className="goal-map-center" aria-hidden="true"><Sprout size={25} />{goalMapYear}</div>
        )}
        {goalAreas.map((area, i) => {
          const Icon = icons[i];
          const summary = goals.get(area);
          const totalDone = [...(summary?.actions ?? [])].reduce((sum, id) => sum + (counts.get(id)?.done ?? 0), 0);
          const totalScheduled = [...(summary?.actions ?? [])].reduce((sum, id) => sum + (counts.get(id)?.scheduled ?? 0), 0);
          return (
            <button type="button" key={area}
              className="goal-map-area" data-has-goal={Boolean(summary?.vision)} aria-pressed={selected === area}
              onClick={() => { setSelected(area); setVisionDraft(null); setLinkId(""); }}>
              <Icon size={17} aria-hidden="true" />
              <span><strong>{area}</strong>
                <small>{summary?.vision || "Set a goal"}</small>
                {(summary?.actions.size ?? 0) > 0 && (
                  <small>
                    {summary!.actions.size} {summary!.actions.size === 1 ? "activity" : "activities"}
                    {totalScheduled > 0 && ` · ${totalDone}/${totalScheduled} done`}
                  </small>
                )}
              </span>
            </button>
          );
        })}
      </div>
      {selected && (
        <section className="card goal-map-detail" aria-labelledby="goal-map-detail-heading">
          <h2 id="goal-map-detail-heading" ref={detailHeading} tabIndex={-1}>{selected}</h2>
          <form className="fields goal-vision-form" onSubmit={async (event) => {
            event.preventDefault();
            if (await onSave({ type: "vision", area: selected, vision: vision.trim() })) setVisionDraft(null);
          }}>
            <label>What do you want to achieve in {goalMapYear}?
              <textarea value={vision} rows={2} required maxLength={goalVisionLimit}
                onChange={(event) => setVisionDraft(event.target.value)} />
            </label>
            <button type="submit" className="primary"
              disabled={busy || !vision.trim() || vision.trim() === goal?.vision}>Save goal</button>
          </form>
          {goal?.vision && (
            <div className="goal-actions">
              <h3>Actions</h3>
              {today < goalMapStart && <p className="goal-map-note">Progress starts on 1 January {goalMapYear}.</p>}
              <ul>
                {actions.map((plan) => {
                  const count = counts.get(plan.id);
                  return (
                    <li key={plan.id}>
                      <div>
                        <strong>{plan.title}</strong>
                        <small>{isTask(plan) ? "Task" : "Habit"}{plan.archived && " · Archived"} · {count?.scheduled
                          ? `${count.done} of ${count.scheduled} check-ins completed`
                          : "No check-ins scheduled yet"}</small>
                      </div>
                      <button className="linkbtn" type="button" aria-label={`Unlink ${plan.title}`} disabled={busy}
                        onClick={() => void onSave({ type: "link", area: selected, linked: false }, plan.id)}>Unlink</button>
                    </li>
                  );
                })}
              </ul>
              <div className="goal-new-actions">
                <button className="secondary" type="button" disabled={busy} onClick={() => onCreate(selected, false)}>New habit</button>
                <button className="secondary" type="button" disabled={busy} onClick={() => onCreate(selected, true)}>New task</button>
              </div>
              {available.length > 0 && (
                <form className="fields goal-link-existing" onSubmit={async (event) => {
                  event.preventDefault();
                  if (linkId && await onSave({ type: "link", area: selected, linked: true }, linkId)) setLinkId("");
                }}>
                  <label>Link an existing habit or task
                    <select value={linkId} onChange={(event) => setLinkId(event.target.value)}>
                      <option value="">Choose an action</option>
                      {available.map((plan) => <option value={plan.id} key={plan.id}>{plan.title}</option>)}
                    </select>
                  </label>
                  <button className="secondary" type="submit" disabled={busy || !linkId}>Link</button>
                </form>
              )}
            </div>
          )}
        </section>
      )}
      </div>
    </div>
  );
}
