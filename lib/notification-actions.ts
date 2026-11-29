import { journalFetch } from "./journal-key";

export const notificationActionsPreference = "grove.push-actions";

export async function syncNotificationActions(
  registration: ServiceWorkerRegistration,
  enabled: boolean,
) {
  const worker = registration.active;
  if (!worker) throw Error("The notification service is still starting.");
  if (!enabled) {
    worker.postMessage({ action: "notification-access", token: null });
    return;
  }
  const subscription = await registration.pushManager.getSubscription();
  if (!subscription) throw Error("Enable phone notifications first.");
  const response = await journalFetch("/api/reminders/check-in", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "register", endpoint: subscription.endpoint }),
  });
  if (!response.ok) {
    worker.postMessage({ action: "notification-access", token: null });
    throw Error("Could not enable notification actions. Try again.");
  }
  const { token } = await response.json() as { token: string };
  worker.postMessage({ action: "notification-access", token });
}
