import { blank, dateObj, moveDay, planNoteLimit } from "./habits";
import { messageTime } from "./interval";

const weekdays = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const dateSuffix = new RegExp(
  "(?:^|[\\s,])(?:(?:on|by)\\s+)?(today|tomorrow|\\d{4}-\\d{2}-\\d{2}|(?:next\\s+)?(?:" +
  weekdays.join("|") + "))$",
  "i",
);
const timeSuffix = /(?:^|[\s,])(?:(at|by)\s+)?(\d{1,2}(?::\d{2})?\s*[ap]\.?m\.?|\d{1,2}:\d{2})$/i;

function scheduledDate(value: string, today: string) {
  const date = value.toLowerCase();
  if (date === "today") return today;
  if (date === "tomorrow") return moveDay(today, 1);
  if (/^\d/.test(date)) {
    const parsed = dateObj(date);
    return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date ? date : "";
  }
  const weekday = weekdays.indexOf(date.replace(/^next\s+/, ""));
  const offset = (weekday - dateObj(today).getUTCDay() + 7) % 7;
  return moveDay(today, offset || (date.startsWith("next") ? 7 : 0));
}

export function quickAddTask(input: string, today: string) {
  const noteStart = /(?:^|[\s,;])note\s*:\s*/i.exec(input);
  const text = (noteStart ? input.slice(0, noteStart.index) : input).trim().replace(/[,.;!?]+$/, "");
  const note = noteStart ? input.slice(noteStart.index + noteStart[0].length).trim() : "";
  const clock = timeSuffix.exec(text);
  const beforeClock = clock ? text.slice(0, clock.index).trimEnd() : text;
  const date = dateSuffix.exec(beforeClock);
  const hasTime = Boolean(clock && (clock[1] || date));
  const time = hasTime ? messageTime(clock![2]) : "";
  const start = date ? scheduledDate(date[1], today) : hasTime ? today : "";
  const title = (date ? beforeClock.slice(0, date.index) : hasTime ? beforeClock : text)
    .replace(/[\s,;]+$/, "");
  if (!title) return { error: "Enter a task name before its date or time." } as const;
  if (title.length > 160) return { error: "Use 160 characters or fewer for the task name." } as const;
  if (note.length > planNoteLimit) return { error: "Use 1,000 characters or fewer for the note." } as const;
  if (date && !start) return { error: "Enter a valid date in YYYY-MM-DD format." } as const;
  if (hasTime && !time) return { error: "Enter a valid time, for example 6 PM or 18:00." } as const;
  return { task: { ...blank(start), title, time, repeat: "Once", planNote: note || undefined } } as const;
}
