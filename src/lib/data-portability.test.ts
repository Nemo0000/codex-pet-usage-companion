import { describe, expect, it } from "vitest";
import type { AppUpdateState, UsageHistoryPoint, UserSettings } from "../types";
import {
  createDiagnosticsReport,
  createSettingsBackup,
  createUsageHistoryCsv,
  createUsageHistoryJson,
  parseSettingsBackup,
} from "./data-portability";

const NOW = 2_000_000_000_000;

const settings: UserSettings = {
  language: "en",
  theme: "dark",
  metric: "remaining",
  compact: false,
  refreshIntervalMinutes: 5,
  lowUsageAlerts: true,
  usageHistoryEnabled: true,
  usageHistoryDays: 7,
  resetNotifications: true,
  automaticUpdateChecks: true,
  officialDesktopPath: "C:\\Users\\private-user\\AppData\\Local\\Programs\\ChatGPT\\ChatGPT.exe",
};

const history: UsageHistoryPoint[] = [{
  sampledAt: NOW - 60_000,
  limitId: "codex-primary-300",
  windowDurationMins: 300,
  remainingPercent: 72,
  resetsAt: Math.floor(NOW / 1_000) + 3_600,
}];

const updateState: AppUpdateState = {
  status: "up-to-date",
  currentVersion: "0.10.0",
  info: null,
  progress: null,
  error: null,
  lastCheckedAt: NOW - 30_000,
};

describe("data portability", () => {
  it("creates a versioned backup and previews a validated restore", () => {
    const backup = createSettingsBackup(settings, history, ["boba", "boba", "invalid slug"], NOW);
    expect(backup.schemaVersion).toBe(1);
    expect(backup.favoritePetSlugs).toEqual(["boba"]);

    const preview = parseSettingsBackup(JSON.stringify({ ...backup, ignored: "value" }), settings, NOW);
    expect(preview.usageSampleCount).toBe(1);
    expect(preview.favoriteCount).toBe(1);
    expect(preview.backup.settings.officialDesktopPath).toBe(settings.officialDesktopPath);
  });

  it("rejects malformed, unsupported, and incomplete backups before restore", () => {
    expect(() => parseSettingsBackup("not-json", settings, NOW)).toThrow("BACKUP_INVALID_JSON");
    expect(() => parseSettingsBackup(JSON.stringify({ format: "other", schemaVersion: 1 }), settings, NOW)).toThrow("BACKUP_UNSUPPORTED");
    expect(() => parseSettingsBackup(JSON.stringify({
      format: "codex-usage-companion.settings-backup",
      schemaVersion: 1,
      exportedAt: new Date(NOW).toISOString(),
      settings: null,
    }), settings, NOW)).toThrow("BACKUP_INVALID_DATA");
  });

  it("preserves the Japanese interface preference through a backup round trip", () => {
    const japaneseSettings = { ...settings, language: "ja" as const };
    const backup = createSettingsBackup(japaneseSettings, history, [], NOW);
    expect(parseSettingsBackup(JSON.stringify(backup), settings, NOW).backup.settings.language).toBe("ja");
  });

  it("exports bounded local trend data as CSV and JSON", () => {
    const csv = createUsageHistoryCsv(history, NOW);
    const json = createUsageHistoryJson(history, NOW);
    expect(csv).toContain("sampled_at,limit_id,window_duration_minutes,remaining_percent,resets_at");
    expect(csv).toContain("codex-primary-300");
    expect(JSON.parse(json)).toMatchObject({
      format: "codex-usage-companion.usage-history",
      schemaVersion: 1,
      records: history,
    });
  });

  it("keeps sensitive values and raw errors out of diagnostic reports", () => {
    const report = createDiagnosticsReport({
      appVersion: "0.10.0",
      generatedAt: NOW,
      runtime: "desktop",
      connectionStatus: "ready",
      lastErrorCode: "token value from upstream response",
      lastFetchedAt: NOW - 15_000,
      limitCount: 2,
      settings,
      history: [{ ...history[0], limitId: "private-limit-secret@example.com" }],
      favoritePetSlugs: ["private-favorite"],
      updateState,
    });
    expect(report).toContain('"lastErrorCode": "UNKNOWN"');
    expect(report).toContain('"usageHistorySamples": 1');
    expect(report).not.toContain("private-user");
    expect(report).not.toContain("secret@example.com");
    expect(report).not.toContain("private-favorite");
    expect(report).not.toContain("token value");
  });
});
