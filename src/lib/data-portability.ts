import type { AppUpdateState, UsageHistoryPoint, UserSettings } from "../types";
import { deserializeUsageHistory } from "./usage-history";

export const SETTINGS_BACKUP_FORMAT = "codex-usage-companion.settings-backup";
export const SETTINGS_BACKUP_SCHEMA_VERSION = 1;
export const FAVORITE_PETS_STORAGE_KEY = "codex-usage-companion.pet-favorites.v1";

export interface SettingsBackup {
  format: typeof SETTINGS_BACKUP_FORMAT;
  schemaVersion: typeof SETTINGS_BACKUP_SCHEMA_VERSION;
  exportedAt: string;
  settings: UserSettings;
  usageHistory: UsageHistoryPoint[];
  favoritePetSlugs: string[];
}

export interface SettingsBackupPreview {
  backup: SettingsBackup;
  usageSampleCount: number;
  favoriteCount: number;
}

export interface DiagnosticsInput {
  appVersion: string;
  generatedAt: number;
  runtime: "desktop" | "browser";
  connectionStatus: string;
  lastErrorCode: string | null;
  lastFetchedAt: number | null;
  limitCount: number;
  settings: UserSettings;
  history: UsageHistoryPoint[];
  favoritePetSlugs: string[];
  updateState: AppUpdateState;
}

type UnknownRecord = Record<string, unknown>;

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asIsoTimestamp(timestamp: number | null | undefined): string | null {
  if (!Number.isFinite(timestamp) || !timestamp || timestamp <= 0) return null;
  return new Date(timestamp).toISOString();
}

function sanitizeErrorCode(value: string | null): string | null {
  if (!value) return null;
  const normalized = value.trim().toUpperCase();
  return /^[A-Z0-9_]{1,80}$/.test(normalized) ? normalized : "UNKNOWN";
}

function normalizeString(value: unknown, fallback: string): string {
  if (typeof value !== "string") return fallback;
  return value.slice(0, 1_024);
}

export function normalizeUserSettings(value: unknown, defaults: UserSettings): UserSettings {
  const parsed = isRecord(value) ? value : {};
  return {
    language: parsed.language === "zh-CN" || parsed.language === "en" || parsed.language === "ja"
      ? parsed.language
      : defaults.language,
    theme: parsed.theme === "system" || parsed.theme === "light" || parsed.theme === "dark" ? parsed.theme : defaults.theme,
    metric: parsed.metric === "remaining" || parsed.metric === "used" ? parsed.metric : defaults.metric,
    compact: typeof parsed.compact === "boolean" ? parsed.compact : defaults.compact,
    refreshIntervalMinutes: parsed.refreshIntervalMinutes === 0 || parsed.refreshIntervalMinutes === 1 || parsed.refreshIntervalMinutes === 5 || parsed.refreshIntervalMinutes === 15
      ? parsed.refreshIntervalMinutes
      : defaults.refreshIntervalMinutes,
    lowUsageAlerts: typeof parsed.lowUsageAlerts === "boolean" ? parsed.lowUsageAlerts : defaults.lowUsageAlerts,
    usageHistoryEnabled: typeof parsed.usageHistoryEnabled === "boolean" ? parsed.usageHistoryEnabled : defaults.usageHistoryEnabled,
    usageHistoryDays: parsed.usageHistoryDays === 1 || parsed.usageHistoryDays === 7 ? parsed.usageHistoryDays : defaults.usageHistoryDays,
    resetNotifications: typeof parsed.resetNotifications === "boolean" ? parsed.resetNotifications : defaults.resetNotifications,
    automaticUpdateChecks: typeof parsed.automaticUpdateChecks === "boolean"
      ? parsed.automaticUpdateChecks
      : defaults.automaticUpdateChecks,
    officialDesktopPath: normalizeString(parsed.officialDesktopPath, defaults.officialDesktopPath),
  };
}

export function normalizeFavoritePetSlugs(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const unique = new Set<string>();
  for (const candidate of value) {
    if (typeof candidate !== "string" || !/^[A-Za-z0-9_-]{1,96}$/.test(candidate)) continue;
    unique.add(candidate);
    if (unique.size === 2_000) break;
  }
  return [...unique];
}

export function createSettingsBackup(
  settings: UserSettings,
  history: UsageHistoryPoint[],
  favoritePetSlugs: string[],
  now = Date.now(),
): SettingsBackup {
  return {
    format: SETTINGS_BACKUP_FORMAT,
    schemaVersion: SETTINGS_BACKUP_SCHEMA_VERSION,
    exportedAt: new Date(now).toISOString(),
    settings: normalizeUserSettings(settings, settings),
    usageHistory: deserializeUsageHistory(JSON.stringify(history), now),
    favoritePetSlugs: normalizeFavoritePetSlugs(favoritePetSlugs),
  };
}

