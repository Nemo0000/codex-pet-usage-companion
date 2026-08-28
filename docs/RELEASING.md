# Release and signed updater guide

The desktop updater reads `latest.json` from the latest GitHub Release and accepts only packages signed by this project's updater key.

## One-time key setup

The updater public key is committed in `src-tauri/tauri.conf.json`. Keep the matching private key offline and backed up securely. Never commit, upload, print, or share it. Losing the private key means existing installations cannot trust future update packages without a manual migration release.

## Build a release

Set the local private-key path for the current PowerShell session, then run the release build:

```powershell
$env:TAURI_SIGNING_PRIVATE_KEY = "C:\secure\codex-pet-usage-companion.key"
npm run build:release
Remove-Item Env:TAURI_SIGNING_PRIVATE_KEY
```

Enter the signing-key password when prompted; press Enter for a passwordless development key. Optional release notes for the updater prompt can be supplied through `UPDATE_NOTES` before the build.

The command creates a versioned directory under `src-tauri/target/release/bundle/release/` containing:

- the Windows x64 installer;
- the detached updater signature;
- `latest.json`, which contains the release URL, signature, version, notes, and publication time.

## Publish

Create a GitHub Release whose tag exactly matches `v<package version>`. Upload all three generated files without renaming them and mark the release as latest. Verify that these public URLs resolve before announcing the release:

```text
https://github.com/Nemo0000/codex-pet-usage-companion/releases/latest/download/latest.json
https://github.com/Nemo0000/codex-pet-usage-companion/releases/download/v<version>/Codex.Pet.Usage.Companion_<version>_x64-setup.exe
```

The `.sig` asset is retained for independent verification and release traceability; the signature used by the app is also embedded in `latest.json`.
