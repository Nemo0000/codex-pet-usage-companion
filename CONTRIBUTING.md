# Contributing

Thank you for helping improve Codex Usage Companion.

1. Search existing issues before opening a new one.
2. Keep changes focused and avoid adding analytics or remote services.
3. Add or update tests for behavior changes.
4. Run `npm run check`, `npm test`, and `cargo test` before submitting a pull request.
5. Never commit authentication files, account exports, complete email addresses,
   browser data, `.env` files, or raw App Server responses from real accounts.

Bug reports should include the app version, operating system, Codex CLI version,
expected behavior, and redacted error text.

## Community contributions

Documentation fixes, translations, reproducible testing notes, Petdex compatibility
reports, and focused code changes are all welcome. Use the issue templates when
opening a bug or feature request, and explain the user workflow your change improves.

## Pet package contributions

The app can import a ZIP or folder containing `pet.json` and a referenced PNG or
WebP spritesheet. A package must declare `id`, `displayName`, `spritesheetPath`,
and a compatible `spriteVersionNumber` when using the v2 8x11 grid. Keep both
files inside one package root and never include credentials, account exports,
browser data, executables, symlinks, or unrelated files.

Creators are encouraged to add `description`, `author` or `submittedBy`,
`license`, an HTTPS `sourceUrl`, `packageVersion`, `kind`, and short `tags`.
Only submit artwork you created or have permission to redistribute, and state
fan-art or non-commercial restrictions clearly. For public discovery, submit the
validated package to Petdex and link its source page in your issue or pull request.
