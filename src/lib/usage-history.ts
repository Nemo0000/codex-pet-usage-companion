import type { DisplayLimit, UsageHistoryPoint } from "../types";

export const USAGE_HISTORY_STORAGE_KEY = "codex-usage-companion.usage-history.v1";
export const USAGE_HISTORY_SAMPLE_INTERVAL_MS = 5 * 60 * 1_000;
export const USAGE_HISTORY_RETENTION_MS = 7 * 24 * 60 * 60 * 1_000;
export const USAGE_HISTORY_MAX_POINTS = 4_096;

const FUTURE_CLOCK_TOLERANCE_MS = 5 * 60 * 1_000;

function isNullableFiniteNumber(value: unknown): value is number | null {
  return value === null || (typeof value === "number" && Number.isFinite(value));
}

function isHistoryPoint(value: unknown, now: number): value is UsageHistoryPoint {
  if (!value || typeof value !== "object") return false;
  const point = value as Partial<UsageHistoryPoint>;
  return (
    typeof point.sampledAt === "number" &&
    Number.isFinite(point.sampledAt) &&
    point.sampledAt > 0 &&
    point.sampledAt <= now + FUTURE_CLOCK_TOLERANCE_MS &&
    typeof point.limitId === "string" &&
    point.limitId.length > 0 &&
    point.limitId.length <= 200 &&
    isNullableFiniteNumber(point.windowDurationMins) &&
    (point.windowDurationMins === null || point.windowDurationMins > 0) &&
    typeof point.remainingPercent === "number" &&
    Number.isInteger(point.remainingPercent) &&
    point.remainingPercent >= 0 &&
    point.remainingPercent <= 100 &&
    isNullableFiniteNumber(point.resetsAt) &&
    (point.resetsAt === null || point.resetsAt > 0)
  );
}

export function pruneUsageHistory(
  points: UsageHistoryPoint[],
  now = Date.now(),
): UsageHistoryPoint[] {
  const cutoff = now - USAGE_HISTORY_RETENTION_MS;
  return points
    .filter((point) => isHistoryPoint(point, now) && point.sampledAt >= cutoff)
    .sort((left, right) => left.sampledAt - right.sampledAt)
    .slice(-USAGE_HISTORY_MAX_POINTS);
}

export function deserializeUsageHistory(
  raw: string | null,
  now = Date.now(),
): UsageHistoryPoint[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return pruneUsageHistory(parsed.filter((point) => isHistoryPoint(point, now)), now);
  } catch {
    return [];
  }
}

export function appendUsageSample(
  points: UsageHistoryPoint[],
  limits: DisplayLimit[],
  sampledAt: number,
): UsageHistoryPoint[] {
  const current = pruneUsageHistory(points, sampledAt);
  if (limits.length === 0 || !Number.isFinite(sampledAt) || sampledAt <= 0) return current;

  const latestSample = current.reduce(
    (latest, point) => Math.max(latest, point.sampledAt),
    0,
  );
  if (sampledAt - latestSample < USAGE_HISTORY_SAMPLE_INTERVAL_MS) return current;

  const sample = limits.map<UsageHistoryPoint>((limit) => ({
    sampledAt,
    limitId: limit.id,
    windowDurationMins: limit.windowDurationMins,
    remainingPercent: limit.remainingPercent,
    resetsAt: limit.resetsAt,
  }));
  return pruneUsageHistory([...current, ...sample], sampledAt);
}

export function filterUsageHistory(
  points: UsageHistoryPoint[],
  days: 1 | 7,
  now = Date.now(),
): UsageHistoryPoint[] {
  const cutoff = now - days * 24 * 60 * 60 * 1_000;
  return points.filter((point) => point.sampledAt >= cutoff && point.sampledAt <= now);
}

export function countUsageSamples(points: UsageHistoryPoint[]): number {
  return new Set(points.map((point) => point.sampledAt)).size;
}

export function detectUsageReset(
  previousLimits: DisplayLimit[],
  nextLimits: DisplayLimit[],
): DisplayLimit | null {
  const previousById = new Map(previousLimits.map((limit) => [limit.id, limit]));
  return nextLimits.find((next) => {
    const previous = previousById.get(next.id);
    if (!previous) return false;

    const cycleAdvanced =
      previous.resetsAt !== null &&
      next.resetsAt !== null &&
      next.resetsAt > previous.resetsAt + 60;
    const clearlyRecovered = next.remainingPercent - previous.remainingPercent >= 25;
    return cycleAdvanced || clearlyRecovered;
  }) ?? null;
}
