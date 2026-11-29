"use client";
import { useEffect, useState } from "react";

export type AndroidBridge = {
  request<T = void>(action: string, args?: Record<string, unknown>): Promise<T>;
};

export async function saveAndroidFile(
  android: AndroidBridge,
  file: Blob,
  name: string,
) {
  const base64 = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const data = String(reader.result).split(",", 2)[1];
      if (data !== undefined) resolve(data);
      else reject(new Error("Could not read the file."));
    };
    reader.onerror = () => reject(new Error("Could not read the file."));
    reader.onabort = () => reject(new Error("The file read was cancelled."));
    reader.readAsDataURL(file);
  });
  await android.request("saveFile", { base64, type: file.type, name });
}

export const androidReady = "habit-grove-android-ready";

declare global {
  interface Window {
    habitGroveAndroid?: AndroidBridge;
  }
}

export function useAndroidBridge() {
  const [bridge, setBridge] = useState<AndroidBridge>();
  useEffect(() => {
    const attach = () => setBridge(window.habitGroveAndroid);
    attach();
    window.addEventListener(androidReady, attach);
    return () => window.removeEventListener(androidReady, attach);
  }, []);
  return bridge;
}

export function useAndroidReminderSync(
  android: AndroidBridge | undefined,
  deadlines: number[] | null,
) {
  useEffect(() => {
    if (!android || !deadlines) return;
    android.request("syncReminders", { deadlines }).catch(() => {});
  }, [android, deadlines]);
}
