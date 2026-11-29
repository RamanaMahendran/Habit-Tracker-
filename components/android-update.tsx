"use client";
import { useState } from "react";
import { saveAndroidFile, type AndroidBridge } from "@/lib/android-bridge";

const installerUrl = "/android/habit-grove.apk";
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
  const filename = `habit-grove-${version}.apk`;

  async function download(android: AndroidBridge) {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(installerUrl, { cache: "no-store" });
      if (!response.ok) throw new Error("Could not download the Android update.");
      const bytes = await response.arrayBuffer();
      const header = new Uint8Array(bytes.slice(0, 4));
      if (header.join(",") !== "80,75,3,4")
        throw new Error("The Android installer could not be read.");
      const installer = new Blob([bytes], { type: installerType });
      await saveAndroidFile(android, installer, filename);
      setMessage(`After saving, open ${filename} and tap Update.`);
    } catch (error) {
      const detail = error instanceof Error
        ? error.message
        : "Could not save the Android update.";
      setMessage(detail + " Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="installinfo">
      {android ? (
        <>
          <button
            className="secondary"
            disabled={busy}
            onClick={() => void download(android)}
          >
            {busy
              ? "Preparing Android update…"
              : `Download Android update ${version}`}
          </button>
          <p role="status">
            {message || "Save the update to Downloads, then open it to install."}
          </p>
        </>
      ) : (
        <>
          <a href={installerUrl} download={filename}>
            Download Habit Grove {version} for Android 14+
          </a>
          <p>
            Open your existing journal with its recovery code to keep your habits.
          </p>
        </>
      )}
    </div>
  );
}
