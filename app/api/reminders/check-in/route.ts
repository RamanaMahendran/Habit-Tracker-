import { env } from "cloudflare:workers";
import { jwtVerify, SignJWT } from "jose";
import { owner } from "@/lib/journal-owner";
import { indiaTime, isTask, type Row } from "@/lib/habits";
import { digest, dueRows, reminderReceipt, supportedEndpoint } from "@/lib/reminder-push";

export const dynamic = "force-dynamic";
const reply = (status: number, body?: unknown) => body === undefined
  ? new Response(null, { status, headers: { "Cache-Control": "private, no-store" } })
  : Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
const actionable = (row: Row) => !row.goal && !row.rolling && !row.reviewPreviousDay && !row.checkInStyle;
const audience = "habit-grove-check-in";

async function actionKey() {
  const privateKey = JSON.parse(env.REMINDER_VAPID_JWK ?? "{}").d;
  if (typeof privateKey !== "string") throw Error("Notification actions are unavailable.");
  return new Uint8Array(await crypto.subtle.digest(
    "SHA-256", new TextEncoder().encode(audience + "|" + privateKey),
  ));
}

export async function POST(req: Request) {
  if (req.headers.get("origin") !== new URL(req.url).origin) return reply(403);
  const body = await req.json().catch(() => null) as {
    action?: string;
    endpoint?: unknown;
    receipt?: string;
    stamp?: number;
  } | null;
  if (!body || !supportedEndpoint(body.endpoint) || !["register", "target", "done", "snooze"].includes(body.action ?? ""))
    return reply(400);
  const device = await digest(body.endpoint);
  const db = env.DB!;
  let user: string | null = null;
  if (body.action === "register") {
    user = await owner(req);
  } else {
    const token = req.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
    if (!token) return reply(403);
    try {
      const { payload } = await jwtVerify(token, await actionKey(), {
        audience, algorithms: ["HS256"],
      });
      if (payload.device === device && typeof payload.sub === "string") user = payload.sub;
    } catch {
      return reply(403);
    }
  }
  if (!user) return reply(403);
  if (!await db.prepare("SELECT 1 FROM reminder_devices WHERE owner=? AND id=?")
    .bind(user, device).first()) return reply(404);
  if (body.action === "register") {
    const token = await new SignJWT({ device })
      .setProtectedHeader({ alg: "HS256" }).setAudience(audience).setSubject(user)
      .setIssuedAt().setExpirationTime("30d").sign(await actionKey());
    return reply(200, { token });
  }
  const now = new Date();
  const due = await dueRows(user, now);
  const receipts = await Promise.all(due.map((row) => reminderReceipt(device, row)));
  if (body.action === "target") {
    const testKey = "test:" + await digest(user + "|" + device);
    const test = await db.prepare("SELECT 1 FROM reminder_receipts WHERE id=? AND created>?")
      .bind(testKey, now.getTime() - 25_000).first();
    if (test || due.length !== 1 || !actionable(due[0])) return reply(204);
    const latest = await db.prepare("SELECT created FROM reminder_receipts WHERE id=? AND created>?")
      .bind(receipts[0], now.getTime() - 5 * 60_000).first<{ created: number }>();
    if (!latest) return reply(204);
    return reply(200, { receipt: receipts[0], stamp: latest.created, title: due[0].title });
  }
  if (typeof body.receipt !== "string" || typeof body.stamp !== "number")
    return reply(400);
  const row = due[receipts.indexOf(body.receipt)];
  if (!row || !actionable(row) || !Number.isSafeInteger(body.stamp) ||
      body.stamp < now.getTime() - 24 * 60 * 60_000) return reply(409);
  if (body.action === "snooze") {
    const changed = await db.prepare("UPDATE reminder_receipts SET created=? WHERE id=? AND created=?")
      .bind(-(now.getTime() + 15 * 60_000), body.receipt, body.stamp).run();
    return changed.meta.changes ? reply(204) : reply(409);
  }
  const payload = JSON.stringify({
    status: "Done",
    note: "",
    slot: row.slot,
    actualTime: indiaTime(now),
  });
  const result = await db.prepare(`INSERT INTO habit_journal(owner,uid,habit,kind,day,payload,created)
    SELECT ?,?,?,'status',?,?,? WHERE EXISTS (
      SELECT 1 FROM reminder_receipts WHERE id=? AND created=?
    ) AND COALESCE((
      SELECT json_extract(payload,'$.status') FROM habit_journal
      WHERE owner=? AND habit=? AND day=? AND kind='status'
        AND COALESCE(json_extract(payload,'$.slot'),'')=?
      ORDER BY seq DESC LIMIT 1
    ),'Pending')='Pending' AND (?=0 OR ?=(
      SELECT json_extract(payload,'$.start') FROM habit_journal
      WHERE owner=? AND habit=? AND kind='plan' AND COALESCE(json_extract(payload,'$.archived'),0)=0
        AND seq=(SELECT MAX(seq) FROM habit_journal WHERE owner=? AND habit=? AND kind='plan')
    ))`)
    .bind(user, crypto.randomUUID(), row.id, row.day, payload, now.toISOString(),
      body.receipt, body.stamp, user, row.id, row.day, row.slot,
      isTask(row) ? 1 : 0, row.day, user, row.id, user, row.id).run();
  return result.meta.changes ? reply(204) : reply(409);
}
