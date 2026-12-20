import { classification, topics } from "@/lib/categories";
import { owner } from "@/lib/journal-owner";
import { parseGoalMapChange } from "@/lib/goal-map";
import { HEALTH_STREAM, validHealthDay } from "@/lib/health-log";
import { slotTimes } from "@/lib/interval";
import { env } from "cloudflare:workers";
import {
  categories,
  frequencies,
  indiaDay,
  indiaTime,
  type CheckIn,
  rowsForHabit,
  scheduled,
  moveDay,
  type Habit,
  goalPeriods,
  validQuantity,
  validUnit,
  planNoteLimit,
  isTask,
  isInboxTask,
  validDuration,
  NEXT_STEP_LIMIT,
  validRating,
  validSteps,
  validFollowUp,
  validSessions,
  PROMPT_LIMIT,
} from "@/lib/habits";
// Optional learning and follow-up details on a plan.
const validPractise = (value: unknown) =>
  value === undefined || (Number.isInteger(value) && (value as number) >= 0 && (value as number) <= 600);
const validPrompt = (value: unknown) =>
  value === undefined || (typeof value === "string" && value.length <= PROMPT_LIMIT);
const planExtrasValid = (h: Habit) =>
  validPractise(h.practise) && validPrompt(h.prompt) &&
  (h.followUp === undefined || (isTask(h) && validFollowUp(h.followUp)));
