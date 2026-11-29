"use client";
import { useState } from "react";
import { decryptBackup, encryptBackup, backupLimit } from "@/lib/journal-backup";
import { journalFetch, journalKey, storeJournalKey } from "@/lib/journal-key";
import { journalSnapshot, type JournalSnapshot } from "@/lib/journal-storage";
import { saveFile } from "@/lib/downloads";
import { indiaDay } from "@/lib/habits";
import { useAndroidBridge } from "@/lib/android-bridge";

export function JournalBackup({ snapshot }: { snapshot: JournalSnapshot }) {
  const android = useAndroidBridge();
  const [mode, setMode] = useState<"save" | "restore">("save");
  const [passphrase, setPassphrase] = useState("");
  const [file, setFile] = useState<File>();
  const [backupText, setBackupText] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [needsConfirmation, setNeedsConfirmation] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const hasData = snapshot.events.length > 0 || snapshot.pending.length > 0;

  async function save() {
    const key = await journalKey();
    const data = await journalSnapshot().catch(() => snapshot);
    const encrypted = await encryptBackup(data, key, passphrase);
    saveFile(encrypted, "text/plain", `habit-grove-${indiaDay()}.grove.txt`);
    setMessage("Store the encrypted backup and its passphrase separately.");
  }

  async function restore() {
    if ((!file && !backupText) || (file && file.size > backupLimit * 1.4))
      throw Error("Choose a valid Habit Grove backup file.");
    const backup = await decryptBackup(file ? await file.text() : backupText, passphrase);
    const current = await journalKey();
    if (current !== backup.key && !confirmed) {
      const response = await journalFetch("/api/journal?after=0", {}, current);
      if (!response.ok) throw Error("Could not check your current journal. Try again while online.");
      const data = await response.json() as { events: unknown[] };
      if (hasData || data.events.length > 0) {
        setNeedsConfirmation(true);
        throw Error("Save your current recovery code and tick the checkbox before restoring.");
      }
    }
    const response = await journalFetch("/api/journal", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "restore-backup", events: backup.events }),
    }, backup.key);
    if (!response.ok) {
      const failure = await response.json().catch(() => null) as { error?: string } | null;
      throw Error(failure?.error || "Could not restore the backup. Try again while online.");
    }
    const { restored } = await response.json() as { restored: boolean };
    // A populated cloud journal is authoritative. Only merge queued check-ins
    // and reload cloud events using their original server order.
    await journalSnapshot((stored) => {
      const pending = new Map(stored.pending.map((entry) => [entry.change.uid, entry]));
      for (const entry of backup.pending) {
        if (entry?.change?.kind === "status" && typeof entry.change.uid === "string" &&
            typeof entry.created === "string" && Number.isFinite(Date.parse(entry.created)) &&
            /^\d{4}-\d{2}-\d{2}$/.test(entry.change.day) &&
            entry.change.payload && typeof entry.change.payload === "object" &&
            "status" in entry.change.payload &&
            ["Done", "Skipped", "Pending"].includes(entry.change.payload.status) &&
            !pending.has(entry.change.uid)) {
          pending.set(entry.change.uid, entry);
        }
      }
      return { events: restored ? [] : stored.events, pending: [...pending.values()] };
    }, backup.key);
    storeJournalKey(backup.key);
    location.replace("/?view=habits");
  }

  return (
    <details className="journal-backup">
      <summary>Encrypted backup</summary>
      <div className="choices">
        <button type="button" aria-pressed={mode === "save"} disabled={busy} onClick={() => { setMode("save"); setMessage(""); }}>Create backup</button>
        <button type="button" aria-pressed={mode === "restore"} disabled={busy} onClick={() => { setMode("restore"); setMessage(""); }}>Restore backup</button>
      </div>
      <form className="fields" onSubmit={async (event) => {
        event.preventDefault();
        if (busy) return;
        setBusy(true);
        setMessage("");
        try {
          if (mode === "save") await save();
          else await restore();
        } catch (error) {
          setMessage(error instanceof Error ? error.message : "Backup operation failed.");
        } finally {
          setBusy(false);
        }
      }}>
        <label>
          Backup passphrase
          <input type="password" value={passphrase} autoComplete="off" minLength={mode === "save" ? 12 : undefined}
            maxLength={256} required onChange={(event) => setPassphrase(event.target.value)} />
        </label>
        {mode === "save" ? (
          <small>Use at least 12 characters. The file includes saved habits and queued check-ins.</small>
        ) : (
          <>
            {android ? (
              <label>Paste the contents of your backup file
                <textarea required value={backupText} rows={2}
                  onChange={(event) => setBackupText(event.target.value)} />
              </label>
            ) : (
              <label>Backup file
                <input type="file" accept=".txt,text/plain" required onChange={(event) => setFile(event.target.files?.[0])} />
              </label>
            )}
            {(hasData || needsConfirmation) && (
              <label className="confirmkey">
                <input type="checkbox" required checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
                I saved the recovery code for my current journal.
              </label>
            )}
            <small>Restoring requires internet.</small>
          </>
        )}
        <button className="secondary" disabled={busy || (mode === "save" ? !hasData : !file && !backupText.trim())}>
          {mode === "save" ? "Download encrypted backup" : "Unlock and restore"}
        </button>
      </form>
      {message && <p role="status">{message}</p>}
    </details>
  );
}
