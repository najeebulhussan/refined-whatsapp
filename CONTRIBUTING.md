# Contributing to Refined WhatsApp

Thanks for checking out **Refined WhatsApp**! Contributions of all sizes — bug reports, feature ideas, UI tweaks, new meeting-link parsers, and docs — are warmly welcome.

## Local Development (Zero Build Step!)

Refined WhatsApp uses **plain JavaScript, HTML, and CSS** — no bundler, no `node_modules`, no compile step.

1. Fork and clone the repository:
   ```bash
   git clone https://github.com/najeebulhussan/refined-whatsapp.git
   cd refined-whatsapp
   ```
2. Open Chrome and go to `chrome://extensions`.
3. Enable **Developer mode** and click **Load unpacked** → select the `extension/` folder.
4. After editing any file:
   - For **Popup / Side Panel** changes: close and reopen them.
   - For **Content Script / Service Worker / Manifest** changes: click **↻ Reload** on Refined WhatsApp in `chrome://extensions`, then refresh WhatsApp Web.

## Testing & Verification

Run the unit test suite (uses Node's built-in `node:test` runner):

```bash
npm test
```

Also check syntax before opening a PR:

```bash
node --check extension/src/shared/parser.js
```

To test end-to-end notifications, custom sounds, meeting detection, Focus Mode, and the Meeting HUD without waiting for real messages, open **Refined WhatsApp → Side Panel → Tools → Simulate Incoming Message**.

## Architecture Rules

- **Zero runtime dependencies.** Keep everything pure browser + Web APIs.
- **Universal shared modules:** files in `extension/src/shared/` use an IIFE attaching to `globalThis.SmartWA` AND exporting via `module.exports` so they run in content scripts, service worker (`importScripts`), extension pages, and `node --test`.
- **Strict MV3 CSP:** never add inline `<script>` blocks or inline `on*` event attributes in HTML files.
- **Privacy first:** no telemetry, no remote tracking, no unofficial WhatsApp APIs.

## Good First Issues

- Add detection for more meeting/booking platforms (e.g., Discord Stage, Around, Cal.com, Zoom gov/eu domains)
- Support additional locales/languages for relative time parsing (`"en 10 min"`, `"dans 15 min"`, `"10 منٹ میں"`)
- Add custom keyboard shortcut presets and sound packs
- Improve WhatsApp Web light-theme contrast tweaks

## Submitting a PR

1. Create a feature branch (`git checkout -b feat/my-improvement`).
2. Keep changes focused and add unit tests in `tests/` for any new logic in `extension/src/shared/`.
3. Verify `npm test` passes and CI is green.
4. Open a Pull Request describing the problem and how to test it.
