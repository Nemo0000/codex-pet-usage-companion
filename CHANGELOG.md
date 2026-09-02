# Changelog

All notable changes to Codex Usage Companion are documented here.

## [0.10.0] - 2026-09-02

### Added

- Added versioned settings backup and previewed restore for local settings, usage history, and pet favorites.
- Added local usage-trend export in CSV and JSON formats.
- Added a privacy-safe diagnostic report that excludes account identity, tokens, cookies, raw errors, full paths, pet names, and history records.
- Added bounded native import/export with UTF-8 validation and recoverable replacement so a failed write does not destroy an existing export.
- Added Japanese core interface coverage with browser-language detection, a settings selector, and safe English fallback for unsupported future copy.
- Localized the Petdex community gallery and Pet Workshop end to end in Japanese, including loading, empty, error, install, repair, import, export, template, and frame-QA states.

## [0.9.0] - 2026-08-31

- Added a row-by-row, frame-by-frame Pet Workshop inspector with playback, stepping, speed controls, and reduced-motion support.
- Added native spritesheet QA that reports structural validity, transparent frames, per-frame coverage, and edge-clipping risks.
- Added safe v1/v2 creator template ZIPs containing a transparent standard grid, starter pet.json, and an offline creator guide.
- Added unsaved-draft protection when switching pets, leaving the workshop, or closing the panel.
- Made pet browsing and Pet Workshop available even when the usage account is not connected.
- Made ZIP replacement recoverable so a failed export does not destroy an existing package.
- Added bilingual loading, warning, error, retry, keyboard, focus, disabled, and narrow-window states for the creator workflow.

## [0.8.1] - 2026-08-28

- Added automatic signed update checks shortly after launch and every six hours, with an opt-out setting and no telemetry.
- Added manual update checks in Settings and the tray menu, including current-version, up-to-date, available, and network-error states.
- Added an in-app release summary and user-confirmed download/install flow with progress feedback and cryptographic signature verification.
- Added a duplicate-safe Windows notification for newly discovered versions and an unobtrusive homepage update banner.
- Added release tooling that prepares the Windows installer, signature, and static `latest.json` manifest for GitHub Releases.

## [0.8.0] - 2026-08-26

- Added Pet Workshop with installed-pet selection, local spritesheet preview, and v1/v2 grid context.
- Added editable package metadata for display name, description, category, creator, license, source URL, version, and tags.
- Added client-side draft validation plus native desktop validation for HTTPS sources, metadata bounds, spritesheet integrity, and safe package IDs.
- Added save-and-install for local workshop metadata and ZIP export containing only pet.json and the validated spritesheet.
- Added English and Simplified Chinese workshop copy, privacy messaging, loading, empty, warning, error, disabled, and narrow-window states.
- Added 21 frontend tests and retained the existing Rust package safety test coverage.

## [0.7.0] - 2026-08-25

- Added a unified pet library with all, installed, and favorite views plus persistent local favorites.
- Added native ZIP and folder import for Codex v1/v2 pet packages with archive, path, metadata, image, and conflict validation.
- Added local-pet inventory, offline installed-pet browsing, package origin tracking, update detection, trusted-source repair, and atomic replacement.
- Added pet detail views for descriptions, creators, licenses, sources, versions, categories, and tags.
- Added bilingual import, repair, update, favorite, details, loading, empty, warning, and error states.
- Added a community contribution entry point and documented the local package metadata and privacy contract.

## [0.6.0] - 2026-08-24

- Added read-only reset-credit visibility with distinct available, zero, unsupported, and read-error states; the app never redeems or changes reset credits.
- Added privacy-safe local usage history with 24-hour and 7-day trend views, five-minute sampling, seven-day retention, strict stored-data validation, and a bounded local footprint.
- Added optional reset-completion notifications when a usage cycle advances or remaining quota clearly recovers, with duplicate-notification protection.
- Added Data & privacy settings for enabling history, choosing the chart range, enabling reset notifications, and clearing all local history.
- Added bilingual loading, empty, disabled, error, and privacy messaging plus an accessible native-SVG chart with responsive English and Simplified Chinese layouts.
- Added a bilingual README layout with direct download, release, CI, and documentation links.
- Added English and Simplified Chinese getting-started guides.
- Added transparent project-evidence guidance, a community-post draft, and GitHub issue forms for bug reports and feature requests.

## [0.5.0] - 2026-08-21

- Added configurable automatic usage refresh intervals: manual, 1 minute, 5 minutes, or 15 minutes.
- Added low-usage alerts when any rate-limit window falls to 20% remaining, with an in-panel warning and best-effort Windows system notification.
- Added clear connected-without-usage, stale-data, loading, unauthenticated, and error states without replacing known data with false zeros.
- Added refresh countdown context in the footer and guarded concurrent refresh requests from tray, timers, and manual actions.
- Added matching Simplified Chinese and English settings, status messages, and notification copy.

