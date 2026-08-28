import { getVersion } from "@tauri-apps/api/app";
import { check, type DownloadEvent, type Update } from "@tauri-apps/plugin-updater";
import packageInfo from "../../package.json";
import { isTauriRuntime } from "./platform";
import type { AppUpdateInfo, AppUpdateProgress } from "../types";

export const UPDATE_CHECK_INTERVAL_MS = 6 * 60 * 60 * 1_000;
export const UPDATE_CHECK_TIMEOUT_MS = 30_000;
export const UPDATE_DOWNLOAD_TIMEOUT_MS = 10 * 60 * 1_000;

let pendingUpdate: Update | null = null;

export function calculateUpdateProgress(
  downloadedBytes: number,
  totalBytes: number | null,
): AppUpdateProgress {
  const safeDownloaded = Math.max(0, Math.round(downloadedBytes));
  const safeTotal = totalBytes && totalBytes > 0 ? Math.round(totalBytes) : null;
  return {
    downloadedBytes: safeDownloaded,
    totalBytes: safeTotal,
    percent: safeTotal === null
      ? null
      : Math.min(100, Math.max(0, Math.round((safeDownloaded / safeTotal) * 100))),
  };
}

export async function getCurrentAppVersion(): Promise<string> {
  if (!isTauriRuntime()) return packageInfo.version;
  return getVersion();
}

async function replacePendingUpdate(nextUpdate: Update | null): Promise<void> {
  const previous = pendingUpdate;
  pendingUpdate = nextUpdate;
  if (previous && previous !== nextUpdate) {
    await previous.close().catch(() => undefined);
  }
}

export async function checkForAppUpdate(): Promise<AppUpdateInfo | null> {
  if (!isTauriRuntime()) {
    if (import.meta.env.DEV && new URLSearchParams(window.location.search).has("mockUpdate")) {
      return {
        currentVersion: packageInfo.version,
        version: "0.9.0",
        date: new Date().toISOString(),
        body: "Preview the signed updater experience before publishing a release.",
      };
    }
    return null;
  }

  const update = await check({ timeout: UPDATE_CHECK_TIMEOUT_MS });
  await replacePendingUpdate(update);
  if (!update) return null;
  return {
    currentVersion: update.currentVersion,
    version: update.version,
    date: update.date ?? null,
    body: update.body?.trim() ?? "",
  };
}

export async function installPendingAppUpdate(
  onProgress: (progress: AppUpdateProgress, phase: "downloading" | "installing") => void,
): Promise<void> {
  const update = pendingUpdate;
  if (!update) throw new Error("UPDATE_NOT_FOUND::Check for updates again before installing");

  let downloadedBytes = 0;
  let totalBytes: number | null = null;
  const onEvent = (event: DownloadEvent) => {
    if (event.event === "Started") {
      downloadedBytes = 0;
      totalBytes = event.data.contentLength ?? null;
      onProgress(calculateUpdateProgress(downloadedBytes, totalBytes), "downloading");
      return;
    }
    if (event.event === "Progress") {
      downloadedBytes += event.data.chunkLength;
      onProgress(calculateUpdateProgress(downloadedBytes, totalBytes), "downloading");
      return;
    }
    onProgress(calculateUpdateProgress(totalBytes ?? downloadedBytes, totalBytes), "installing");
  };

  await update.downloadAndInstall(onEvent, { timeout: UPDATE_DOWNLOAD_TIMEOUT_MS });
  pendingUpdate = null;
}