export function parseSettingsBackup(
  raw: string,
  defaults: UserSettings,
  now = Date.now(),
): SettingsBackupPreview {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("BACKUP_INVALID_JSON::The selected backup is not valid JSON");
  }
  if (!isRecord(parsed) || parsed.format !== SETTINGS_BACKUP_FORMAT || parsed.schemaVersion !== SETTINGS_BACKUP_SCHEMA_VERSION) {
    throw new Error("BACKUP_UNSUPPORTED::The selected file is not a supported settings backup");
  }
  if (typeof parsed.exportedAt !== "string" || !Number.isFinite(Date.parse(parsed.exportedAt)) || !isRecord(parsed.settings)) {
    throw new Error("BACKUP_INVALID_DATA::The selected backup is missing required settings data");
  }
  const backup: SettingsBackup = {
    format: SETTINGS_BACKUP_FORMAT,
    schemaVersion: SETTINGS_BACKUP_SCHEMA_VERSION,
    exportedAt: new Date(parsed.exportedAt).toISOString(),
    settings: normalizeUserSettings(parsed.settings, defaults),
    usageHistory: deserializeUsageHistory(JSON.stringify(parsed.usageHistory ?? []), now),
    favoritePetSlugs: normalizeFavoritePetSlugs(parsed.favoritePetSlugs),
  };
  return {
    backup,
    usageSampleCount: backup.usageHistory.length,
    favoriteCount: backup.favoritePetSlugs.length,
  };
}

export function createUsageHistoryJson(history: UsageHistoryPoint[], now = Date.now()): string {
  return `${JSON.stringify({
    format: "codex-usage-companion.usage-history",
    schemaVersion: 1,
    exportedAt: new Date(now).toISOString(),
    records: deserializeUsageHistory(JSON.stringify(history), now),
  }, null, 2)}\n`;
}

function csvCell(value: string | number | null): string {
  const text = value === null ? "" : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function createUsageHistoryCsv(history: UsageHistoryPoint[], now = Date.now()): string {
  const rows = deserializeUsageHistory(JSON.stringify(history), now)
    .map((point) => [
      new Date(point.sampledAt).toISOString(),
      point.limitId,
      point.windowDurationMins,
      point.remainingPercent,
      point.resetsAt ? new Date(point.resetsAt * 1_000).toISOString() : null,
    ].map(csvCell).join(","));
  return ["sampled_at,limit_id,window_duration_minutes,remaining_percent,resets_at", ...rows].join("\r\n").concat("\r\n");
}

export function createDiagnosticsReport(input: DiagnosticsInput): string {
  const report = {
    format: "codex-usage-companion.diagnostics",
    schemaVersion: 1,
    generatedAt: new Date(input.generatedAt).toISOString(),
    application: {
      version: /^[0-9A-Za-z.+_-]{1,64}$/.test(input.appVersion) ? input.appVersion : "unknown",
      runtime: input.runtime,
      interfaceLanguage: input.settings.language,
    },
    connection: {
      status: /^[a-z-]{1,32}$/.test(input.connectionStatus) ? input.connectionStatus : "unknown",
      lastErrorCode: sanitizeErrorCode(input.lastErrorCode),
      lastFetchedAt: asIsoTimestamp(input.lastFetchedAt),
      visibleLimitCount: Math.max(0, Math.min(100, Math.floor(input.limitCount))),
    },
    localData: {
      usageHistoryEnabled: input.settings.usageHistoryEnabled,
      usageHistoryRetentionDays: 7,
      usageHistorySamples: deserializeUsageHistory(JSON.stringify(input.history), input.generatedAt).length,
      favoritePetCount: normalizeFavoritePetSlugs(input.favoritePetSlugs).length,
    },
    updater: {
      automaticChecksEnabled: input.settings.automaticUpdateChecks,
      status: input.updateState.status,
      currentVersion: input.updateState.currentVersion,
      availableVersion: input.updateState.info?.version ?? null,
      lastCheckedAt: asIsoTimestamp(input.updateState.lastCheckedAt),
    },
    excludedForPrivacy: [
      "account identity and email",
      "access tokens, cookies, and raw App Server responses",
      "raw error messages",
      "full local file paths and pet metadata",
      "usage-history records and favorite pet names",
    ],
  };
  return `${JSON.stringify(report, null, 2)}\n`;
}
