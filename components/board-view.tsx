"use client";

import { useState } from "react";
import { displayDay, displayTime, reminderDay, type Row } from "@/lib/habits";

export type BoardColumn = "todo" | "doing" | "done";
const columns: { key: BoardColumn; title: string }[] = [
  { key: "todo", title: "To do" },
  { key: "doing", title: "Doing" },
  { key: "done", title: "Done" },
];

// To do, Doing and Done for your dated tasks. Drag a card across, or use the buttons on it.
export function BoardView({
  cards,
  today,
  busy,
  onMove,
  onOpen,
}: {
  cards: Record<BoardColumn, Row[]>;
  today: string;
  busy: boolean;
  onMove: (row: Row, to: BoardColumn) => void;
  onOpen: (row: Row) => void;
}) {
  const [over, setOver] = useState<BoardColumn | null>(null);
  const [dragId, setDragId] = useState("");
  const find = (id: string) => Object.values(cards).flat().find((row) => row.id + "|" + row.day === id);
  return (
    <div className="board" role="group" aria-label="Task board">
      {columns.map(({ key, title }, index) => (
        <section
          key={key}
          className="board-col"
          data-col={key}
          data-over={over === key || undefined}
          aria-label={title}
          onDragOver={(event) => { event.preventDefault(); setOver(key); }}
          onDragLeave={() => setOver((current) => (current === key ? null : current))}
          onDrop={(event) => {
            event.preventDefault();
            setOver(null);
            const row = find(event.dataTransfer.getData("text/plain") || dragId);
            setDragId("");
            if (row) onMove(row, key);
          }}
        >
          <h3>{title} <span>{cards[key].length}</span></h3>
          {cards[key].length === 0 && <p className="board-empty">{key === "done" ? "Nothing finished yet" : "Nothing here"}</p>}
          {cards[key].map((row) => {
            const id = row.id + "|" + row.day;
            const late = key !== "done" && reminderDay(row) < today;
            return (
              <div
                key={id}
                className="board-card"
                data-category={row.category}
                data-late={late || undefined}
                draggable={!busy}
                onDragStart={(event) => { event.dataTransfer.setData("text/plain", id); setDragId(id); }}
                onDragEnd={() => { setDragId(""); setOver(null); }}
              >
                <button type="button" className="board-title" onClick={() => onOpen(row)}>{row.title}</button>
                <small>
                  {displayDay(reminderDay(row), { weekday: "short", day: "numeric", month: "short" })}
                  {row.time && " · " + displayTime(row.time)}
                  {late && " · Overdue"}
                </small>
                <span className="board-tag">{row.category}</span>
                <div className="board-moves">
                  {index > 0 && (
                    <button type="button" className="secondary" disabled={busy} onClick={() => onMove(row, columns[index - 1].key)}>
                      ← {columns[index - 1].title}
                    </button>
                  )}
                  {index < columns.length - 1 && (
                    <button type="button" className="secondary" disabled={busy} onClick={() => onMove(row, columns[index + 1].key)}>
                      {columns[index + 1].title} →
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </section>
      ))}
    </div>
  );
}
