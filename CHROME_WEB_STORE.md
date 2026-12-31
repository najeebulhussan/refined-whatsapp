# Chrome Web Store Submission Kit

Everything required to publish **Refined for WhatsApp Web** (`v6.0.0`) to the [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole) — ready to copy and paste.

## Upload Files

Run `powershell -ExecutionPolicy Bypass -File scripts/build-cws-assets.ps1` (if not already generated), then upload:

- **Extension Package:** `dist/refined-whatsapp-v6.0.0.zip` *(has `manifest.json` at zip root)*
- **Store Icon (`128×128`):** `extension/icons/icon128.png`
- **Screenshot 1 (`1280×800`, 24-bit PNG, no alpha):** `dist/store-assets/screenshot-1-hero-1280x800.png`
- **Screenshot 2 (`1280×800`, 24-bit PNG, no alpha):** `dist/store-assets/screenshot-2-ui-1280x800.png`
- **Small Promo Tile (`440×280`, 24-bit PNG, no alpha):** `dist/store-assets/promo-small-440x280.png`
- **Marquee Promo Tile (`1400×560`, 24-bit PNG, no alpha):** `dist/store-assets/promo-marquee-1400x560.png`

*(Note: After reloading on WhatsApp Web, you can also capture 1–2 live screenshots with real demo chats for even stronger conversion.)*

---

## Store Listing Tab

- **Name:** `Refined for WhatsApp Web`
- **Short Summary (126/132 chars):**
  `Smart timezone clocks, recurring standups, voice speed boost, waiting nudges, Focus Mode, MP3 alerts, 1-click calendar & blur.`
- **Category:** `Productivity` (or `Workflow & Planning`)
- **Language:** `English`
- **Homepage URL:** `https://najeebulhussan.github.io/refined-whatsapp/`
- **Support URL:** `https://github.com/najeebulhussan/refined-whatsapp/issues`
- **Privacy Policy URL:** `https://najeebulhussan.github.io/refined-whatsapp/privacy.html`

### Detailed Description (copy-paste)

```text
Turn WhatsApp Web into a distraction-free focus command center — 100% local, zero servers, zero tracking, zero ads.

Stock WhatsApp Web plays the exact same "pop" sound for noisy group chats and urgent client meeting links. Refined for WhatsApp Web fixes that without leaving your browser.

KEY FEATURES
• Custom Sounds & Uploadable MP3/WAV/OGG/M4A Ringtones — Replace WhatsApp's default notification pop with distinct built-in chimes or your own uploaded audio clips (stored locally in IndexedDB, up to 5 MB each, configurable clip length with smooth fade-out). Voice notes and chat videos keep playing normally.
• Focus Mode, Pomodoro Sprints & Auto Work-Hours Schedule — Silence distracting chatter while VIP contacts, urgent keywords, and meeting alerts break through. Run 25m/45m/60m/90m sprints, schedule daytime or overnight windows, and review messages held during focus afterward.
• Automatic Meeting Radar & 1-Click Calendar — Detects Google Meet, Zoom, Microsoft Teams, Webex, Jitsi, Whereby, and Calendly links plus time phrases ("in 10 mins", "at 4:30pm", "tomorrow at 9am"). Displays a live countdown HUD and adds 1-click Google Calendar, Outlook Web, and .ics download buttons right on meeting messages, chat headers, toasts, and the Side Panel.
• Spotlight Command Palette (Alt+K) — Jump instantly to VIP chats, meetings, Focus Sprints, Catch-Up Digest, snippets, or create a task from the keyboard.
• 1-Click Catch-Up Digest (+ Optional BYOK Gemini AI) — Summarize busy group chats 100% offline into Meetings, Urgent items, Mentions, Unanswered Questions, Shared Links, and Most Active senders. Optionally add your own Gemini API key (via optional host permission) for AI summaries and clickable reply chips.
• Action Tasks & Safe Scheduled Drafts — Right-click any text selection to save it as a task with optional due reminders. Queue drafts to remind and prefill the compose box when it's time to send.
• Privacy Blur (Alt+Shift+B) — Blur contact names, avatars, message previews, header titles, and message media during screen sharing. Hover any single row or message to unblur only that item.
• Chat Filter Bar, Contact Notes & Slash Quick Replies — Filter by All, VIP, Meetings, Reply, or Snoozed, pin context notes inside chats, and type /busy, /call, /join, /noted, or /later for instant replies.

PRIVACY & SAFETY
• 100% local-first: zero accounts, zero telemetry, zero remote servers.
• Uses no unofficial WhatsApp APIs — operates purely on your visible browser tab.
• Minimal permissions: no broad "tabs" permission; optional AI host permission is requested only if you explicitly enter your own Gemini API key.

Disclaimer: Refined for WhatsApp Web is an independent open-source project and is not affiliated with, endorsed by, or connected to WhatsApp LLC or Meta Platforms, Inc.
```

---

## Privacy Practices Tab

### Single-Purpose Statement
`Enhances WhatsApp Web productivity and focus locally in the browser with prioritized alerts, meeting/calendar detection, catch-up digests, tasks, snooze reminders, and privacy blur.`

### Permission Justifications

| Permission | Justification |
| --- | --- |
| `storage` | Stores user preferences, VIP/contact rules, urgency keywords, meetings, snoozes, tasks, scheduled drafts, notes, and focus statistics locally in `chrome.storage.local` (and ephemeral notification metadata in `chrome.storage.session`). |
| `alarms` | Schedules reliable pre-meeting reminders, meeting-start alerts, snooze reminders, task due alerts, Focus Sprint timers, work-hours schedule checks, and scheduled message draft reminders. |
| `notifications` | Displays desktop notifications with quick action buttons (`Join Meeting`, `Open Chat`, `Open & Prefill`, `Snooze`) for meetings, urgent/VIP messages, and reminders. |
| `offscreen` | Plays distinct synthesized Web Audio notification chimes and user-uploaded local audio clips (from IndexedDB) because MV3 service workers cannot access Web Audio / `HTMLAudioElement`. |
| `sidePanel` | Hosts the persistent Radar, Sounds, Tasks & Replies, and Tools dashboard beside WhatsApp Web. |
| `contextMenus` | Adds the right-click *"Save selection as Task"* menu item restricted strictly to `https://web.whatsapp.com/*`. |
| `host_permissions`: `https://web.whatsapp.com/*` | Injects the extension's local UI (filter bar, Meeting HUD, Digest, Command Palette, Privacy Blur), detects incoming meetings/urgency cues, and focuses/mutes the user's WhatsApp Web tab. |
| `optional_host_permissions`: `https://generativelanguage.googleapis.com/*` | Requested at runtime **only** if the user explicitly enters their own Google Gemini API key in *Tools → Digest & Optional AI*. Used solely to request chat summaries directly from Google's Gemini API. |

### Remote Code Certification
- **Are you using remote code?** → **`No`** (all scripts, HTML, and CSS are bundled inside the extension package; no remote scripts, `eval`, or `new Function`).

### Data Usage Certification
- Check **NONE** of the data collection boxes (no data is collected or transmitted to the developer).
- Certify all **Limited Use** disclosures:
  - Do not sell or transfer user data to third parties.
  - Do not use/transfer user data for unrelated purposes.
  - Do not use/transfer user data for creditworthiness/lending.
