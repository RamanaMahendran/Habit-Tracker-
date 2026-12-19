"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { journalFetch } from "./journal-key";
import {
  entriesWithPending,
  journalSnapshot,
  mergeJournal,
  type Change,
  type JournalSnapshot,
} from "./journal-storage";
import type { Entry } from "./habits";

async function postChanges(events: Change[]) {
  return journalFetch("/api/journal", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ events }),
  });
}

async function errorText(response: Response) {
  const body = await response.json().catch(() => null) as { error?: string } | null;
  return body?.error || "Could not save your changes.";
}

export function useJournal() {
  const [snapshot, setSnapshot] = useState<JournalSnapshot>({ events: [], pending: [] });
  const [error, setError] = useState("");
  const [state, setState] = useState("Connecting");
  const [busy, setBusy] = useState(false);
  const [legacyAvailable, setLegacyAvailable] = useState(false);
  const activeSync = useRef<Promise<void> | null>(null);
  const saving = useRef(false);
  const memory = useRef(snapshot);
  const update = useCallback((data: JournalSnapshot) => {
    memory.current = data;
    setSnapshot(data);
  }, []);

  const refresh = useCallback(() => {
    if (activeSync.current) return activeSync.current;
    const run = async () => {
      try {
        const cached = await journalSnapshot((current) =>
          current.pending.length ? mergeJournal(current, []) : current,
        ).catch(() => memory.current);
        update(cached);
        const pulled: Entry[] = [];
        let after = cached.events.at(-1)?.seq ?? 0;
        let more = true;
        // Posts use the same UID on every retry. The GET below acknowledges the
        // server event before the local copy is removed.
        for (const item of cached.pending) {
          if (item.error) continue;
          const response = await postChanges([item.change]);
          if (response.ok) continue;
          if (response.status === 400 || response.status === 409) {
            const detail = await errorText(response);
            update(await journalSnapshot((current) => ({
              ...current,
              pending: current.pending.map((entry) =>
                entry.change.uid === item.change.uid ? { ...entry, error: detail } : entry),
            })));
            continue;
          }
          throw Error("Waiting to sync changes.");
        }
        while (more) {
          const response = await journalFetch("/api/journal?after=" + after);
          if (!response.ok) throw Error("The cloud journal is unavailable.");
          const page = await response.json() as {
            events: Entry[];
            more: boolean;
            legacyAvailable: boolean;
          };
          if (!after) setLegacyAvailable(page.legacyAvailable);
          pulled.push(...page.events);
          after = page.events.at(-1)?.seq ?? after;
          more = page.more;
        }
        update(pulled.length
          ? await journalSnapshot((current) => mergeJournal(current, pulled))
              .catch(() => mergeJournal(memory.current, pulled))
          : await journalSnapshot().catch(() => memory.current));
        setState("Cloud synced");
        setError("");
      } catch {
        setState("Offline · saved on this device");
        if (!memory.current.events.length) setError("Connect to the internet to load this journal.");
      }
    };
    const locked = async () => {
      if (navigator.locks)
        await navigator.locks.request("habit-grove-journal-sync", run);
      else await run();
    };
    const done = locked().finally(() => { activeSync.current = null; });
    activeSync.current = done;
    return done;
  }, [update]);

  useEffect(() => {
    const sync = () => { void refresh(); };
    sync();
    const timer = setInterval(sync, 20_000);
    const events = ["focus", "online", "habit-grove-android-resumed"];
    for (const event of events) window.addEventListener(event, sync);
    return () => {
      clearInterval(timer);
      for (const event of events) window.removeEventListener(event, sync);
    };
  }, [refresh]);

  async function save(changes: Change[]) {
    if (saving.current) return false;
    saving.current = true;
    setBusy(true);
    try {
      // Check-ins and walking totals are queued on the device and sent in the background.
      if (changes.every((entry) => entry.kind === "status" || entry.kind === "health")) {
        try {
          const created = new Date().toISOString();
          update(await journalSnapshot((current) => ({
            ...current,
            pending: [...current.pending, ...changes.map((change) => ({ change, created }))],
          })));
          setError("");
          const previous = activeSync.current;
          void (previous ? previous.then(() => refresh()) : refresh());
          return true;
        } catch {
          // Browsers can disable storage. Preserve online check-ins in that case.
        }
      }
      const response = await postChanges(changes);
      if (!response.ok) throw Error(await errorText(response));
      if (activeSync.current) await activeSync.current;
      await refresh();
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save your changes.");
      return false;
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  async function importPrevious() {
    const response = await journalFetch("/api/journal", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "import-previous" }),
    });
    if (!response.ok) throw Error("Open the previous journal with its original account.");
    if (activeSync.current) await activeSync.current;
    await refresh();
    setLegacyAvailable(false);
  }

  async function resolvePending(uid: string, retry: boolean) {
    try {
      update(await journalSnapshot((current) => ({
        ...current,
        pending: current.pending.flatMap((entry) => {
          if (entry.change.uid !== uid) return [entry];
          return retry ? [{ ...entry, error: undefined }] : [];
        }),
      })));
      if (retry) {
        if (activeSync.current) await activeSync.current;
        await refresh();
      }
    } catch {
      setError("Could not update this pending check-in.");
    }
  }

  const events = useMemo(() => entriesWithPending(snapshot), [snapshot]);
  return { events, snapshot, refresh, save, error, state, busy, legacyAvailable, importPrevious, resolvePending };
}
