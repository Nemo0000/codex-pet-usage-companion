import { describe, expect, it } from "vitest";
import type { DisplayLimit, UsageHistoryPoint } from "../types";
import {
  appendUsageSample,
  countUsageSamples,
  deserializeUsageHistory,
  detectUsageReset,
  filterUsageHistory,
  pruneUsageHistory,
  USAGE_HISTORY_MAX_POINTS,
  USAGE_HISTORY_RETENTION_MS,
  USAGE_HISTORY_SAMPLE_INTERVAL_MS,
} from "./usage-history";

const NOW = 2_000_000_000_000;

function limit(overrides: Partial<DisplayLimit> = {}): DisplayLimit {
  return {
    id: "codex-primary-300",
    label: "5-hour limit",
    usedPercent: 40,
    remainingPercent: 60,
    resetsAt: 2_000_000_000,
    windowDurationMins: 300,
    reached: false,
    ...overrides,
  };
}

describe("usage history", () => {
  it("rejects malformed or sensitive-looking persisted data", () => {
    expect(deserializeUsageHistory("not-json", NOW)).toEqual([]);
    expect(deserializeUsageHistory(JSON.stringify([{ email: "demo@example.com" }]), NOW)).toEqual([]);
  });

  it("samples no more than once every five minutes", () => {
    const first = appendUsageSample([], [limit()], NOW);
    const tooSoon = appendUsageSample(first, [limit({ remainingPercent: 58 })], NOW + 60_000);
    const next = appendUsageSample(
      tooSoon,
      [limit({ remainingPercent: 55 })],
      NOW + USAGE_HISTORY_SAMPLE_INTERVAL_MS,
    );

    expect(countUsageSamples(tooSoon)).toBe(1);
    expect(countUsageSamples(next)).toBe(2);
    expect(next.at(-1)?.remainingPercent).toBe(55);
  });

  it("filters display data without deleting the retained seven-day history", () => {
    const points: UsageHistoryPoint[] = [
      { sampledAt: NOW - 2 * 86_400_000, limitId: "weekly", windowDurationMins: 10_080, remainingPercent: 70, resetsAt: null },
      { sampledAt: NOW - 60_000, limitId: "weekly", windowDurationMins: 10_080, remainingPercent: 65, resetsAt: null },
    ];
    expect(filterUsageHistory(points, 1, NOW)).toHaveLength(1);
    expect(filterUsageHistory(points, 7, NOW)).toHaveLength(2);
  });

  it("expires old points and enforces the bounded storage footprint", () => {
    const points = Array.from({ length: USAGE_HISTORY_MAX_POINTS + 10 }, (_, index) => ({
      sampledAt: NOW - USAGE_HISTORY_RETENTION_MS + 1 + index,
      limitId: "weekly",
      windowDurationMins: 10_080,
      remainingPercent: 80,
      resetsAt: null,
    }));
    points.unshift({
      sampledAt: NOW - USAGE_HISTORY_RETENTION_MS - 1,
      limitId: "expired",
      windowDurationMins: 300,
      remainingPercent: 90,
      resetsAt: null,
    });

    const pruned = pruneUsageHistory(points, NOW);
    expect(pruned).toHaveLength(USAGE_HISTORY_MAX_POINTS);
    expect(pruned.some((point) => point.limitId === "expired")).toBe(false);
  });

  it("detects an advanced reset cycle or a clear recovery", () => {
    expect(detectUsageReset(
      [limit({ resetsAt: 1_000 })],
      [limit({ resetsAt: 2_000, remainingPercent: 95 })],
    )?.id).toBe("codex-primary-300");
    expect(detectUsageReset(
      [limit({ resetsAt: null, remainingPercent: 20 })],
      [limit({ resetsAt: null, remainingPercent: 70 })],
    )?.remainingPercent).toBe(70);
    expect(detectUsageReset(
      [limit({ remainingPercent: 60 })],
      [limit({ remainingPercent: 50 })],
    )).toBeNull();
  });
});