## [0.4.1] - 2026-08-20

- Completed the guided **Install and use** bridge with automatic app-window activation, menu fallback, Settings > Pets navigation, and stronger UI Automation pattern support.
- Added startup recovery when the official desktop process exists but its interactive window is not ready yet.
- Improved refresh, custom-pet matching, off-screen scrolling, selection invocation, and post-selection verification across English and Simplified Chinese labels.
- Kept the bridge visible and user-triggered, with a safe manual fallback when the official UI cannot be automated.

## [0.4.0] - 2026-08-20

- Added automatic Windows launch and visible Settings > Pets navigation for **Install and use** when the official desktop executable can be discovered.
- Added an optional ChatGPT/Codex executable path in Settings for installations outside the standard Windows locations.
- Added safe uninstall controls for locally installed Petdex packages with confirmation and installed-state refresh.
- Added explicit launch, navigation, loading, and manual-fallback messaging in English and Simplified Chinese.
- Kept the bridge limited to user-triggered visible UI Automation; official client files, cookies, and access tokens are not modified or stored.

## [0.3.3] - 2026-08-17

- Added a homepage **Change pet** entry that opens the Petdex community gallery directly.
- Removed the duplicate community-gallery launcher from Settings so pet browsing has one clear entry point.
- Added a compact, keyboard-focusable gallery CTA with English and Simplified Chinese labels.
- Renamed the public-facing product title to **Codex Pet & Usage Companion** and clarified the two core features.
- Added English product screenshots for the usage monitor and Petdex pet switcher.

## [0.3.2] - 2026-08-17

- Removed the redundant local companion-pet skin gallery and image import controls.
- Removed the legacy built-in official-pet list and standalone v2 spritesheet import panel.
- Kept the Petdex community gallery as the single pet entry point, including install-only and install-and-use flows.
- Migrated old settings safely by ignoring removed pet fields while preserving language, theme, metric, and compact mode.

## [0.3.1] - 2026-08-17

- Fixed automatic selection when the Codex pet overlay owns the process main-window handle by locating the real Pets settings window across all top-level app windows.
- Matched Select buttons to pet rows by visible coordinates, restored/focused the official window for explicit install-and-use actions, and verified the resulting Selected state.

## [0.3.0] - 2026-08-17

- Added a searchable, filterable Petdex community gallery with lazy sprite previews, attribution, pagination, and installed-state indicators.
- Added trusted-host downloads and validation for Petdex v1/v2 PNG and WebP packages before installation under `.codex/pets/<pet-id>`.
- Added separate **Install only** and **Install and use** actions, including clear partial-success fallback when official UI automation is unavailable.
- Added safe package replacement with conflict protection, temporary-directory cleanup, response-size limits, and a 15-minute manifest cache.
- Added post-click verification that the official Pets page reports the custom pet as selected.
- Added loading, retry, empty, network-error, package-error, and licensing/attribution states in English and Simplified Chinese.

## [0.2.2] - 2026-08-17

- Added Codex v2 custom-pet package import with strict `1536x2288` PNG/WebP validation.
- Added local installation under `.codex/pets`, official Pets-list refresh, and automatic custom-pet selection.
- Separated ordinary single-image panel skins from official animated pet packages to avoid invalid imports.
- Improved official pet card/button matching for English and Simplified Chinese interfaces.

## [0.2.1] - 2026-08-17

- Added an opt-in Windows UI Automation bridge for selecting an official ChatGPT pet.
- Added explicit unsupported/experimental warnings and safe fallback behavior.
- Kept the bridge limited to visible UI actions; no official client files, cookies, or access tokens are modified or stored.

## [0.2.0] - 2026-08-17

- Added a local pet skin gallery with five built-in original skins.
- Added local PNG, WebP, and JPEG skin import with size and type validation.
- Added pet visibility control and persisted skin selection.
- Added a handoff link to the official ChatGPT Pets settings.
- Kept official pet artwork outside the distribution and preserved the local-first privacy boundary.

## [0.1.1] - 2026-08-14

- Added a movable translucent floating panel.
- Improved tray-first behavior and window visibility controls.
- Improved compatibility with the official browser sign-in flow.
- Added safer local App Server probing and clearer unavailable-state handling.
- Added English and Simplified Chinese UI text for the current settings and usage states.

## [0.1.0] - 2026-08-14

- Initial Windows tray companion release.
- Added usage-window percentages and reset countdowns.
- Added compact and expanded panel modes.
- Added theme, autostart, language, and always-on-top settings.
- Added local-first privacy boundaries and MIT licensing.
