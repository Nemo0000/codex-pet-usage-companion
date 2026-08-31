import { useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle2, Download, LoaderCircle, RefreshCw, Sparkles, Trash2, X } from "lucide-react";
import { translate } from "../i18n";
import { CommunityPetsPanel } from "./CommunityPetsPanel";
import type { AppUpdateState, Language, MetricPreference, ThemePreference, UserSettings } from "../types";

interface SettingsPanelProps {
  settings: UserSettings;
  initialView?: "settings" | "community";
  autostart: boolean;
  alwaysOnTop: boolean;
  historySampleCount: number;
  updateState: AppUpdateState;
  onChange: (settings: UserSettings) => void;
  onAutostartChange: (enabled: boolean) => Promise<void>;
  onAlwaysOnTopChange: (enabled: boolean) => Promise<void>;
  onClearHistory: () => void;
  onCheckForUpdates: () => void;
  onReviewUpdate: () => void;
  onClose: () => void;
}

function Switch({
  checked,
  onChange,
  label,
  hint,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: string;
  hint: string;
}) {
  return (
    <label className="setting-row setting-row--switch">
      <span>
        <strong>{label}</strong>
        <small>{hint}</small>
      </span>
      <input
        className="switch-input"
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span className="switch-control" aria-hidden="true" />
    </label>
  );
}

