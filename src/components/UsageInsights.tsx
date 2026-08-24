import { HardDrive, Ticket, TrendingUp } from "lucide-react";
import { translate } from "../i18n";
import { countUsageSamples, filterUsageHistory } from "../lib/usage-history";
import { getResetCreditState } from "../lib/usage";
import type {
  DisplayLimit,
  Language,
  RateLimitsResponse,
  UsageHistoryPoint,
} from "../types";

interface UsageInsightsProps {
  language: Language;
  rateLimits: RateLimitsResponse | null;
  rateLimitsError: string | null;
  limits: DisplayLimit[];
  history: UsageHistoryPoint[];
  historyEnabled: boolean;
  historyDays: 1 | 7;
  now: number;
}

const CHART_LEFT = 18;
const CHART_RIGHT = 314;
const CHART_TOP = 8;
const CHART_BOTTOM = 78;

function pathForSeries(
  points: UsageHistoryPoint[],
  rangeStart: number,
  rangeEnd: number,
): string {
  return points
    .sort((left, right) => left.sampledAt - right.sampledAt)
    .map((point, index) => {
      const ratio = Math.min(1, Math.max(0, (point.sampledAt - rangeStart) / (rangeEnd - rangeStart)));
      const x = CHART_LEFT + ratio * (CHART_RIGHT - CHART_LEFT);
      const y = CHART_TOP + ((100 - point.remainingPercent) / 100) * (CHART_BOTTOM - CHART_TOP);
      return `${index === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(" ");
}

export function UsageInsights({
  language,
  rateLimits,
  rateLimitsError,
  limits,
  history,
  historyEnabled,
  historyDays,
  now,
}: UsageInsightsProps) {
  const resetCredits = getResetCreditState(rateLimits, rateLimitsError);
  const rangeLabel = translate(language, historyDays === 1 ? "historyRange24h" : "historyRange7d");
  const filteredHistory = filterUsageHistory(history, historyDays, now);
  const sampleCount = countUsageSamples(filteredHistory);
  const rangeStart = now - historyDays * 24 * 60 * 60 * 1_000;
  const series = limits
    .map((limit) => ({
      id: limit.id,
      label: limit.label,
      points: filteredHistory.filter((point) => point.limitId === limit.id),
    }))
    .filter((item) => item.points.length > 0)
    .slice(0, 3);
  const chartReady = sampleCount >= 2 && series.some((item) => item.points.length >= 2);

  const resetTitleKey = resetCredits.status === "available"
    ? "resetCreditsAvailable"
    : resetCredits.status === "none"
      ? "resetCreditsNone"
      : resetCredits.status === "error"
        ? "resetCreditsError"
        : "resetCreditsUnsupported";
  const resetHintKey = resetCredits.status === "available"
    ? "resetCreditsAvailableHint"
    : resetCredits.status === "none"
      ? "resetCreditsNoneHint"
      : resetCredits.status === "error"
        ? "resetCreditsErrorHint"
        : "resetCreditsUnsupportedHint";

  return (
    <section className="usage-insights" aria-labelledby="usage-insights-title">
      <header className="usage-insights__header">
        <h2 id="usage-insights-title">{translate(language, "usageInsights")}</h2>
        <span className="local-only-badge">
          <HardDrive size={11} aria-hidden="true" />
          {translate(language, "localOnly")}
        </span>
      </header>

      <article className={`insight-card reset-credit-card reset-credit-card--${resetCredits.status}`}>
        <div className="insight-card__icon" aria-hidden="true">
          <Ticket size={17} />
        </div>
        <div className="insight-card__copy">
          <div className="insight-card__eyebrow-row">
            <span>{translate(language, "resetCredits")}</span>
            <small>{translate(language, "resetCreditsReadOnly")}</small>
          </div>
          <strong>
            {translate(language, resetTitleKey, resetCredits.status === "available"
              ? { count: resetCredits.availableCount }
              : {})}
          </strong>
          <p>{translate(language, resetHintKey)}</p>
        </div>
      </article>

      <article className="insight-card history-card">
        <div className="history-card__heading">
          <div>
            <span className="insight-card__eyebrow">{translate(language, "usageHistory")}</span>
            <strong>{rangeLabel}</strong>
          </div>
          {historyEnabled && (
            <span className="history-sample-count">
              {translate(language, "historySamples", { count: sampleCount })}
            </span>
          )}
        </div>

        {!historyEnabled ? (
          <div className="history-empty" role="status">
            <TrendingUp size={20} aria-hidden="true" />
            <div>
              <strong>{translate(language, "historyDisabled")}</strong>
              <p>{translate(language, "historyDisabledHint")}</p>
            </div>
          </div>
        ) : chartReady ? (
          <>
            <svg
              className="history-chart"
              viewBox="0 0 332 98"
              role="img"
              aria-label={translate(language, "historyChartLabel", { range: rangeLabel })}
            >
              <line className="history-chart__grid" x1={CHART_LEFT} x2={CHART_RIGHT} y1={CHART_TOP} y2={CHART_TOP} />
              <line className="history-chart__grid" x1={CHART_LEFT} x2={CHART_RIGHT} y1={(CHART_TOP + CHART_BOTTOM) / 2} y2={(CHART_TOP + CHART_BOTTOM) / 2} />
              <line className="history-chart__grid" x1={CHART_LEFT} x2={CHART_RIGHT} y1={CHART_BOTTOM} y2={CHART_BOTTOM} />
              <text className="history-chart__axis" x="0" y="12">100</text>
              <text className="history-chart__axis" x="6" y="82">0</text>
              {series.map((item, index) => item.points.length >= 2 && (
                <path
                  key={item.id}
                  className={`history-chart__line history-chart__line--${index + 1}`}
                  d={pathForSeries(item.points, rangeStart, now)}
                  vectorEffect="non-scaling-stroke"
                />
              ))}
            </svg>
            <div className="history-chart__labels" aria-hidden="true">
              <span>{translate(language, historyDays === 1 ? "historyAgo24h" : "historyAgo7d")}</span>
              <span>{translate(language, "historyNow")}</span>
            </div>
            <ul className="history-legend" aria-label={translate(language, "usageHistory")}>
              {series.map((item, index) => (
                <li key={item.id}>
                  <i className={`history-legend__dot history-legend__dot--${index + 1}`} aria-hidden="true" />
                  {item.label}
                </li>
              ))}
            </ul>
          </>
        ) : (
          <div className="history-empty" role="status">
            <TrendingUp size={20} aria-hidden="true" />
            <div>
              <strong>{translate(language, "historyCollecting")}</strong>
              <p>{translate(language, "historyCollectingHint")}</p>
            </div>
          </div>
        )}
        <p className="history-local-note">{translate(language, "historyLocalHint")}</p>
      </article>
    </section>
  );
}
