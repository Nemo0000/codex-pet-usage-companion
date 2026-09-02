import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import {
  AlertCircle,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Copy,
  LoaderCircle,
  LogIn,
  PawPrint,
  RefreshCw,
  Settings,
  TerminalSquare,
  X,
} from "lucide-react";
import { getCurrentWindow, LogicalSize, PhysicalPosition } from "@tauri-apps/api/window";
import { listen } from "@tauri-apps/api/event";
import { disable, enable, isEnabled } from "@tauri-apps/plugin-autostart";
import { BrandMark } from "./components/BrandMark";
import { AppUpdateBanner, AppUpdatePrompt } from "./components/AppUpdateNotice";
import { LimitCard } from "./components/LimitCard";
import { SettingsPanel } from "./components/SettingsPanel";
import { StatePanel } from "./components/StatePanel";
import { UsageInsights } from "./components/UsageInsights";
import { translate } from "./i18n";
import {
  formatPlanName,
  formatCountdown,
  lowestRemainingLimit,
  maskEmail,
  normalizeLimits,
  selectCompactLimit,
  severityForRemaining,
} from "./lib/usage";
import {
  appendUsageSample,
  countUsageSamples,
  deserializeUsageHistory,
  detectUsageReset,
  USAGE_HISTORY_SAMPLE_INTERVAL_MS,
  USAGE_HISTORY_STORAGE_KEY,
} from "./lib/usage-history";
import {
  createDiagnosticsReport,
  createSettingsBackup,
  createUsageHistoryCsv,
  createUsageHistoryJson,
  FAVORITE_PETS_STORAGE_KEY,
  parseSettingsBackup,
  type SettingsBackupPreview,
} from "./lib/data-portability";
import { readFavoritePetSlugs } from "./lib/petdex";
import {
  beginChatGptLogin,
  chooseSettingsBackup,
  exportPortabilityText,
  fetchDashboard,
  isTauriRuntime,
  parseBackendError,
  restartAppServer,
  waitForChatGptLogin,
} from "./lib/platform";
import {
  sendLowUsageNotification,
  sendUpdateAvailableNotification,
  sendUsageResetNotification,
} from "./lib/notifications";
import {
  checkForAppUpdate,
  getCurrentAppVersion,
  installPendingAppUpdate,
  UPDATE_CHECK_INTERVAL_MS,
} from "./lib/app-updates";
import type { AppUpdateState, DashboardSnapshot, Language, UsageHistoryPoint, UserSettings } from "./types";

type ViewStatus = "loading" | "ready" | "empty" | "unauthenticated" | "login-pending" | "error";
type PanelView = "settings" | "community";

const SETTINGS_KEY = "codex-usage-companion.settings.v1";
const WINDOW_POSITION_KEY = "codex-usage-companion.position.v1";
const LAST_RESET_NOTIFICATION_KEY = "codex-usage-companion.last-reset-notification.v1";
const LAST_UPDATE_NOTIFICATION_KEY = "codex-usage-companion.last-update-notification.v1";

function detectInitialLanguage(): Language {
  const browserLanguage = navigator.language.toLowerCase();
  if (browserLanguage.startsWith("zh")) return "zh-CN";
  if (browserLanguage.startsWith("ja")) return "ja";
  return "en";
}

const DEFAULT_SETTINGS: UserSettings = {
  language: detectInitialLanguage(),
  theme: "system",
  metric: "remaining",
  compact: false,
  refreshIntervalMinutes: 5,
  lowUsageAlerts: true,
  usageHistoryEnabled: true,
  usageHistoryDays: 1,
  resetNotifications: true,
  automaticUpdateChecks: true,
  officialDesktopPath: "",
};

function readLocalStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function loadFavoritePetSlugs(): string[] {
  return readFavoritePetSlugs(readLocalStorage(FAVORITE_PETS_STORAGE_KEY));
}