export const dynamic = "force-dynamic";
const reply = (x: unknown, status = 200) =>
  Response.json(x, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
// The platform identity is used only to copy records from the original release.
// Only ChatGPT's hosting sets this header itself. Elsewhere a visitor could send
// it, so hosts that don't vouch for it (Cloudflare) turn it off.
function previousOwner(req: Request) {
  if (env.PLATFORM_IDENTITY === "off") return null;
  return req.headers.get("oai-authenticated-user-id");
}
const uuid = (x: unknown) =>
  typeof x === "string" && /^[0-9a-f-]{36}$/i.test(x);
const date = (x: unknown) =>
  typeof x === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(x) &&
  !isNaN(Date.parse(x)) &&
  new Date(x).toISOString().slice(0, 10) === x;
const validPlanDate = (plan: Habit) =>
  date(plan.start) || (isInboxTask(plan) && plan.time === "" && !plan.reviewPreviousDay && !plan.inDay);

async function restoreBackup(user: string, events: unknown) {
  const alreadyExists = await env.DB!
    .prepare("SELECT 1 FROM habit_journal WHERE owner=? LIMIT 1")
    .bind(user)
    .first();
  if (alreadyExists) return reply({ restored: false });
  if (!Array.isArray(events) || events.length > 50_000)
    return reply({ error: "Invalid backup history." }, 400);
  if (!events.length) return reply({ restored: false });
  let previousSeq = 0;
  for (const entry of events) {
    if (!entry || !Number.isSafeInteger(entry.seq) || entry.seq <= previousSeq ||
        !uuid(entry.uid) || !uuid(entry.habit) || !date(entry.day) ||
        typeof entry.created !== "string" || !Number.isFinite(Date.parse(entry.created)) ||
        !entry.payload || typeof entry.payload !== "object")
      return reply({ error: "Invalid backup history." }, 400);
    previousSeq = entry.seq;
    const value = entry.payload;
    if (entry.kind === "plan") {
      if (value.id !== entry.habit || typeof value.title !== "string" ||
          !value.title.trim() || value.title.length > 160 || !validPlanDate(value) ||
          (value.planNote !== undefined && (typeof value.planNote !== "string" || value.planNote.length > planNoteLimit)) ||
          !frequencies.includes(value.repeat) || !categories.includes(value.category) ||
          typeof value.time !== "string" || (value.time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(value.time)) ||
          (value.inDay && !slotTimes(value.time, value.inDay).length) ||
          (value.duration !== undefined && !validDuration(value.duration)) ||
          (value.journal !== undefined && typeof value.journal !== "boolean") ||
          (value.track !== undefined && typeof value.track !== "boolean") ||
          (value.doing !== undefined && typeof value.doing !== "boolean") ||
          (value.steps !== undefined && !validSteps(value.steps)) ||
          !planExtrasValid(value) ||
          (value.goal && (!validQuantity(value.goal.target) || !validUnit(value.goal.unit) || !goalPeriods.includes(value.goal.period))) ||
          (value.repeat === "Every N days" && (!Number.isInteger(value.dayInterval) || value.dayInterval < 2 || value.dayInterval > 365)) ||
          (value.repeat === "Custom days" && (!Array.isArray(value.weekdays) || !value.weekdays.length ||
            value.weekdays.some((day: number) => !Number.isInteger(day) || day < 0 || day > 6))))
        return reply({ error: "Invalid habit in backup." }, 400);
    } else if (entry.kind === "goal-map") {
      if (!parseGoalMapChange(value)) return reply({ error: "Invalid goal in backup." }, 400);
    } else if (entry.kind === "health") {
      if (entry.habit !== HEALTH_STREAM || !validHealthDay(value))
        return reply({ error: "Invalid walking totals in backup." }, 400);
    } else if (entry.kind !== "status" || !["Done", "Skipped", "Pending"].includes(value.status) ||
        typeof value.note !== "string" || value.note.length > 1000 ||
        (value.nextStep !== undefined && (typeof value.nextStep !== "string" || value.nextStep.length > NEXT_STEP_LIMIT)) ||
        (value.rating !== undefined && !validRating(value.rating)) ||
        !validPractise(value.practise) ||
        (value.sessions !== undefined && !validSessions(value.sessions)) ||
        (value.slot !== undefined && typeof value.slot !== "string") ||
        (value.actualTime !== undefined && (typeof value.actualTime !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value.actualTime))) ||
        (value.measurement && (!validQuantity(value.measurement.value) || !validUnit(value.measurement.unit)))) {
      return reply({ error: "Invalid check-in in backup." }, 400);
    }
  }
  // Keep each bound JSON parameter below D1's string limit. A single insert
  // preserves the event order and leaves an existing journal intact.
  const parts: string[] = [];
  const encoder = new TextEncoder();
  let chunk: string[] = [];
  let size = 0;
  for (const entry of events) {
    const line = JSON.stringify(entry);
    const bytes = encoder.encode(line).byteLength + 1;
    if (bytes > 8_000) return reply({ error: "A backup entry is too large." }, 400);
    if (size + bytes > 500_000) {
      parts.push("[" + chunk.join(",") + "]");
      chunk = [];
      size = 0;
    }
    chunk.push(line);
    size += bytes;
  }
  if (chunk.length) parts.push("[" + chunk.join(",") + "]");
  if (parts.length > 26) return reply({ error: "This backup is too large to restore." }, 413);
  const input = parts.map(() => "SELECT value FROM json_each(?)").join(" UNION ALL ");
  const result = await env.DB!.prepare(
    `WITH backup(value) AS (${input})
     INSERT INTO habit_journal(owner,uid,habit,kind,day,payload,created)
     SELECT ?, json_extract(value,'$.uid'), json_extract(value,'$.habit'),
       json_extract(value,'$.kind'), json_extract(value,'$.day'),
       json_extract(value,'$.payload'), json_extract(value,'$.created')
     FROM backup WHERE NOT EXISTS (SELECT 1 FROM habit_journal WHERE owner=?)
     ORDER BY json_extract(value,'$.seq')`,
  ).bind(...parts, user, user).run();
  return reply({ restored: result.meta.changes > 0 });
}
export async function GET(req: Request) {
  const user = await owner(req);
  if (!user)
    return reply({ error: "Reload Steps to open your journal." }, 401);
  const after = Number(new URL(req.url).searchParams.get("after") || 0);
  if (!Number.isSafeInteger(after) || after < 0)
    return reply({ error: "Invalid cursor." }, 400);
  const legacy = previousOwner(req);
  const legacyAvailable =
    !after && legacy
      ? Boolean(
          await env
            .DB!.prepare(
              "SELECT 1 FROM habit_journal old WHERE old.owner=? AND NOT EXISTS (SELECT 1 FROM habit_journal dest WHERE dest.owner=? AND dest.uid=old.uid) LIMIT 1",
            )
            .bind(legacy, user)
            .first(),
        )
      : false;
  const result = await env
    .DB!.prepare(
      "SELECT seq,uid,habit,kind,day,payload,created FROM habit_journal WHERE owner=? AND seq>? ORDER BY seq LIMIT 500",
    )
    .bind(user, after)
    .all();
  return reply({
    events: result.results.map((r) => ({
      ...r,
      payload: JSON.parse(String(r.payload)),
    })),
    more: result.results.length === 500,
    legacyAvailable,
  });
}
export async function POST(req: Request) {
  const user = await owner(req);
  if (!user)
    return reply({ error: "Reload Steps to save your changes." }, 401);
  if (
    req.headers.get("origin") !== new URL(req.url).origin ||
    !req.headers.get("content-type")?.includes("application/json")
  )
    return reply({ error: "Invalid request." }, 403);
  const body = (await req.json().catch(() => null)) as {
    events?: unknown;
    action?: unknown;
  } | null;
  if (body?.action === "restore-backup") return restoreBackup(user, body.events);
  if (body?.action === "import-previous") {
    const legacy = previousOwner(req);
    if (!legacy)
      return reply(
        {
          error:
            "Open the previous journal with its original account to import it.",
        },
        401,
      );
    const result = await env
      .DB!.prepare(
        "INSERT INTO habit_journal(owner,uid,habit,kind,day,payload,created) SELECT ?,uid,habit,kind,day,payload,created FROM habit_journal WHERE owner=? ORDER BY seq ON CONFLICT(owner,uid) DO NOTHING",
      )
      .bind(user, legacy)
      .run();
    return reply({ imported: result.meta.changes });
  }
  const batch = body?.events;
  if (!Array.isArray(batch) || batch.length < 1 || batch.length > 8)
    return reply({ error: "Invalid change." }, 400);
  const ops: { statement: D1PreparedStatement; uid: string }[] = [],
    today = indiaDay();
  for (const e of batch) {
    if (!e || !uuid(e.uid) || !uuid(e.habit) || !e.payload || !date(e.day))
      return reply({ error: "Invalid change." }, 400);
    const saved = await env.DB!
      .prepare("SELECT 1 FROM habit_journal WHERE owner=? AND uid=?")
      .bind(user, e.uid)
      .first();
    if (saved) continue;
    if (e.postponeTo !== undefined) {
      if (batch.length !== 1 || e.kind !== "plan" || !date(e.postponeTo) ||
          !date(e.payload.start) || e.postponeTo <= today)
        return reply({ error: "Choose a future date for this task." }, 400);
      const from = e.payload.start as string;
      // Match the current task and its latest check-ins in the same write so
      // an edit on another device cannot overwrite its reminder or history.
      const moved = await env.DB!.prepare(`
        INSERT INTO habit_journal(owner,uid,habit,kind,day,payload,created)
        SELECT plan.owner,?,plan.habit,'plan',?,
          json_set(plan.payload,'$.start',CASE WHEN json_extract(plan.payload,'$.reviewPreviousDay')=1
            THEN date(?,'-1 day') ELSE ? END),?
        FROM habit_journal plan
        WHERE plan.seq=(SELECT MAX(seq) FROM habit_journal WHERE owner=? AND habit=? AND kind='plan')
          AND json_extract(plan.payload,'$.repeat')='Once'
          AND COALESCE(json_extract(plan.payload,'$.archived'),0)=0
          AND json_extract(plan.payload,'$.start')=?
          AND ?>CASE WHEN json_extract(plan.payload,'$.reviewPreviousDay')=1
            THEN date(?,'+1 day') ELSE ? END
          AND NOT EXISTS (
            SELECT 1 FROM (
              SELECT json_extract(payload,'$.status') AS status,
                row_number() OVER (PARTITION BY COALESCE(json_extract(payload,'$.slot'),'') ORDER BY seq DESC) AS latest
              FROM habit_journal WHERE owner=? AND habit=? AND day=? AND kind='status'
            ) WHERE latest=1 AND status<>'Pending'
          )
        ON CONFLICT(owner,uid) DO NOTHING
      `).bind(e.uid, from < today ? from : today, e.postponeTo, e.postponeTo, new Date().toISOString(),
        user, e.habit, from, e.postponeTo, from, from, user, e.habit, from).run();
      if (!moved.meta.changes && !await env.DB!.prepare("SELECT 1 FROM habit_journal WHERE owner=? AND uid=?")
        .bind(user, e.uid).first())
        return reply({ error: "This task has changed. Refresh the planner and try again." }, 409);
      continue;
    }
    let taskPlanSeq: number | null = null;
    let data,
      day = e.day;
    if (e.kind === "plan") {
      const h = e.payload;
      if (
        typeof h.title !== "string" ||
        !h.title.trim() ||
        h.title.length > 160 ||
        (h.planNote !== undefined && (typeof h.planNote !== "string" || h.planNote.length > planNoteLimit)) ||
        !validPlanDate(h) ||
        (h.checkInStyle !== undefined && h.checkInStyle !== "watched-missed") ||
        (h.reviewPreviousDay !== undefined &&
          typeof h.reviewPreviousDay !== "boolean") ||
        (h.reviewPreviousDay && (!h.time || h.inDay || h.rolling)) ||
        (h.inDay !== undefined &&
          (!h.inDay ||
            typeof h.inDay !== "object" ||
            !slotTimes(h.time, h.inDay).length)) ||
        !categories.includes(h.category) ||
        (h.autoCategory !== undefined && typeof h.autoCategory !== "boolean") ||
        (h.subcategory !== undefined &&
          h.subcategory !== "General" &&
          !topics(h.category).some((t) => t.name === h.subcategory)) ||
        !frequencies.includes(h.repeat) ||
        (h.repeat === "Custom days" &&
          (!Array.isArray(h.weekdays) || !h.weekdays.length || h.weekdays.length > 7 ||
            h.weekdays.some((n: number) => !Number.isInteger(n) || n < 0 || n > 6))) ||
        (h.repeat === "Every N days" &&
          (!Number.isInteger(h.dayInterval) || h.dayInterval < 2 || h.dayInterval > 365)) ||
        (h.goal !== undefined && (!h.goal || !validQuantity(h.goal.target) ||
          !validUnit(h.goal.unit) || !goalPeriods.includes(h.goal.period))) ||
        typeof h.time !== "string" ||
        (h.time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(h.time)) ||
        (h.duration !== undefined && !validDuration(h.duration)) ||
        (h.journal !== undefined && typeof h.journal !== "boolean") ||
        (h.track !== undefined && typeof h.track !== "boolean") ||
        (h.doing !== undefined && typeof h.doing !== "boolean") ||
        (h.steps !== undefined && !validSteps(h.steps)) ||
        !planExtrasValid(h)
      )
        return reply({ error: "Check the habit details." }, 400);
      const last = await env
        .DB!.prepare(
          "SELECT payload FROM habit_journal WHERE owner=? AND habit=? AND kind='plan' ORDER BY seq DESC LIMIT 1",
        )
        .bind(user, e.habit)
        .first<{ payload: string }>();
      const previous = last ? JSON.parse(last.payload) as Habit : undefined;
      const movedTask = !h.archived && isTask(h) && previous && isTask(previous) && previous.start !== h.start;
      day = (!previous || movedTask) && h.start && h.start < today ? h.start : today;
      if (e.applyFrom !== undefined) {
        if (!date(e.applyFrom) || e.applyFrom < today || e.applyFrom > moveDay(today, 366) ||
            !previous || movedTask || isTask(h) || h.archived)
          return reply({ error: "Choose today or a later day for this change." }, 400);
        day = e.applyFrom;
      }
      data = {
        id: e.habit,
        title: h.title.trim(),
        ...(h.planNote?.trim() ? { planNote: h.planNote.trim() } : {}),
        ...classification(h),
        autoCategory: h.autoCategory === true,
        start: h.start,
        time: h.time,
        repeat: h.repeat,
        ...(h.duration ? { duration: h.duration } : {}),
        ...(typeof h.journal === "boolean" ? { journal: h.journal } : {}),
        ...(h.track === false ? { track: false } : {}),
        ...(h.doing === true && isTask(h) ? { doing: true } : {}),
        ...(isTask(h) && h.steps?.length ? { steps: h.steps.map((step: { text: string; done: boolean }) => ({ text: step.text.trim(), done: step.done })) } : {}),
        ...(h.repeat === "Custom days" ? { weekdays: [...new Set(h.weekdays as number[])] } : {}),
        ...(h.repeat === "Every N days" ? { dayInterval: h.dayInterval } : {}),
        ...(h.goal ? { goal: { target: h.goal.target, unit: h.goal.unit, period: h.goal.period } } : {}),
        ...(h.practise ? { practise: h.practise } : {}),
        ...(h.prompt?.trim() ? { prompt: h.prompt.trim() } : {}),
        ...(isTask(h) && h.followUp && (h.followUp.every || h.followUp.log?.length)
          ? { followUp: {
              ...(h.followUp.every ? { every: { n: h.followUp.every.n, unit: h.followUp.every.unit } } : {}),
              ...(h.followUp.log?.length ? { log: h.followUp.log.map((entry: { day: string; note?: string }) =>
                ({ day: entry.day, ...(entry.note?.trim() ? { note: entry.note.trim() } : {}) })) } : {}),
            } }
          : {}),
        archived: h.archived === true,
        ...(h.checkInStyle === "watched-missed"
          ? { checkInStyle: h.checkInStyle }
          : {}),
        ...(h.reviewPreviousDay ? { reviewPreviousDay: true } : {}),
        ...(h.rolling === true && h.inDay && "count" in h.inDay
          ? { rolling: true }
          : {}),
        ...(h.inDay
          ? {
              inDay:
                "until" in h.inDay
                  ? { hours: h.inDay.hours, until: h.inDay.until }
                  : { hours: h.inDay.hours, count: h.inDay.count },
            }
          : {}),
      };
    } else if (e.kind === "status") {
      const v = e.payload;
      if (
        day > today ||
        !["Done", "Skipped", "Pending"].includes(v.status) ||
        typeof v.note !== "string" ||
        v.note.length > 1000 ||
        (v.nextStep !== undefined && (typeof v.nextStep !== "string" || v.nextStep.length > NEXT_STEP_LIMIT)) ||
        (v.rating !== undefined && (v.status !== "Done" || !validRating(v.rating))) ||
        (v.practise !== undefined && (v.status !== "Done" || !validPractise(v.practise))) ||
        (v.sessions !== undefined && (v.status !== "Done" || !validSessions(v.sessions))) ||
        (v.measurement !== undefined && (v.status !== "Done" || !v.measurement ||
          !validQuantity(v.measurement.value) || !validUnit(v.measurement.unit)))
      )
        return reply({ error: "Invalid check-in." }, 400);
      const plan = await env
        .DB!.prepare(
          "SELECT seq,payload FROM habit_journal WHERE owner=? AND habit=? AND kind='plan' AND day<=? ORDER BY day DESC, seq DESC LIMIT 1",
        )
        .bind(user, e.habit, day)
        .first<{ seq: number; payload: string }>();
      if (!plan || !scheduled(JSON.parse(plan.payload) as Habit, day))
        return reply(
          { error: "This habit is not scheduled on that day." },
          409,
        );
      const h = JSON.parse(plan!.payload) as Habit;
      if (isTask(h)) taskPlanSeq = plan.seq;
      if (h.reviewPreviousDay && moveDay(day, 1) > today)
        return reply(
          { error: "Log this check-in on or after its reminder date." },
          409,
        );
      const slots = slotTimes(h.time, h.inDay);
      const slot = v.slot ?? "";
      if (typeof slot !== "string" || (slot && !slots.slice(1).includes(slot)))
        return reply(
          { error: "That check-in time has changed. Refresh the planner." },
          409,
        );
      const actualTime =
        v.status === "Done"
          ? (v.actualTime ?? (day === today ? indiaTime() : undefined))
          : undefined;
      if (
        actualTime !== undefined &&
        (typeof actualTime !== "string" ||
          !/^([01]\d|2[0-3]):[0-5]\d$/.test(actualTime) ||
          (day === today && actualTime > indiaTime()))
      )
        return reply(
          {
            error:
              "Choose the time it actually happened, up to the current time.",
          },
          400,
        );
      if (h.rolling) {
        const latest = await env
          .DB!.prepare(
            "SELECT payload,created FROM habit_journal WHERE owner=? AND habit=? AND day=? AND kind='status' ORDER BY seq",
          )
          .bind(user, e.habit, day)
          .all<{ payload: string; created: string }>();
        const marks = new Map<string, CheckIn>();
        for (const x of latest.results) {
          const m = JSON.parse(x.payload) as CheckIn;
          if (
            m.status === "Done" &&
            !m.actualTime &&
            indiaDay(new Date(x.created)) === day
          )
            m.actualTime = indiaTime(new Date(x.created));
          marks.set(m.slot || "", m);
        }
        const rows = rowsForHabit(h, day, marks),
          index = rows.findIndex((r) => r.slot === slot),
          current = rows[index];
        if (
          current?.status === "Pending" &&
          !current.next &&
          v.status !== "Pending"
        )
          return reply(
            {
              error:
                "Record or skip the earlier check-in first. Refresh if you just logged it.",
            },
            409,
          );
        if (
          v.status === "Done" &&
          (!actualTime ||
            rows.some(
              (r, i) =>
                r.status === "Done" &&
                r.actualTime &&
                (i < index
                  ? r.actualTime > actualTime
                  : i > index && r.actualTime < actualTime),
            ))
        )
          return reply(
            { error: "Use a time in order with the other recorded check-ins." },
            400,
          );
      }
      data = {
        status: v.status,
        note: v.note,
        ...(typeof v.nextStep === "string" && v.nextStep.trim() ? { nextStep: v.nextStep.trim() } : {}),
        ...(validRating(v.rating) ? { rating: v.rating } : {}),
        slot,
        ...(actualTime ? { actualTime } : {}),
        ...(v.measurement ? { measurement: { value: v.measurement.value, unit: v.measurement.unit } } : {}),
        ...(v.status === "Done" && v.practise ? { practise: v.practise } : {}),
        ...(v.status === "Done" && v.sessions?.length ? { sessions: v.sessions.map((session: { kind: string; minutes: number; note?: string; at?: string }) => ({
          kind: session.kind, minutes: session.minutes,
          ...(session.note?.trim() ? { note: session.note.trim() } : {}),
          ...(session.at ? { at: session.at } : {}),
        })) } : {}),
      };
    } else if (e.kind === "goal-map") {
      data = parseGoalMapChange(e.payload);
      if (!data) return reply({ error: "Check your goal details." }, 400);
      day = today;
    } else if (e.kind === "health") {
      // Daily walking totals from Health Connect, for the last 400 days.
      data = validHealthDay(e.payload);
      if (e.habit !== HEALTH_STREAM || !data || day > today || day < moveDay(today, -400))
        return reply({ error: "Check the walking totals." }, 400);
    } else return reply({ error: "Unknown change." }, 400);
    ops.push({
      uid: e.uid,
      statement: env
        .DB!.prepare(
          `INSERT INTO habit_journal(owner,uid,habit,kind,day,payload,created)
          SELECT ?,?,?,?,?,?,? WHERE ? IS NULL OR ?=(
            SELECT seq FROM habit_journal WHERE owner=? AND habit=? AND kind='plan' AND day<=?
            ORDER BY seq DESC LIMIT 1
          ) ON CONFLICT(owner,uid) DO NOTHING`,
        )
        .bind(
          user,
          e.uid,
          e.habit,
          e.kind,
          day,
          JSON.stringify(data),
          new Date().toISOString(),
          taskPlanSeq,
          taskPlanSeq,
          user,
          e.habit,
          day,
        ),
    });
  }
  if (ops.length) {
    const results = await env.DB!.batch(ops.map(({ statement }) => statement));
    for (const [i, result] of results.entries()) {
      if (!result.meta.changes && !await env.DB!.prepare("SELECT 1 FROM habit_journal WHERE owner=? AND uid=?")
        .bind(user, ops[i].uid).first())
        return reply({ error: "This task has changed. Refresh the planner and try again." }, 409);
    }
  }
  return reply({ saved: true });
}
