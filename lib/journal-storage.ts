import type { Entry } from "./habits";
import { journalKey } from "./journal-key";

export type Change = {
  uid: string;
  habit: string;
  kind: Entry["kind"];
  day: string;
  payload: Entry["payload"];
  postponeTo?: string;
  /** Plan changes only: the day a change to a repeating habit starts, today or later. */
  applyFrom?: string;
};

export type PendingCheckIn = {
  change: Change;
  created: string;
  error?: string;
};

export type JournalSnapshot = {
  events: Entry[];
  pending: PendingCheckIn[];
};

const empty: JournalSnapshot = { events: [], pending: [] };
let opening: Promise<IDBDatabase> | undefined;

function database() {
  if (!opening) {
    opening = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("habit-grove-offline", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("journals");
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          opening = undefined;
        };
        resolve(db);
      };
      request.onerror = () => reject(request.error);
    }).catch((error) => {
      opening = undefined;
      throw error;
    });
  }
  return opening;
}

export async function journalSnapshot(
  update?: (current: JournalSnapshot) => JournalSnapshot,
  key?: string,
) {
  const db = await database();
  const owner = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(key ?? await journalKey()),
  );
  const id = Array.from(new Uint8Array(owner), n => n.toString(16).padStart(2, "0")).join("");
  return new Promise<JournalSnapshot>((resolve, reject) => {
    const tx = db.transaction("journals", update ? "readwrite" : "readonly");
    const store = tx.objectStore("journals");
    const request = store.get(id);
    let value: JournalSnapshot;
    request.onsuccess = () => {
      const current = request.result as JournalSnapshot | undefined;
      value = update ? update(current ?? empty) : current ?? empty;
      if (update) store.put(value, id);
    };
    tx.oncomplete = () => resolve(value);
    tx.onabort = tx.onerror = () => reject(tx.error ?? new Error("Could not access this device’s journal."));
  });
}

export function mergeJournal(snapshot: JournalSnapshot, incoming: Entry[]) {
  const events = new Map(snapshot.events.map((entry) => [entry.seq, entry]));
  for (const entry of incoming) events.set(entry.seq, entry);
  const stored = [...events.values()].sort((a, b) => a.seq - b.seq);
  const ids = new Set(stored.map((entry) => entry.uid));
  return { events: stored, pending: snapshot.pending.filter((item) => !ids.has(item.change.uid)) };
}

export function entriesWithPending(snapshot: JournalSnapshot) {
  const last = snapshot.events.at(-1)?.seq ?? 0;
  return [
    ...snapshot.events,
    ...snapshot.pending.filter((item) => !item.error).map(({ change, created }, index) => ({
      ...change,
      created,
      seq: last + index + 1,
    })),
  ];
}
