"use client";
import { useEffect, useRef } from "react";

// Makes the phone's Back button close what is open, instead of leaving the app.
// `layers` holds a close function for each open dialog or page, topmost first.
// Each one gets its own history entry, so Back takes them off one at a time.
export function useBackLayers(layers: (() => void)[]) {
  const depth = layers.length;
  const latest = useRef(layers);
  // Entries we have added, and whether a step back we asked for is still running.
  const added = useRef(0), stepping = useRef(false);
  const settle = useRef(() => {});

  useEffect(() => {
    latest.current = layers;
  });

  useEffect(() => {
    // After a reload the entries are still there but the dialogs are not.
    added.current = Number(window.history.state?.groveDepth) || 0;
    settle.current = () => {
      if (stepping.current) return;
      const open = latest.current.length;
      while (added.current < open) {
        added.current++;
        window.history.pushState({ ...window.history.state, groveDepth: added.current }, "");
      }
      if (added.current > open) {
        // Closed with its own button: drop the entry, so Back isn't a dead press later.
        stepping.current = true;
        window.history.go(open - added.current);
      }
    };
    const onPop = (event: PopStateEvent) => {
      const wasOurs = stepping.current;
      stepping.current = false;
      added.current = Number(event.state?.groveDepth) || 0;
      const extra = latest.current.length - added.current;
      if (!wasOurs && extra > 0) for (const close of latest.current.slice(0, extra)) close();
      else settle.current();
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => settle.current(), [depth]);
}