export function SettingsPanel({
  settings,
  initialView = "settings",
  autostart,
  alwaysOnTop,
  historySampleCount,
  updateState,
  onChange,
  onAutostartChange,
  onAlwaysOnTopChange,
  onClearHistory,
  onCheckForUpdates,
  onReviewUpdate,
  onClose,
}: SettingsPanelProps) {
  const { language } = settings;
  const bodyRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const [activeView, setActiveView] = useState<"settings" | "community">(initialView);
  const [historyCleared, setHistoryCleared] = useState(false);
  const [workshopDirty, setWorkshopDirty] = useState(false);
  const updateBusy = updateState.status === "checking" || updateState.status === "downloading" || updateState.status === "installing";
  const lastCheckedLabel = updateState.lastCheckedAt
    ? translate(language, "updateLastChecked", {
        time: new Intl.DateTimeFormat(language, { hour: "2-digit", minute: "2-digit" }).format(updateState.lastCheckedAt),
      })
    : translate(language, "updateNeverChecked");
  const requestClose = useCallback(() => {
    if (workshopDirty && !window.confirm(translate(language, "petWorkshopCloseDiscardConfirm"))) return;
    onClose();
  }, [language, onClose, workshopDirty]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        requestClose();
        return;
      }
      if (event.key !== "Tab") return;

      const focusable = Array.from(panelRef.current?.querySelectorAll<HTMLElement>(
        "button:not(:disabled), input:not(:disabled), select:not(:disabled), a[href]",
      ) ?? []);
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable.at(-1)!;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [requestClose]);

  useEffect(() => {
    closeButtonRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!historyCleared) return;
    const timer = window.setTimeout(() => setHistoryCleared(false), 2_500);
    return () => window.clearTimeout(timer);
  }, [historyCleared]);

  useEffect(() => {
    setActiveView(initialView);
  }, [initialView]);

  useEffect(() => {
    bodyRef.current?.scrollTo({ top: 0 });
  }, [activeView]);

  return (
    <div className="settings-overlay" role="dialog" aria-modal="true" aria-labelledby="settings-title">
      <section ref={panelRef} className="settings-panel">
        <header className="settings-panel__header">
          <div className="settings-panel__title">
            <h2 id="settings-title">
              {translate(language, activeView === "community" ? "communityPetsTitle" : "settings")}
            </h2>
          </div>
          <button ref={closeButtonRef} className="icon-button" type="button" onClick={requestClose} aria-label={translate(language, "closeSettings")}>
            <X size={18} aria-hidden="true" />
          </button>
        </header>

        <div ref={bodyRef} className={`settings-panel__body${activeView === "community" ? " settings-panel__body--community" : ""}`}>
          {activeView === "community" ? (
            <CommunityPetsPanel
              language={language}
              officialDesktopPath={settings.officialDesktopPath}
              onWorkshopDirtyChange={setWorkshopDirty}
            />
          ) : (
            <>
              <fieldset>
                <legend>{translate(language, "appearance")}</legend>
                <label className="setting-row">
                  <span>{translate(language, "language")}</span>
                  <select
                    value={settings.language}
                    onChange={(event) => onChange({ ...settings, language: event.target.value as Language })}
                  >
                    <option value="zh-CN">简体中文</option>
                    <option value="en">English</option>
                  </select>
                </label>
                <label className="setting-row">
                  <span>{translate(language, "theme")}</span>
                  <select
                    value={settings.theme}
                    onChange={(event) => onChange({ ...settings, theme: event.target.value as ThemePreference })}
                  >
                    <option value="system">{translate(language, "themeSystem")}</option>
                    <option value="light">{translate(language, "themeLight")}</option>
                    <option value="dark">{translate(language, "themeDark")}</option>
                  </select>
                </label>
                <label className="setting-row">
                  <span>{translate(language, "metric")}</span>
                  <select
                    value={settings.metric}
                    onChange={(event) => onChange({ ...settings, metric: event.target.value as MetricPreference })}
                  >
                    <option value="remaining">{translate(language, "metricRemaining")}</option>
                    <option value="used">{translate(language, "metricUsed")}</option>
                  </select>
                </label>
              </fieldset>

              <fieldset>
                <legend>{translate(language, "dataPrivacy")}</legend>
                <Switch
                  checked={settings.usageHistoryEnabled}
                  onChange={(enabled) => onChange({ ...settings, usageHistoryEnabled: enabled })}
                  label={translate(language, "usageHistorySetting")}
                  hint={translate(language, "usageHistorySettingHint")}
                />
                <label className="setting-row">
                  <span>
                    <strong>{translate(language, "historyRange")}</strong>
                    <small>{translate(language, "historyRangeHint")}</small>
                  </span>
                  <select
                    value={settings.usageHistoryDays}
                    disabled={!settings.usageHistoryEnabled}
                    onChange={(event) => onChange({
                      ...settings,
                      usageHistoryDays: Number(event.target.value) as UserSettings["usageHistoryDays"],
                    })}
                  >
                    <option value="1">{translate(language, "historyRange24h")}</option>
                    <option value="7">{translate(language, "historyRange7d")}</option>
                  </select>
                </label>
                <Switch
                  checked={settings.resetNotifications}
                  onChange={(enabled) => onChange({ ...settings, resetNotifications: enabled })}
                  label={translate(language, "resetNotifications")}
                  hint={translate(language, "resetNotificationsHint")}
                />
                <div className="setting-row setting-row--history-action">
                  <span>
                    <strong>{translate(language, "clearHistory")}</strong>
                    <small>{translate(language, "clearHistoryHint", { count: historySampleCount })}</small>
                  </span>
                  <button
                    className="clear-history-button"
                    type="button"
                    disabled={historySampleCount === 0}
                    onClick={() => {
                      onClearHistory();
                      setHistoryCleared(true);
                    }}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                    {translate(language, "clearHistory")}
                  </button>
                </div>
                <p className="history-clear-feedback" role="status" aria-live="polite">
                  {historyCleared && (
                    <>
                      <CheckCircle2 size={13} aria-hidden="true" />
                      {translate(language, "historyCleared")}
                    </>
                  )}
                </p>
              </fieldset>

              <fieldset>
                <legend>{translate(language, "behavior")}</legend>
                <Switch
                  checked={alwaysOnTop}
                  onChange={(enabled) => void onAlwaysOnTopChange(enabled)}
                  label={translate(language, "alwaysOnTop")}
                  hint={translate(language, "alwaysOnTopHint")}
                />
                <Switch
                  checked={autostart}
                  onChange={(enabled) => void onAutostartChange(enabled)}
                  label={translate(language, "autostart")}
                  hint={translate(language, "autostartHint")}
                />
                <label className="setting-row setting-row--stacked">
                  <span>
                    <strong>{translate(language, "refreshInterval")}</strong>
                    <small>{translate(language, "refreshIntervalHint")}</small>
                  </span>
                  <select
                    value={settings.refreshIntervalMinutes}
                    onChange={(event) => onChange({
                      ...settings,
                      refreshIntervalMinutes: Number(event.target.value) as UserSettings["refreshIntervalMinutes"],
                    })}
                  >
                    <option value="0">{translate(language, "refreshManual")}</option>
                    <option value="1">{translate(language, "refreshOneMinute")}</option>
                    <option value="5">{translate(language, "refreshFiveMinutes")}</option>
                    <option value="15">{translate(language, "refreshFifteenMinutes")}</option>
                  </select>
                </label>
                <Switch
                  checked={settings.lowUsageAlerts}
                  onChange={(enabled) => onChange({ ...settings, lowUsageAlerts: enabled })}
                  label={translate(language, "lowUsageAlerts")}
                  hint={translate(language, "lowUsageAlertsHint")}
                />
              </fieldset>

              <fieldset>
                <legend>{translate(language, "appUpdates")}</legend>
                <Switch
                  checked={settings.automaticUpdateChecks}
                  onChange={(enabled) => onChange({ ...settings, automaticUpdateChecks: enabled })}
                  label={translate(language, "automaticUpdateChecks")}
                  hint={translate(language, "automaticUpdateChecksHint")}
                />
                <div className="setting-row setting-row--update">
                  <span>
                    <strong>{translate(language, "currentVersion", { version: updateState.currentVersion })}</strong>
                    <small>{lastCheckedLabel}</small>
                  </span>
                  <button className="update-check-button" type="button" disabled={updateBusy} onClick={onCheckForUpdates}>
                    {updateState.status === "checking"
                      ? <LoaderCircle className="spin" size={14} aria-hidden="true" />
                      : <RefreshCw size={14} aria-hidden="true" />}
                    {translate(language, updateState.status === "checking" ? "updateChecking" : "checkForUpdates")}
                  </button>
                </div>
                {updateState.status === "up-to-date" && (
                  <div className="update-setting-status update-setting-status--success" role="status">
                    <CheckCircle2 size={15} aria-hidden="true" />
                    <span>
                      <strong>{translate(language, "updateUpToDate")}</strong>
                      <small>{translate(language, "updateUpToDateHint", { version: updateState.currentVersion })}</small>
                    </span>
                  </div>
                )}
                {updateState.info && ["available", "downloading", "installing"].includes(updateState.status) && (
                  <div className="update-setting-status update-setting-status--available" role="status">
                    <Sparkles size={15} aria-hidden="true" />
                    <span>
                      <strong>{translate(language, "updateAvailable", { version: updateState.info.version })}</strong>
                      <small>{translate(language, "updateAvailableHint")}</small>
                    </span>
                    <button className="primary-button" type="button" disabled={updateBusy} onClick={onReviewUpdate}>
                      <Download size={14} aria-hidden="true" />
                      {translate(language, "updateReview")}
                    </button>
                  </div>
                )}
                {updateState.status === "error" && updateState.error && (
                  <p className="settings-error" role="alert">{updateState.error}</p>
                )}
                <p className="update-privacy-hint">{translate(language, "updatePrivacyHint")}</p>
              </fieldset>

              <fieldset>
                <legend>{translate(language, "officialClient")}</legend>
                <label className="setting-row setting-row--stacked">
                  <span>
                    <strong>{translate(language, "officialDesktopPath")}</strong>
                    <small>{translate(language, "officialDesktopPathHint")}</small>
                  </span>
                  <input
                    className="setting-path-input"
                    type="text"
                    value={settings.officialDesktopPath}
                    placeholder={translate(language, "officialDesktopPathPlaceholder")}
                    spellCheck={false}
                    onChange={(event) => onChange({ ...settings, officialDesktopPath: event.target.value })}
                    aria-label={translate(language, "officialDesktopPath")}
                  />
                </label>
              </fieldset>
            </>
          )}
        </div>

        <footer className="settings-panel__footer">{translate(language, "privacyNote")}</footer>
      </section>
    </div>
  );
}
