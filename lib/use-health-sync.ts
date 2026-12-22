"use client";
import { useCallback, useEffect, useRef } from "react";
import type { AndroidBridge } from "./android-bridge";
import { moveDay } from "./habits";
import { healthChanges, type HealthDay } from "./health-log";
import type { Change } from "./journal-storage";
import { useWalkingReport, type WalkingReport } from "@/components/walking-performance";

// Health Connect shares about 30 days without the older-history permission.
export const HEALTH_SYNC_DAYS = 30;

// Saves what the phone reads from Health Connect to the journal, whichever page
// is open: when the app opens, and each time the person returns to it. A missed
// day is picked up later, because every read covers the last 30 days.
export function useHealthSync({ android, saved, ready, today, save }: {
  /** Undefined when nothing tracks walking or steps. */
  android: AndroidBridge | undefined;
  saved: ReadonlyMap<string, HealthDay>;
  /** The journal has loaded and can take changes. */
  ready: boolean;
  today: string;
  save: (changes: Change[]) => Promise<boolean>;
}) {
  // Each day's totals are sent once per visit, so a change the server refuses
  // is not queued again on every render.
  const sent = useRef(new Set<string>());
  const saveReport = useCallback((report: WalkingReport | undefined) => {
    if (!ready || !report) return;
    const keyOf = (change: Change) => change.day + JSON.stringify(change.payload);
    const changes = healthChanges(report, saved, today).filter((change) => !sent.current.has(keyOf(change)));
    if (!changes.length) return;
    for (const change of changes) sent.current.add(keyOf(change));
    // If the journal was busy and did not take them, they are offered again.
    void save(changes).then((ok) => {
      if (!ok) for (const change of changes) sent.current.delete(keyOf(change));
    });
  }, [ready, saved, today, save]);
  const { report } = useWalkingReport(android, moveDay(today, 1 - HEALTH_SYNC_DAYS), today);
  useEffect(() => saveReport(report), [saveReport, report]);
  return saveReport;
}
