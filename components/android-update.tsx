"use client";
import { useEffect, useState } from "react";
import { saveAndroidFile, type AndroidBridge } from "@/lib/android-bridge";

const installerUrl = "/android/habit-grove-health.apk";
const installerType = "application/vnd.android.package-archive";

export function AndroidUpdate({
  android,
  version,
}: {
  android?: AndroidBridge;
  version: string;
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [installed, setInstalled] = useState<string | null>();
  const filename = `habit-grove-health-${version}.apk`;

  useEffect(() => {
    if (!android) return;
    let active = true;
    android.request<{ version: string }>("appInfo").then(
      (info) => { if (active) setInstalled(info.version); },
      () => { if (active) setInstalled(null); },
    );
    return () => { active = false; };
  }, [android]);

  async function download(android: AndroidBridge) {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(installerUrl, { cache: "no-store" });
      if (!response.ok) throw new Error("Could not download the Android installer.");
      const bytes = await response.arrayBuffer();
      const header = new Uint8Array(bytes.slice(0, 4));
      if (header.join(",") !== "80,75,3,4")
        throw new Error("The Android installer could not be read.");
      const installer = new Blob([bytes], { type: installerType });
      await saveAndroidFile(android, installer, filename);
      setMessage(`Saved ${filename}. Open it in Files to install Habit Grove Health.`);
    } catch (error) {
      const detail = error instanceof Error
        ? error.message
        : "Could not save the Android installer.";
      setMessage(detail + " Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="installinfo">
      {android && installed === undefined ? (
        <p role="status">Checking Android version…</p>
      ) : android && installed === version ? (
        <p className="update-info">Habit Grove Health {installed} is installed.</p>
      ) : android ? (
        <>
          <p className="update-info">Habit Grove Health {version}</p>
          <button
            className="secondary"
            disabled={busy}
            onClick={() => void download(android)}
          >
            {busy
              ? "Preparing installer…"
              : "Download Habit Grove Health"}
          </button>
          <p role="status">
            {message || (installed
              ? "Open the saved installer to update Habit Grove Health."
              : "If an older Habit Grove Health won't update, uninstall it first. Copy your recovery code from Journal to open the same journal in the new app.")}
          </p>
        </>
      ) : (
        <>
          <a href={installerUrl} download={filename}>
            Download Habit Grove Health {version} for Android 14+
          </a>
          <p>
            Open your existing journal with its recovery code to keep your habits.
          </p>
        </>
      )}
    </div>
  );
}
