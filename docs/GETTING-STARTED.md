# Getting Started

This short guide covers the two main workflows in Codex Pet & Usage Companion: usage monitoring and community-pet switching.

## 1. Install and connect

1. Download the latest Windows x64 installer from [GitHub Releases](https://github.com/Nemo0000/codex-pet-usage-companion/releases).
2. Install for the current Windows user and launch the app.
3. Confirm that these commands work in PowerShell:

   ```powershell
   codex --version
   codex app-server --help
   ```

4. If the panel asks you to connect, choose **Sign in with ChatGPT** and complete the official browser flow.

The app uses the local Codex App Server. It does not read browser cookies or store access tokens.

## 2. Monitor usage

- The expanded panel shows each available rate-limit window, remaining percentage, and reset countdown.
- Open **Settings > Behavior** to choose manual, 1-minute, 5-minute, or 15-minute refresh.
- Keep **Low-usage alerts** enabled to show a warning below 20% and try a Windows notification.
- If a refresh fails, the last known values remain visible and are marked as potentially stale.
- The **Usage insights** section shows reset credits as read-only data and never offers a redeem action.
- Open **Settings > Data & privacy** to enable or disable local history, choose a 24-hour or 7-day chart, clear saved samples, and control reset-completion notifications.
- Open **Settings > App updates** to enable automatic checks or check manually. The tray menu also provides **Check for updates**.
- When a release is available, review its notes and confirm **Download and install**. The app verifies the release signature before starting the installer.

> v0.8.0 and earlier do not include the updater. Install v0.8.1 manually once; later signed releases can update from inside the app.

Local history samples successful refreshes at most every five minutes, retains at most seven days, excludes account and sign-in data, and never leaves this device. A missing reset-credit field remains unknown rather than being shown as zero.

## 3. Switch a community pet

1. Click **Change pet** on the home panel.
2. Search the Petdex gallery or filter by kind.
3. Choose **Install only** to write the package under `.codex/pets/<pet-id>`.
4. Choose **Install and use** to also try launching the official desktop app, opening **Settings > Pets**, and invoking the visible **Select** button.

If the official UI has changed or cannot be automated, the package remains installed and the app tells you where to select it manually.

## 4. Import and manage local pets

1. Open **Change pet**, then select the **Installed** tab.
2. Choose **Import ZIP** or **Import folder**. The package must contain one `pet.json` and its referenced PNG/WebP spritesheet.
3. Review the creator, license, source, version, and tags under **Details**. Missing metadata is shown as not declared rather than guessed.
4. Choose **Use** to switch to an installed pet. Use **Repair** only when the original local source is still available, or re-import the package from its new location.
5. Use the heart button to keep frequently used pets under **Favorites**.

Import runs locally and rejects oversized archives, unsafe paths, symlinks, duplicate entries, invalid HTTPS source metadata, incompatible sprite grids, and conflicting package IDs before replacing an existing package.

## 5. Create and share a pet package

1. Open **Change pet**, then select **Workshop**.
2. Choose an installed healthy pet as the starting point. Select any animation row and frame, or use playback and speed controls to inspect the detected v1/v2 sprite grid.
3. Review **Spritesheet QA**. Structural failures stop unsafe exports; transparent frames and edge-touching artwork are reported as warnings for manual review.
4. Edit the display name, description, creator, license, source page, package version, and tags. The pet ID and spritesheet stay unchanged.
5. Choose **Validate draft** to check metadata before exporting. A missing license is shown as a warning because redistribution rights should be explicit.
6. Choose **Save and install** to keep the edited metadata locally, or **Export ZIP** to create a shareable package containing only **pet.json** and the validated spritesheet.
7. To start new artwork, export a v1 or v2 **Creator template**. It contains a transparent standard grid, starter pet.json, and an offline guide, and is never installed automatically.

The workshop is local-only. It does not upload artwork, account information, or package metadata. Unsaved edits are protected when switching pets or leaving the workshop. The exported package must still be reviewed for copyright and license compliance before sharing.

## 6. Feedback and contributions

Please open an [Issue](https://github.com/Nemo0000/codex-pet-usage-companion/issues) with the app version, Windows version, Codex CLI version, expected behavior, and redacted error text. Pull requests for focused fixes, tests, documentation, and translations are welcome.

See the [contribution guide](../CONTRIBUTING.md) before submitting changes.
