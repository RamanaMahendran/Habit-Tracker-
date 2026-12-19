"use client";

import { useEffect, useRef, useState } from "react";
import { Play, Pause, Timer } from "lucide-react";

const modes = [
  { label: "Focus", minutes: 25 },
  { label: "Short break", minutes: 5 },
  { label: "Long break", minutes: 15 },
] as const;
const storeKey = "habit-grove.focus.v1";
type Saved = { label: string; mode: number; endAt: number } | { label: string; mode: number; left: number };

const read = (): Saved | null => {
  try {
    return JSON.parse(localStorage.getItem(storeKey) || "null");
  } catch {
    return null;
  }
};
const write = (value: Saved | null) => {
  try {
    if (value) localStorage.setItem(storeKey, JSON.stringify(value));
    else localStorage.removeItem(storeKey);
  } catch {
    // Storage can be off. The timer still works until the page closes.
  }
};
const clock = (seconds: number) =>
  String(Math.floor(seconds / 60)).padStart(2, "0") + ":" + String(seconds % 60).padStart(2, "0");

// A countdown you can start for any task. Focus time done today is kept on this device.
export function FocusTimer({
  request,
  onFinish,
}: {
  request: { label: string; nonce: number } | null;
  onFinish: (label: string, minutes: number) => void;
}) {
  const [mode, setMode] = useState(0);
  const [label, setLabel] = useState("");
  const [endAt, setEndAt] = useState(0);
  const [left, setLeft] = useState(modes[0].minutes * 60);
  const [clockNow, setClockNow] = useState(0);
  const handled = useRef(0);
  const finished = useRef(false);

  useEffect(() => {
    const saved = read();
    if (!saved) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLabel(saved.label);
    setMode(saved.mode >= 0 && saved.mode < modes.length ? saved.mode : 0);
    if ("endAt" in saved) {
      setClockNow(Date.now());
      setEndAt(saved.endAt);
    }
    else setLeft(saved.left);
  }, []);

  const start = (minutes: number, name: string, which = mode) => {
    finished.current = false;
    setLabel(name);
    const end = Date.now() + minutes * 60_000;
    setClockNow(Date.now());
    setEndAt(end);
    write({ label: name, mode: which, endAt: end });
  };

  useEffect(() => {
    if (!request || handled.current === request.nonce) return;
    handled.current = request.nonce;
    setMode(0);
    start(modes[0].minutes, request.label, 0);
  }, [request]);

  useEffect(() => {
    if (!endAt) return;
    const id = window.setInterval(() => setClockNow(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [endAt]);

  const seconds = endAt ? Math.max(0, Math.ceil((endAt - clockNow) / 1000)) : left;
  useEffect(() => {
    if (!endAt || seconds > 0 || finished.current) return;
    finished.current = true;
    const minutes = modes[mode].minutes;
    setEndAt(0);
    setLeft(minutes * 60);
    write(null);
    if (mode === 0) onFinish(label, minutes);
    else onFinish("", 0);
    try {
      navigator.vibrate?.([200, 100, 200]);
    } catch {
      // Not every device can vibrate.
    }
  }, [seconds, endAt, mode, label, onFinish]);

  const running = endAt > 0;
  const pick = (index: number) => {
    setMode(index);
    setEndAt(0);
    setLeft(modes[index].minutes * 60);
    write(null);
  };
  const pause = () => {
    setLeft(seconds);
    setEndAt(0);
    write({ label, mode, left: seconds });
  };
  return (
    <section className="focus-timer" aria-label="Focus timer">
      <Timer size={18} aria-hidden="true" />
      <div className="focus-readout" role="timer">
        <strong>{clock(seconds)}</strong>
        <small>{label ? modes[mode].label + " · " + label : modes[mode].label}</small>
      </div>
      <button
        type="button"
        className="primary"
        onClick={() => (running ? pause() : start(seconds / 60, label))}
        aria-label={running ? "Pause timer" : "Start timer"}
      >
        {running ? <Pause size={15} aria-hidden="true" /> : <Play size={15} aria-hidden="true" />} {running ? "Pause" : "Start"}
      </button>
      <div className="focus-modes" role="group" aria-label="Timer length">
        {modes.map((item, index) => (
          <button key={item.label} type="button" aria-pressed={mode === index} onClick={() => pick(index)}>
            {item.minutes} min
          </button>
        ))}
      </div>
    </section>
  );
}
