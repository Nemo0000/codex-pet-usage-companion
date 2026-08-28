import { useEffect, useRef } from "react";
import { ArrowRight, Download, LoaderCircle, ShieldCheck, Sparkles, X } from "lucide-react";
import { translate } from "../i18n";
import type { AppUpdateState, Language } from "../types";

interface AppUpdateBannerProps {
  language: Language;
  state: AppUpdateState;
  onReview: () => void;
}

export function AppUpdateBanner({ language, state, onReview }: AppUpdateBannerProps) {
  if (!state.info || !["available", "downloading", "installing"].includes(state.status)) return null;
  const busy = state.status === "downloading" || state.status === "installing";
  const progress = state.progress?.percent;
  return (
    <section className="app-update-banner" aria-live="polite" aria-busy={busy}>
      <span className="app-update-banner__icon" aria-hidden="true">
        {busy ? <LoaderCircle className="spin" size={16} /> : <Sparkles size={16} />}
      </span>
      <span className="app-update-banner__copy">
        <strong>{translate(language, busy ? "updateApplying" : "updateAvailable", { version: state.info.version })}</strong>
        <small>
          {state.status === "downloading" && progress !== null && progress !== undefined
            ? translate(language, "updateDownloadedPercent", { percent: progress })
            : translate(language, state.status === "installing" ? "updateInstallingHint" : "updateAvailableHint")}
        </small>
      </span>
      {!busy && (
        <button className="app-update-banner__action" type="button" onClick={onReview}>
          {translate(language, "updateReview")}
          <ArrowRight size={14} aria-hidden="true" />
        </button>
      )}
    </section>
  );
}

interface AppUpdatePromptProps {
  language: Language;
  state: AppUpdateState;
  onInstall: () => void;
  onClose: () => void;
}

export function AppUpdatePrompt({ language, state, onInstall, onClose }: AppUpdatePromptProps) {
  const dialogRef = useRef<HTMLElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const busy = state.status === "downloading" || state.status === "installing";
  const progress = state.progress?.percent;

  useEffect(() => {
    closeRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) onClose();
      if (event.key !== "Tab") return;
      const focusable = Array.from(dialogRef.current?.querySelectorAll<HTMLElement>(
        "button:not(:disabled), a[href]",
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
  }, [busy, onClose]);

  if (!state.info) return null;
  return (
    <div className="update-prompt-overlay" role="dialog" aria-modal="true" aria-labelledby="update-prompt-title">
      <section ref={dialogRef} className="update-prompt">
        <header className="update-prompt__header">
          <span className="update-prompt__mark" aria-hidden="true"><Sparkles size={18} /></span>
          <div>
            <span>{translate(language, "updateReadyEyebrow")}</span>
            <h2 id="update-prompt-title">{translate(language, "updateReadyTitle", { version: state.info.version })}</h2>
          </div>
          <button ref={closeRef} className="icon-button" type="button" disabled={busy} onClick={onClose} aria-label={translate(language, "updateLater")}>
            <X size={18} aria-hidden="true" />
          </button>
        </header>

        <div className="update-prompt__body">
          <div className="update-version-route" aria-label={translate(language, "updateVersionRoute")}>
            <span>v{state.info.currentVersion}</span>
            <ArrowRight size={15} aria-hidden="true" />
            <strong>v{state.info.version}</strong>
          </div>
          {state.info.body && (
            <section className="update-release-notes" aria-label={translate(language, "updateReleaseNotes")}>
              <strong>{translate(language, "updateReleaseNotes")}</strong>
              <p>{state.info.body}</p>
            </section>
          )}
          <p className="update-security-note">
            <ShieldCheck size={15} aria-hidden="true" />
            <span>{translate(language, "updateSecurityHint")}</span>
          </p>
          {busy && (
            <div className="update-progress" aria-live="polite">
              <div className="update-progress__track" role="progressbar" aria-label={translate(language, "updateDownloadProgress")} aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress ?? undefined}>
                <span style={{ width: `${progress ?? 18}%` }} className={progress === null || progress === undefined ? "update-progress__bar update-progress__bar--indeterminate" : "update-progress__bar"} />
              </div>
              <span>
                {state.status === "installing"
                  ? translate(language, "updateInstalling")
                  : progress === null || progress === undefined
                    ? translate(language, "updateDownloading")
                    : translate(language, "updateDownloadedPercent", { percent: progress })}
              </span>
            </div>
          )}
          {state.status === "error" && state.error && <p className="settings-error" role="alert">{state.error}</p>}
        </div>

        <footer className="update-prompt__actions">
          <button className="secondary-button" type="button" disabled={busy} onClick={onClose}>
            {translate(language, "updateLater")}
          </button>
          <button className="primary-button" type="button" disabled={busy} onClick={onInstall}>
            {busy ? <LoaderCircle className="spin" size={15} aria-hidden="true" /> : <Download size={15} aria-hidden="true" />}
            {translate(language, busy ? "updateApplying" : "updateInstallNow", { version: state.info.version })}
          </button>
        </footer>
      </section>
    </div>
  );
}
