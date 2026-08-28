import {
  isPermissionGranted,
  requestPermission,
  sendNotification,
} from "@tauri-apps/plugin-notification";
import { isTauriRuntime } from "./platform";
import type { Language } from "../types";
import { translate } from "../i18n";

async function sendSafeNotification(title: string, body: string): Promise<boolean> {
  if (!isTauriRuntime()) return false;

  try {
    let granted = await isPermissionGranted();
    if (!granted) granted = (await requestPermission()) === "granted";
    if (!granted) return false;

    await sendNotification({ title, body });
    return true;
  } catch {
    // Notifications are best-effort; they must never interrupt usage refreshes.
    return false;
  }
}

export async function sendLowUsageNotification(
  language: Language,
  label: string,
  remainingPercent: number,
): Promise<boolean> {
  return sendSafeNotification(
    translate(language, "lowUsageNotificationTitle"),
    translate(language, "lowUsageNotificationBody", {
      label,
      percent: remainingPercent,
    }),
  );
}

export async function sendUsageResetNotification(
  language: Language,
  label: string,
  remainingPercent: number,
): Promise<boolean> {
  return sendSafeNotification(
    translate(language, "resetNotificationTitle"),
    translate(language, "resetNotificationBody", {
      label,
      percent: remainingPercent,
    }),
  );
}

export async function sendUpdateAvailableNotification(
  language: Language,
  version: string,
): Promise<boolean> {
  return sendSafeNotification(
    translate(language, "updateNotificationTitle"),
    translate(language, "updateNotificationBody", { version }),
  );
}
