# Changelog

All notable changes to **Refined WhatsApp** (formerly SmartWA) are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and [Semantic Versioning](https://semver.org/).

## [6.0.2] — 2027-01-01

### Fixed
- **Dedicated chat toolbar below `#main header` (`#smartwa-chat-actions`)** — Moved all chat controls into a slim, scrollable row directly beneath WhatsApp Web's native header so avatars, chat/group names, and native action icons are never squeezed or hidden.
- **Compact Sound popover button** — Replaced the wide native `<select>` dropdown with a sleek `🔔 Auto` / tone button opening a viewport-safe `position: fixed` popover with section headers and active checkmark.
- **Fixed light-mode & dark-mode pill contrast** — Added crisp light-mode colors for Timezone (`has-tz`, `is-night`), Voice Speed (`is-speed-boost`), VIP, CRM pill, and Timezone popover summary while preserving dark-mode glow.
- **Anchored fixed popovers** — Mounted popovers on `document.body` via `mountAnchoredPopover()` so they never get clipped by horizontal scrolling or the Chrome Side Panel edge.

## [6.0.1] — 2027-01-01

### Fixed
- **Filter bar scrolling & layout (`#smartwa-filter-bar`)** — Split the bar into a horizontally scrollable filter/folder pill row (with mouse-wheel-to-horizontal scrolling, click-and-drag support, fade edges, subtle hover scrollbar, and left/right chevron buttons) plus a pinned, always-visible second row for `Focus`, `Blur`, `Radar`, and `⌘ Alt+K`.
- **Theme-aware active filter pill colors** — Replaced hardcoded mint-green active background with `color-mix(in srgb, var(--smartwa-accent) ...)` so active pills match every color theme in both light and dark modes.
- **Stable folder pill DOM** — Cached folder pill signature in `syncFolderFilterPills` so the 15-second refresh tick no longer destroys and recreates folder buttons or resets scroll position.

## [6.0.0] — 2027-01-01

### Added (Power Productivity Bundle — Zero New Permissions!)
- **Recurring Standups & Unified "Today's Agenda" (`agenda.js`)** — Pin timezone-aware recurring weekday calls (e.g. Mon–Fri 10:00 AM Texas `America/Chicago`) with pre-meeting/start alarms that roll forward automatically, Live Meeting HUD & Popup visibility, Pause/Resume controls, and a chronological 24-hour **Today's Agenda** merging Meetings, Standups, Due Tasks, Waiting-on-Them, Scheduled Drafts, and Snoozes.
- **Voice Note Speed Booster (`1× / 1.5× / 2× / 2.5× / 3×`)** — Main-world `audio-suppressor.js` playback rate booster that works even on WhatsApp's detached audio objects, synced live with the **`⚡ 1×`** chat header pill, `Alt+K` Command Palette, and **Sounds → Audio Engine**.
- **One-Click "In a Call / Focus" Quick-Reply Bar** — Contextual bar above WhatsApp Web's compose box during Focus Mode or active/imminent calls with dynamic smart chips (`Back soon`, `After call`, `Propose time`) expanded with `{{name}}`, `{{focus_end}}`, `{{their_time}}`, and `{{my_time}}`.
- **Mini CRM Contact Tags (`Role`, `Company`)** — Editable inside the chat header **CRM & Note** popover and **Sounds → Contacts & VIP Rules**, displayed as `💼 Role · Company` pills in the pinned banner under the header, and searchable in the `Alt+K` Command Palette.

## [5.0.0] — 2027-01-01

### Added (Global Remote-Work & Follow-Up Bundle — Zero New Permissions!)
- **Smart Multi-Timezone Engine (`timezone.js`)** — Per-chat and per-folder default timezones (e.g. Texas `America/Chicago` vs. Pakistan `Asia/Karachi`), inline timezone detection (`CST/CDT`, `EST/EDT`, `MST/MDT`, `PST/PDT`, `PKT`, `GST`, `UK/BST`, `CET/CEST`, `IST` case-sensitive, `SGT`, `JST`, `AEST/AEDT`, `UTC/GMT`, plus `CT/ET/MT/PT` and city cues), automatic DST handling via `Intl.DateTimeFormat`, and cross-midnight date resolution.
- **Dual-Time Pills, Live Contact Clock & World Clock** — Meeting pills, HUD, Digest, Popup, and Radar show dual times (`4:00 PM CDT → 2:00 AM PKT`). Chat headers show the contact's live local time + day/night indicator with a 1-click **"Schedule Draft for their 9 AM"** shortcut. Side Panel Radar displays a live **World Clock** strip configurable in **Tools → Timezones & World Clock**.
- **"Waiting on Them" Auto-Canceling Follow-Up Nudges** — Mark outgoing messages via the new **`⏳ Wait`** header popover (`4h`, `24h`, `48h`, or `Their 9:00 AM`), right-click context menu (`Nudge if no reply in 24h`), **`Alt+K`**, or **Tasks → Waiting on Them**. Automatically cancels & notifies you when that chat replies before the timer fires. Added **`Waiting`** filter pill in WhatsApp Web.
- **Stealth Tab Mode (Boss Key) & VIP-Only Tab Counter** — Disguise browser tab title and favicon (`Workspace Notes`) when Privacy Blur is ON, and show only urgent/VIP/due counts in the tab title instead of noisy group counts.
- **Dynamic Smart Snippets** — Support `{{name}}`, `{{chat}}`, `{{their_time}}`, `{{my_time}}`, `{{their_now}}`, `{{my_now}}`, `{{date}}`, and `{{focus_end}}` in `/snippets` (including new default `/sync`), with live expanded previews in the popup and Command Palette.

## [4.0.0] — 2026-12-31

### Added (Power Suite — Zero New Permissions!)
- **Custom Chat Folders** — Telegram-style folder tabs (`Work`, `Clients`, or your own with emoji & color) right inside WhatsApp Web's filter bar. Assign chats via the new **`Folders`** chat header popover and mark any folder **Break through Focus Mode**.
- **Chat Any Phone Number Without Saving** — Open a direct WhatsApp chat from the **Popup**, **Side Panel → Tools**, or simply by typing any phone number into the **`Alt+K` Command Palette**.
- **Searchable Bookmarks Vault** — Right-click any selected message on WhatsApp Web → **Refined WhatsApp: Bookmark selection**; search, copy, or jump back to the chat from **Tasks → Bookmarks Vault**.
- **1-Click Chat Transcript Export (`.md`)** — Export visible chat messages cleanly to Markdown from inside **Catch-Up Digest** (`⬇ .md`) or the **`Alt+K` Command Palette**.
- **First-Run Quick-Start Card** — Compact, dismissible onboarding card on the Radar tab with a 1-click shortcut to the Simulator.

## [3.2.0] — 2026-12-31

### Added (Roadmap Complete)
- **Multi-Language Time & Meeting Parsing** — detects relative times, `today`/`tomorrow` hints, and clock formats across **English, Spanish, French, German, Portuguese, Urdu (script + Roman Urdu), and Arabic** (including Arabic-Indic `٠-٩` / Eastern `۰-۹` digits).
- **Expanded Meeting Platforms** — added **Cal.com**, **Discord / Discord Stage**, **Around**, **Zoom Gov**, **Google Calendar Appointments (`calendar.app.google`)**, **Slack Huddles**, and **Gather.town** (now 13+ platforms total).
- **Built-In & Shareable Sound Packs** — 4 curated synth packs (**Studio Default**, **Zen Minimal**, **Retro Synth**, **Executive Bell**) plus **Export / Import JSON** sound pack sharing with strict schema validation.
- **Custom Color Themes** — 5 live obsidian-glass accent themes (**Emerald**, **Ocean**, **Amethyst**, **Sunset**, **Rose**) synced instantaneously across Popup, Side Panel, and WhatsApp Web.

## [3.1.0] — 2026-12-30

### Changed (Chrome Web Store Publishing Compliance)
- **Minimal install-time permissions** — removed broad `"tabs"` permission (no *"Read your browsing history"* prompt) and moved `https://generativelanguage.googleapis.com/*` from `host_permissions` to `optional_host_permissions`, requested only if you explicitly save a Gemini API key.
- **Store-ready manifest metadata** — trademark-safe `"name": "Refined for WhatsApp Web"`, `"short_name": "Refined WA"`, 124-char description (under CWS's 132-char hard limit), explicit `"minimum_chrome_version": "116"`, `"homepage_url"`, and strict `"content_security_policy"`.

### Added
- **Hosted Privacy Policy** ([`docs/privacy.html`](https://najeebulhussan.github.io/refined-whatsapp/privacy.html)) with Chrome Web Store Limited Use disclosures and full permission justifications.
- **Automated CWS compliance checker** (`npm run cws:verify` / `scripts/verify-cws.js`) wired into GitHub Actions CI.
- **Chrome Web Store submission kit** (`CHROME_WEB_STORE.md`) and 24-bit RGB store graphics generator (`scripts/build-cws-assets.ps1` → `1280×800`, `440×280`, `1400×560`).

## [3.0.0] — 2026-12-29

### Added
- **Spotlight Command Palette (`Alt+K` / `⌘`)** — fuzzy-searchable launcher inside WhatsApp Web for actions, Focus Sprints, VIP chats, upcoming meetings, quick-reply snippets, and instant task creation.
- **1-Click Add to Calendar Everywhere** — inline **`📅 Add to Calendar`** and **`⏰ Remind`** buttons directly on detected WhatsApp meeting messages, plus the chat header, Live Meeting Countdown HUD, alert toasts, Catch-Up Digest, Command Palette, Popup, and Side Panel. Supports **Google Calendar**, **Outlook Web Calendar**, and RFC 5545 **`.ics` download**.
- **Focus Sprint Pomodoro Timer** — start `25m`, `45m`, `60m`, or `90m` timed Focus Mode sprints from the Popup, Side Panel, or Command Palette with a live countdown on WhatsApp Web's **Focus** pill.
- **Auto Focus Schedule (Work & Quiet Hours)** — schedule automatic Focus Mode windows across weekdays, supporting both daytime (`09:00–17:00`) and overnight (`22:00–08:00`) windows while respecting manual overrides.
- **Action Tasks Board & Right-Click Save** — highlight any text in WhatsApp Web and right-click → **SmartWA: Save selection as Task**, or promote Urgent/Question/AI items from Digest and Needs Reply with **`+ Task`**. Includes priority levels and optional due-time alarms.
- **Safe Scheduled Drafts** — queue drafts for a future time; when due, SmartWA chimes, notifies, and 1-click opens that chat and prefills the compose box ready for you to press Enter.
- **Today's Focus Stats** — 4-tile daily summary (`Focused`, `Blocked`, `Meetings`, `Done`) in the Radar tab.
- **Obsidian-Glass + Emerald UI Redesign** — unified dark obsidian aesthetic with frosted glass cards, inline SVG icon badges, segmented pill navigation, custom scrollbars, custom range slider, and styled audio dropzone.

### Fixed
- **Privacy Blur reliability** — upgraded selectors to resilient structural rules covering `#pane-side`, `#main header`, and message bubbles/media, added `<html>` attribute state persistence against React re-renders, optimistic instant toggle feedback, and kept SmartWA's own header controls sharp while blurred.

## [2.0.0] — 2026-12-29

### Added
- **Custom Music & Ringtone Uploader** — upload `.mp3`, `.wav`, `.ogg`, or `.m4a` clips (max 5 MB) stored locally in IndexedDB with configurable playback length (`3s`/`6s`/`10s`/`15s`/`Full`), smooth fade-out, Play/Stop previews, and automatic reference cleanup on delete.
- **1-Click Chat & Group Catch-Up Digest** — 100% offline analyzer summarizing Meetings, Urgent items, Mentions, Unanswered Questions, Shared Links, and Most Active senders in any open chat or group.
- **Optional BYOK Gemini AI Summary** — add your own Gemini API key to unlock AI bullet takeaways, action items, and clickable reply chips inside Digest.
- **Focus Session Vault ("Held During Focus")** — records messages suppressed during Focus Mode and displays a recap notification & list when Focus Mode turns off.
- **Live Meeting Countdown HUD** — pulsing compact bar inside WhatsApp Web for meetings starting within 60 minutes.

## [1.0.0] — 2026-12-29

### Added
- Initial Chrome Extension (Manifest V3) release with custom synthesized Web Audio chimes (`VIP`, `Urgent`, `Meeting`, `Soft`, `Radar`, `Silent`), MAIN-world notification pop suppressor, Focus Mode (`Alt+Shift+F`), automatic meeting/link/time radar with pre-meeting & start alarms, Snooze & Needs Reply tracker, smart chat filter bar, active chat header controls (VIP, sound, snooze, notes), slash quick-reply snippets, Privacy Blur (`Alt+Shift+B`), JSON backup/restore, and built-in incoming message simulator.