function loadSettings(): UserSettings {
  try {
    const parsed = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "null") as Partial<UserSettings> | null;
    return {
      language: parsed?.language === "zh-CN" || parsed?.language === "en" || parsed?.language === "ja"
        ? parsed.language
        : DEFAULT_SETTINGS.language,
      theme: parsed?.theme === "system" || parsed?.theme === "light" || parsed?.theme === "dark" ? parsed.theme : DEFAULT_SETTINGS.theme,
      metric: parsed?.metric === "remaining" || parsed?.metric === "used" ? parsed.metric : DEFAULT_SETTINGS.metric,
      compact: typeof parsed?.compact === "boolean" ? parsed.compact : DEFAULT_SETTINGS.compact,
      refreshIntervalMinutes: parsed?.refreshIntervalMinutes === 0 || parsed?.refreshIntervalMinutes === 1 || parsed?.refreshIntervalMinutes === 5 || parsed?.refreshIntervalMinutes === 15
        ? parsed.refreshIntervalMinutes
        : DEFAULT_SETTINGS.refreshIntervalMinutes,
      lowUsageAlerts: typeof parsed?.lowUsageAlerts === "boolean" ? parsed.lowUsageAlerts : DEFAULT_SETTINGS.lowUsageAlerts,
      usageHistoryEnabled: typeof parsed?.usageHistoryEnabled === "boolean" ? parsed.usageHistoryEnabled : DEFAULT_SETTINGS.usageHistoryEnabled,
      usageHistoryDays: parsed?.usageHistoryDays === 1 || parsed?.usageHistoryDays === 7
        ? parsed.usageHistoryDays
        : DEFAULT_SETTINGS.usageHistoryDays,
      resetNotifications: typeof parsed?.resetNotifications === "boolean" ? parsed.resetNotifications : DEFAULT_SETTINGS.resetNotifications,
      automaticUpdateChecks: typeof parsed?.automaticUpdateChecks === "boolean"
        ? parsed.automaticUpdateChecks
        : DEFAULT_SETTINGS.automaticUpdateChecks,
      officialDesktopPath: typeof parsed?.officialDesktopPath === "string" ? parsed.officialDesktopPath : DEFAULT_SETTINGS.officialDesktopPath,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function snapshotHasUsage(snapshot: DashboardSnapshot): boolean {
  const response = snapshot.rateLimits;
  const bucketHasUsage = (bucket: NonNullable<DashboardSnapshot["rateLimits"]>["rateLimits"]): boolean =>
    Boolean(
      (bucket?.primary && typeof bucket.primary.usedPercent === "number") ||
        (bucket?.secondary && typeof bucket.secondary.usedPercent === "number"),
    );
  return Boolean(
    bucketHasUsage(response?.rateLimits ?? null) ||
      Object.values(response?.rateLimitsByLimitId ?? {}).some((bucket) => bucketHasUsage(bucket)),
  );
}

function statusForSnapshot(snapshot: DashboardSnapshot): ViewStatus {
  if (snapshotHasUsage(snapshot)) return "ready";
  if (snapshot.account) return "empty";
  return "unauthenticated";
}

function LoadingPanel({ language }: { language: UserSettings["language"] }) {
  return (
    <section className="loading-panel" aria-live="polite" aria-busy="true">
      <div className="loading-panel__heading">
        <span className="skeleton skeleton--circle" />
        <div>
          <span className="skeleton skeleton--title" />
          <span className="skeleton skeleton--text" />
        </div>
      </div>
      <span className="skeleton skeleton--card" />
      <span className="skeleton skeleton--card" />
      <span className="sr-only">{translate(language, "refreshing")}</span>
    </section>
  );
}

export default function App() {
  const [settings, setSettings] = useState<UserSettings>(loadSettings);
  const [usageHistory, setUsageHistory] = useState<UsageHistoryPoint[]>(() =>
    deserializeUsageHistory(readLocalStorage(USAGE_HISTORY_STORAGE_KEY)),
  );
  const [snapshot, setSnapshot] = useState<DashboardSnapshot | null>(null);
  const [status, setStatus] = useState<ViewStatus>("loading");
  const [error, setError] = useState<{ code: string; message: string } | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [panelView, setPanelView] = useState<PanelView>("settings");
  const [loginBusy, setLoginBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [stale, setStale] = useState(false);
  const [nextRefreshAt, setNextRefreshAt] = useState<number | null>(null);
  const [autostart, setAutostart] = useState(false);
  const [alwaysOnTop, setAlwaysOnTop] = useState(false);
  const [updatePromptOpen, setUpdatePromptOpen] = useState(false);
  const [updateState, setUpdateState] = useState<AppUpdateState>({
    status: "idle",
    currentVersion: "—",
    info: null,
    progress: null,
    error: null,
    lastCheckedAt: null,
  });
  const snapshotRef = useRef<DashboardSnapshot | null>(null);
  const refreshInFlight = useRef<Promise<void> | null>(null);
  const updateCheckInFlight = useRef<Promise<void> | null>(null);
  const lowAlertKey = useRef<string | null>(null);
  const resetAlertKey = useRef<string | null>(readLocalStorage(LAST_RESET_NOTIFICATION_KEY));
  const updateAlertVersion = useRef<string | null>(readLocalStorage(LAST_UPDATE_NOTIFICATION_KEY));
  const language = settings.language;
  const appWindow = useMemo(() => (isTauriRuntime() ? getCurrentWindow() : null), []);

  const limits = useMemo(
    () => normalizeLimits(snapshot?.rateLimits ?? null, language),
    [snapshot?.rateLimits, language],
  );
  const compactLimit = useMemo(() => selectCompactLimit(limits), [limits]);
  const lowestLimit = useMemo(() => lowestRemainingLimit(limits), [limits]);
  const historySampleCount = useMemo(() => countUsageSamples(usageHistory), [usageHistory]);
  const commitSnapshot = useCallback((nextSnapshot: DashboardSnapshot) => {
    const previousSnapshot = snapshotRef.current;
    const nextLimits = normalizeLimits(nextSnapshot.rateLimits, settings.language);

    if (
      settings.usageHistoryEnabled &&
      !nextSnapshot.rateLimitsError &&
      nextLimits.length > 0
    ) {
      setUsageHistory((current) => {
        const nextHistory = appendUsageSample(current, nextLimits, nextSnapshot.fetchedAt);
        try {
          localStorage.setItem(USAGE_HISTORY_STORAGE_KEY, JSON.stringify(nextHistory));
        } catch {
          // Keep the in-memory trend available when browser storage is temporarily unavailable.
        }
        return nextHistory;
      });
    }

    if (settings.resetNotifications && previousSnapshot && !nextSnapshot.rateLimitsError) {
      const previousLimits = normalizeLimits(previousSnapshot.rateLimits, settings.language);
      const resetLimit = detectUsageReset(previousLimits, nextLimits);
      if (resetLimit) {
        const eventKey = `${resetLimit.id}:${resetLimit.resetsAt ?? Math.floor(nextSnapshot.fetchedAt / USAGE_HISTORY_SAMPLE_INTERVAL_MS)}`;
        if (resetAlertKey.current !== eventKey) {
          resetAlertKey.current = eventKey;
          try {
            localStorage.setItem(LAST_RESET_NOTIFICATION_KEY, eventKey);
          } catch {
            // A storage failure must not block the successful usage refresh.
          }
          void sendUsageResetNotification(
            settings.language,
            resetLimit.label,
            resetLimit.remainingPercent,
          );
        }
      }
    }

    snapshotRef.current = nextSnapshot;
    setSnapshot(nextSnapshot);
    setStatus(statusForSnapshot(nextSnapshot));
  }, [settings.language, settings.resetNotifications, settings.usageHistoryEnabled]);
  const refresh = useCallback(async (quiet = false) => {
    if (refreshInFlight.current) return refreshInFlight.current;
    const hadSnapshot = Boolean(snapshotRef.current);
    if (!quiet || !hadSnapshot) setRefreshing(true);
    const request = (async () => {
      try {
        const nextSnapshot = await fetchDashboard();
        commitSnapshot(nextSnapshot);
        setError(null);
        setStale(false);
        if (settings.refreshIntervalMinutes > 0) {
          setNextRefreshAt(Date.now() + settings.refreshIntervalMinutes * 60_000);
        }
      } catch (caught) {
        const parsedError = parseBackendError(caught);
        setError(parsedError);
        if (snapshotRef.current) {
          setStale(true);
          setStatus(statusForSnapshot(snapshotRef.current));
        } else {
          setStatus("error");
        }
      } finally {
        setRefreshing(false);
      }
    })();
    refreshInFlight.current = request;
    try {
      await request;
    } finally {
      if (refreshInFlight.current === request) refreshInFlight.current = null;
    }
  }, [commitSnapshot, settings.refreshIntervalMinutes]);

  const checkUpdates = useCallback(async (automatic = false) => {
    if (updateCheckInFlight.current) return updateCheckInFlight.current;
    const request = (async () => {
      setUpdateState((current) => ({
        ...current,
        status: "checking",
        progress: null,
        error: null,
      }));
      try {
        const currentVersion = await getCurrentAppVersion();
        const info = await checkForAppUpdate();
        const checkedAt = Date.now();
        setUpdateState({
          status: info ? "available" : "up-to-date",
          currentVersion,
          info,
          progress: null,
          error: null,
          lastCheckedAt: checkedAt,
        });
        if (automatic && info && updateAlertVersion.current !== info.version) {
          updateAlertVersion.current = info.version;
          try {
            localStorage.setItem(LAST_UPDATE_NOTIFICATION_KEY, info.version);
          } catch {
            // A storage failure may repeat the notification, but must not block the update check.
          }
          void sendUpdateAvailableNotification(language, info.version);
        }
      } catch {
        setUpdateState((current) => ({
          ...current,
          status: "error",
          progress: null,
          error: translate(language, "updateCheckFailed"),
          lastCheckedAt: Date.now(),
        }));
      }
    })();
    updateCheckInFlight.current = request;
    try {
      await request;
    } finally {
      if (updateCheckInFlight.current === request) updateCheckInFlight.current = null;
    }
  }, [language]);

  useEffect(() => {
    void refresh();
  }, []); // Run once; later refreshes are timer/event driven.

  useEffect(() => {
    void getCurrentAppVersion().then((currentVersion) => {
      setUpdateState((current) => ({ ...current, currentVersion }));
    }).catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!settings.automaticUpdateChecks) return;
    const initialCheck = window.setTimeout(() => void checkUpdates(true), 4_000);
    const interval = window.setInterval(() => void checkUpdates(true), UPDATE_CHECK_INTERVAL_MS);
    return () => {
      window.clearTimeout(initialCheck);
      window.clearInterval(interval);
    };
  }, [checkUpdates, settings.automaticUpdateChecks]);

  useEffect(() => {
    const clock = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(clock);
  }, []);

  useEffect(() => {
    const intervalMinutes = settings.refreshIntervalMinutes;
    if (intervalMinutes === 0 || (status !== "ready" && status !== "empty")) {
      setNextRefreshAt(null);
      return;
    }
    const intervalMs = intervalMinutes * 60_000;
    setNextRefreshAt(Date.now() + intervalMs);
    const timer = window.setInterval(() => void refresh(true), intervalMs);
    return () => window.clearInterval(timer);
  }, [status, settings.refreshIntervalMinutes, refresh]);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    let disposeRefresh: (() => void) | undefined;
    let disposeUpdate: (() => void) | undefined;
    void listen("refresh-requested", () => void refresh(true)).then((unlisten) => {
      disposeRefresh = unlisten;
    });
    void listen("check-update-requested", () => {
      if (settings.compact) {
        setSettings((current) => ({ ...current, compact: false }));
        void appWindow?.setSize(new LogicalSize(380, 560));
      }
      setPanelView("settings");
      setSettingsOpen(true);
      void checkUpdates(false);
    }).then((unlisten) => {
      disposeUpdate = unlisten;
    });
    return () => {
      disposeRefresh?.();
      disposeUpdate?.();
    };
  }, [appWindow, checkUpdates, refresh, settings.compact]);

  useEffect(() => {
    if (!settings.lowUsageAlerts || !lowestLimit || lowestLimit.remainingPercent > 20) {
      lowAlertKey.current = null;
      return;
    }
    const key = `${lowestLimit.id}:${lowestLimit.resetsAt ?? "none"}`;
    if (lowAlertKey.current === key) return;
    lowAlertKey.current = key;
    void sendLowUsageNotification(language, lowestLimit.label, lowestLimit.remainingPercent);
  }, [language, lowestLimit, settings.lowUsageAlerts]);

  useEffect(() => {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    document.documentElement.dataset.theme = settings.theme;
    document.documentElement.lang = settings.language;
  }, [settings]);

  useEffect(() => {
    if (!appWindow) return;
    void isEnabled().then(setAutostart).catch(() => setAutostart(false));
    void appWindow.isAlwaysOnTop().then(setAlwaysOnTop).catch(() => setAlwaysOnTop(false));

    const savedPosition = localStorage.getItem(WINDOW_POSITION_KEY);
    if (savedPosition) {
      try {
        const position = JSON.parse(savedPosition) as { x: number; y: number };
        if (Number.isFinite(position.x) && Number.isFinite(position.y)) {
          void appWindow.setPosition(new PhysicalPosition(position.x, position.y));
        }
      } catch {
        localStorage.removeItem(WINDOW_POSITION_KEY);
      }
    }

    let dispose: (() => void) | undefined;
    void appWindow.onMoved(({ payload }) => {
      localStorage.setItem(WINDOW_POSITION_KEY, JSON.stringify(payload));
    }).then((unlisten) => {
      dispose = unlisten;
    });
    return () => dispose?.();
  }, [appWindow]);

  const handleLogin = async () => {
    setLoginBusy(true);
    setStatus("login-pending");
    setError(null);
    try {
      const login = await beginChatGptLogin();
      const nextSnapshot = await waitForChatGptLogin(login.loginId);
      commitSnapshot(nextSnapshot);
      setStale(false);
      if (statusForSnapshot(nextSnapshot) === "ready" || statusForSnapshot(nextSnapshot) === "empty") {
        return;
      }
      throw new Error("LOGIN_INCOMPLETE::The browser sign-in completed without an account");
    } catch (caught) {
      setError(parseBackendError(caught));
      setStatus("error");
    } finally {
      setLoginBusy(false);
    }
  };

  const handleWindowDrag = (event: MouseEvent<HTMLElement>) => {
    if (event.button !== 0 || !appWindow) return;
    const target = event.target as HTMLElement;
    if (target.closest("button, input, select, textarea, a, [role='button']")) return;
    void appWindow.startDragging();
  };

  const handleReconnect = async () => {
    if (refreshInFlight.current) return;
    setRefreshing(true);
    try {
      const nextSnapshot = await restartAppServer();
      commitSnapshot(nextSnapshot);
      setError(null);
      setStale(false);
    } catch (caught) {
      setError(parseBackendError(caught));
      if (snapshotRef.current) {
        setStale(true);
        setStatus(statusForSnapshot(snapshotRef.current));
      } else {
        setStatus("error");
      }
    } finally {
      setRefreshing(false);
    }
  };

  const handleCompactToggle = async () => {
    const compact = !settings.compact;
    setSettings((current) => ({ ...current, compact }));
    if (appWindow) {
      await appWindow.setSize(new LogicalSize(compact ? 228 : 380, compact ? 92 : 560));
    }
  };

  const openPanel = (view: PanelView) => {
    setPanelView(view);
    setSettingsOpen(true);
  };

  const handleAutostartChange = async (enabled: boolean) => {
    if (enabled) await enable();
    else await disable();
    setAutostart(enabled);
  };

  const handleAlwaysOnTopChange = async (enabled: boolean) => {
    await appWindow?.setAlwaysOnTop(enabled);
    setAlwaysOnTop(enabled);
  };

  const handleCopyCommand = async () => {
    await navigator.clipboard.writeText("codex --version\ncodex app-server --help");
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1_500);
  };

  const handleClearHistory = () => {
    setUsageHistory([]);
    try {
      localStorage.removeItem(USAGE_HISTORY_STORAGE_KEY);
    } catch {
      // In-memory history is still cleared if browser storage is unavailable.
    }
  };

  const handleExportSettingsBackup = async (): Promise<boolean> => {
    const backup = createSettingsBackup(settings, usageHistory, loadFavoritePetSlugs());
    return exportPortabilityText(
      "settings-backup",
      translate(language, "settingsBackupSaveTitle"),
      "codex-companion-settings-backup.json",
      `${JSON.stringify(backup, null, 2)}\n`,
    );
  };

  const handleChooseSettingsBackup = async (): Promise<SettingsBackupPreview | null> => {
    const raw = await chooseSettingsBackup(translate(language, "settingsRestoreChooseTitle"));
    return raw ? parseSettingsBackup(raw, DEFAULT_SETTINGS) : null;
  };

  const handleRestoreSettingsBackup = (preview: SettingsBackupPreview) => {
    const { backup } = preview;
    setSettings(backup.settings);
    setUsageHistory(backup.usageHistory);
    try {
      localStorage.setItem(USAGE_HISTORY_STORAGE_KEY, JSON.stringify(backup.usageHistory));
      localStorage.setItem(FAVORITE_PETS_STORAGE_KEY, JSON.stringify(backup.favoritePetSlugs));
    } catch {
      // The restored values stay available in this session if persistent storage is unavailable.
    }
  };

  const handleExportUsageHistory = async (format: "csv" | "json"): Promise<boolean> => {
    const isCsv = format === "csv";
    return exportPortabilityText(
      isCsv ? "usage-csv" : "usage-json",
      translate(language, isCsv ? "usageExportCsvTitle" : "usageExportJsonTitle"),
      `codex-companion-usage-history.${format}`,
      isCsv ? createUsageHistoryCsv(usageHistory) : createUsageHistoryJson(usageHistory),
    );
  };

  const handleExportDiagnostics = async (): Promise<boolean> => {
    const appVersion = await getCurrentAppVersion();
    const content = createDiagnosticsReport({
      appVersion,
      generatedAt: Date.now(),
      runtime: isTauriRuntime() ? "desktop" : "browser",
      connectionStatus: status,
      lastErrorCode: error?.code ?? null,
      lastFetchedAt: snapshot?.fetchedAt ?? null,
      limitCount: limits.length,
      settings,
      history: usageHistory,
      favoritePetSlugs: loadFavoritePetSlugs(),
      updateState,
    });
    return exportPortabilityText(
      "diagnostics",
      translate(language, "diagnosticsSaveTitle"),
      "codex-companion-diagnostics.json",
      content,
    );
  };

  const handleReviewUpdate = () => {
    setSettingsOpen(false);
    setUpdatePromptOpen(true);
  };

  const handleInstallUpdate = async () => {
    setUpdateState((current) => ({
      ...current,
      status: "downloading",
      progress: { downloadedBytes: 0, totalBytes: null, percent: null },
      error: null,
    }));
    try {
      await installPendingAppUpdate((progress, phase) => {
        setUpdateState((current) => ({
          ...current,
          status: phase,
          progress,
          error: null,
        }));
      });
    } catch {
      setUpdateState((current) => ({
        ...current,
        status: "error",
        progress: null,
        error: translate(language, "updateInstallFailed"),
      }));
    }
  };

  const hideWindow = () => void appWindow?.hide();
  const formattedTime = snapshot
    ? new Intl.DateTimeFormat(language, { hour: "2-digit", minute: "2-digit" }).format(snapshot.fetchedAt)
    : "—";
  const nextRefreshLabel = nextRefreshAt
    ? nextRefreshAt <= now
      ? translate(language, "justNow")
      : formatCountdown(nextRefreshAt / 1_000, now, language)
    : null;
  const planName = formatPlanName(snapshot?.account?.planType) || translate(language, "planUnknown");

  if (settings.compact && status === "ready" && compactLimit) {
    const percent = settings.metric === "remaining" ? compactLimit.remainingPercent : compactLimit.usedPercent;
    const severity = severityForRemaining(compactLimit.remainingPercent);
    return (
      <main className={`app-shell app-shell--compact compact-card compact-card--${severity}`}>
        <div className="compact-card__drag" data-tauri-drag-region onMouseDown={handleWindowDrag}>
          <BrandMark small />
          <div className="compact-card__copy">
            <span>{compactLimit.label}</span>
            <strong>{percent}%</strong>
          </div>
        </div>
        <button className="icon-button icon-button--compact" type="button" onClick={() => void handleCompactToggle()} aria-label={translate(language, "compact")}>
          <ChevronsUpDown size={16} aria-hidden="true" />
        </button>
      </main>
    );
  }

  return (
    <main className="app-shell">
      <section className="panel-card">
        <header className="titlebar" data-tauri-drag-region onMouseDown={handleWindowDrag}>
          <div className="titlebar__brand" data-tauri-drag-region>
            <BrandMark />
            <div data-tauri-drag-region>
              <h1 data-tauri-drag-region>{translate(language, "appName")}</h1>
              <span className={`connection-status connection-status--${status === "ready" || status === "empty" ? "online" : "offline"}`}>
                <i aria-hidden="true" />
                {translate(language, status === "ready" ? "connected" : status === "empty" ? "connectedNoUsage" : "disconnected")}
              </span>
            </div>
          </div>
          <div className="titlebar__actions">
            <button className="icon-button" type="button" onClick={() => void handleCompactToggle()} aria-label={translate(language, "compact")} disabled={status !== "ready" || limits.length === 0}>
              <ChevronsDownUp size={17} aria-hidden="true" />
            </button>
            <button className="icon-button" type="button" onClick={() => openPanel("community")} aria-label={translate(language, "changePet")}>
              <PawPrint size={17} aria-hidden="true" />
            </button>
            <button className="icon-button" type="button" onClick={() => openPanel("settings")} aria-label={translate(language, "settings")}>
              <Settings size={17} aria-hidden="true" />
            </button>
            <button className="icon-button" type="button" onClick={hideWindow} aria-label={translate(language, "hide")}>
              <X size={18} aria-hidden="true" />
            </button>
          </div>
        </header>

        <div className="panel-content">
          <AppUpdateBanner language={language} state={updateState} onReview={handleReviewUpdate} />
          {status === "loading" && <LoadingPanel language={language} />}

          {(status === "unauthenticated" || status === "login-pending") && (
            <StatePanel
              icon={LogIn}
              title={translate(language, "loginTitle")}
              body={translate(language, "loginBody")}
              actionLabel={translate(language, status === "login-pending" ? "loginWaiting" : "loginAction")}
              onAction={() => void handleLogin()}
              busy={loginBusy || status === "login-pending"}
            />
          )}

          {status === "error" && error?.code === "CLI_NOT_FOUND" && (
            <StatePanel
              icon={TerminalSquare}
              title={translate(language, "cliMissingTitle")}
              body={translate(language, "cliMissingBody")}
              actionLabel={translate(language, "retry")}
              onAction={() => void handleReconnect()}
              busy={refreshing}
              secondaryLabel={translate(language, copied ? "copied" : "copyCommand")}
              onSecondary={() => void handleCopyCommand()}
            />
          )}

          {status === "error" && error?.code !== "CLI_NOT_FOUND" && (
            <StatePanel
              icon={AlertCircle}
              title={translate(language, "errorTitle")}
              body={error?.message || translate(language, "errorBody")}
              actionLabel={translate(language, "reconnect")}
              onAction={() => void handleReconnect()}
              busy={refreshing}
            />
          )}

          {(status === "ready" || status === "empty") && snapshot && (
            <>
              {stale && error && (
                <div className="stale-data-banner" role="status">
                  <AlertCircle size={15} aria-hidden="true" />
                  <span>{translate(language, "staleData", { message: error.message })}</span>
                </div>
              )}
              <section className="account-card" aria-label={translate(language, "account")}>
                <div>
                  <span className="account-card__eyebrow">{translate(language, "account")}</span>
                  <strong>{maskEmail(snapshot.account?.email) || planName}</strong>
                </div>
                <span className="plan-badge">{planName}</span>
              </section>

              <button className="pet-home-entry" type="button" onClick={() => openPanel("community")}>
                <span className="pet-home-entry__icon" aria-hidden="true"><PawPrint size={17} /></span>
                <span className="pet-home-entry__copy">
                  <strong>{translate(language, "changePet")}</strong>
                  <small>{translate(language, "changePetHint")}</small>
                </span>
                <ChevronRight size={17} aria-hidden="true" />
              </button>

              {settings.lowUsageAlerts && lowestLimit && lowestLimit.remainingPercent <= 20 && (
                <section className="low-usage-banner low-usage-banner--danger" role="alert">
                  <AlertCircle className="low-usage-banner__icon" size={17} aria-hidden="true" />
                  <div className="low-usage-banner__copy">
                    <strong>{translate(language, "lowUsageWarning", { label: lowestLimit.label, percent: lowestLimit.remainingPercent })}</strong>
                    <small>{translate(language, "lowUsageHint")}</small>
                  </div>
                </section>
              )}

              {limits.length > 0 ? (
                <section className="limits-list" aria-live="polite">
                  {limits.map((limit) => (
                    <LimitCard
                      key={limit.id}
                      limit={limit}
                      language={language}
                      metric={settings.metric}
                      now={now}
                    />
                  ))}
                </section>
              ) : (
                <StatePanel
                  icon={AlertCircle}
                  title={translate(language, "noLimitsTitle")}
                  body={snapshot.rateLimitsError || translate(language, "noLimitsBody")}
                  actionLabel={translate(language, "retry")}
                  onAction={() => void refresh()}
                  busy={refreshing}
                />
              )}

              <UsageInsights
                language={language}
                rateLimits={snapshot.rateLimits}
                rateLimitsError={snapshot.rateLimitsError}
                limits={limits}
                history={usageHistory}
                historyEnabled={settings.usageHistoryEnabled}
                historyDays={settings.usageHistoryDays}
                now={now}
              />
            </>
          )}
        </div>

        <footer className="panel-footer">
          <div className="panel-footer__copy">
            <span>{translate(language, "lastUpdated", { time: formattedTime })}</span>
            {nextRefreshLabel && <small>{translate(language, "nextRefresh", { time: nextRefreshLabel })}</small>}
          </div>
          <button className="refresh-button" type="button" onClick={() => void refresh()} disabled={refreshing || status === "loading"}>
            {refreshing ? <LoaderCircle className="spin" size={15} aria-hidden="true" /> : <RefreshCw size={15} aria-hidden="true" />}
            {translate(language, refreshing ? "refreshing" : "refresh")}
          </button>
        </footer>
      </section>

      {settingsOpen && (
        <SettingsPanel
          settings={settings}
          initialView={panelView}
          autostart={autostart}
          alwaysOnTop={alwaysOnTop}
          historySampleCount={historySampleCount}
          updateState={updateState}
          onChange={setSettings}
          onAutostartChange={handleAutostartChange}
          onAlwaysOnTopChange={handleAlwaysOnTopChange}
          onClearHistory={handleClearHistory}
          onExportSettingsBackup={handleExportSettingsBackup}
          onChooseSettingsBackup={handleChooseSettingsBackup}
          onRestoreSettingsBackup={handleRestoreSettingsBackup}
          onExportUsageHistory={handleExportUsageHistory}
          onExportDiagnostics={handleExportDiagnostics}
          onCheckForUpdates={() => void checkUpdates(false)}
          onReviewUpdate={handleReviewUpdate}
          onClose={() => setSettingsOpen(false)}
        />
      )}
      {updatePromptOpen && (
        <AppUpdatePrompt
          language={language}
          state={updateState}
          onInstall={() => void handleInstallUpdate()}
          onClose={() => setUpdatePromptOpen(false)}
        />
      )}
    </main>
  );
}
