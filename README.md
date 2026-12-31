<div align="center">

<img src="assets/banner.jpg" alt="Refined WhatsApp Chrome extension for WhatsApp Web — Stop missing meetings and VIP pings with custom MP3 alerts, Focus Mode, and 1-Click Calendar" width="100%" />

<br />

# Refined WhatsApp

### Turn WhatsApp Web into a distraction-free focus command center.

**Custom MP3 alerts · Focus Mode & Sprints · Auto Meeting Radar · 1-Click Calendar · `Alt+K` Command Palette · Local Catch-Up Digest**

*100% local. Zero dependencies. Zero servers. Zero ban risk.*

<br />

[![CI](https://github.com/najeebulhussan/refined-whatsapp/actions/workflows/ci.yml/badge.svg)](https://github.com/najeebulhussan/refined-whatsapp/actions/workflows/ci.yml)
[![Website](https://img.shields.io/badge/Website-Live-00d2a0)](https://najeebulhussan.github.io/refined-whatsapp/)
[![Latest Release](https://img.shields.io/github/v/release/najeebulhussan/refined-whatsapp?color=00a884&label=release)](https://github.com/najeebulhussan/refined-whatsapp/releases/latest)
[![License: MIT](https://img.shields.io/badge/License-MIT-38bdf8.svg)](LICENSE)
[![Chrome MV3](https://img.shields.io/badge/Chrome-Manifest%20V3-00d2a0)](extension/manifest.json)
[![Dependencies](https://img.shields.io/badge/dependencies-0-10b981)](package.json)
[![Privacy](https://img.shields.io/badge/privacy-100%25%20local-fbbf24)](SECURITY.md)

<br />

[**🌐 Website**](https://najeebulhussan.github.io/refined-whatsapp/) · [**⬇ Download v6.0.0**](https://github.com/najeebulhussan/refined-whatsapp/releases/latest) · [**Features**](#-everything-refined-whatsapp-gives-you) · [**60s Install**](#-install-in-60-seconds) · [**Privacy Policy**](https://najeebulhussan.github.io/refined-whatsapp/privacy.html) · [**CWS Kit**](CHROME_WEB_STORE.md)

</div>

---

## Why Refined WhatsApp Exists

Stock WhatsApp Web treats a meme in a 200-person group the exact same as your boss sending an urgent Zoom link. Same pop sound. Same clutter. Missed meetings. Buried follow-ups.

| Pain Point | Stock WhatsApp Web | With **Refined WhatsApp** |
| --- | --- | --- |
| **Same pop sound for everything** | Every message sounds identical | Distinct Web Audio chimes **or your own uploaded `.mp3`/`.wav`/`.ogg`/`.m4a` clips** per contact, group & category |
| **Missed meetings** | Links & times get buried in scroll | **Auto Meeting Radar**, pulsing **Live Countdown HUD**, persistent alarms & **1-Click Add to Calendar** |
| **Constant interruptions** | All-or-nothing mute | **Focus Mode**, Pomodoro Sprints & Auto Work-Hours Schedule — VIPs & emergencies break through, everything else waits in a **Focus Vault** |
| **100+ unread group messages** | Scroll forever to catch up | **1-Click Catch-Up Digest** extracts meetings, urgent items, mentions, unanswered questions & links — 100% offline *(+ optional Gemini AI)* |
| **Forgot to reply after reading** | Unread badge disappears forever | **Snooze any chat**, track **Needs Reply** automatically, highlight text → **Save as Task** & queue **Scheduled Drafts** |
| **Screen sharing anxiety** | Everyone sees your chats | **Privacy Blur (`Alt+Shift+B`)** blurs names, avatars, previews & media until you hover |

---

<div align="center">

<img src="assets/preview.jpg" alt="Refined WhatsApp dark-mode WhatsApp Web UI showing filter pills, Live Meeting Countdown HUD, inline Add to Calendar button, and Alt+K Command Palette" width="100%" />

*Refined WhatsApp running inside dark-mode WhatsApp Web — filter bar, Live Meeting Countdown HUD, inline `Add to Calendar`, and the `Alt+K` Command Palette.*

</div>

---

## ✨ Everything Refined WhatsApp Gives You

- **🔁 Recurring Standups & Unified "Today's Agenda"** — Pin weekday recurring calls in any timezone (e.g. Mon–Fri 10:00 AM Texas `America/Chicago` shown in PKT) with automatic pre-alerts, Live HUD countdowns, and a unified 24-hour **Today's Agenda** combining Meetings, Standups, Tasks, Waiting-on-Them, Drafts & Snoozes.
- **⚡ Voice Note Speed Booster (`1× / 1.5× / 2× / 2.5× / 3×`)** — Cycle playback speed right inside any chat header, Command Palette, or Audio Engine settings (works even on WhatsApp's detached audio players).
- **💬 One-Click "In a Call" Quick-Reply Bar & Mini CRM Tags** — Automatically surfaces smart reply chips above the compose box during Focus Mode or active calls, and pins `Role · Company` CRM pills alongside per-chat notes (searchable in `Alt+K`).
- **🌍 Smart Multi-Timezone Engine, Live Contact Clock & World Clock** — Assign timezones per chat or per folder (e.g. `Clients` → Texas `America/Chicago`, home → Pakistan `Asia/Karachi`), detect inline timezones (`CST/CDT`, `EST`, `PST`, `UK`, `GST`, `PKT`, `IST`, `UTC`) with automatic DST handling, see dual times on meeting pills/HUD/Radar (`4:00 PM CDT → 2:00 AM PKT`), check a contact's live day/night clock in the header with **"Schedule Draft for their 9 AM"**, and pin your key zones in the Side Panel **World Clock**.
- **⏳ "Waiting on Them" Auto-Canceling Follow-Up Nudges** — Mark any chat or right-click selection with a follow-up timer (`4h`, `24h`, `48h`, or `Their 9:00 AM`). If they reply before the timer fires, the nudge **auto-cancels**; otherwise, you get reminded.
- **🕵️ Stealth Tab Mode (Boss Key) & VIP-Only Tab Counter** — Disguise the WhatsApp Web tab title & favicon (`Workspace Notes`) when Privacy Blur is ON, or replace noisy `(147)` group counts with only your urgent/VIP priority count.
- **⌘ Spotlight Command Palette (`Alt+K`)** — Jump to VIP chats, open upcoming meetings, toggle Focus/Blur, run a Focus Sprint, trigger Catch-Up Digest, insert smart snippets, or create a task without touching the mouse.
- **🧩 Dynamic Smart Snippets** — Type `/sync` or your own `/trigger` with live variables: `{{name}}`, `{{their_time}}`, `{{my_time}}`, `{{their_now}}`, and `{{focus_end}}`.
- **🎵 Custom Music & Built-In Chimes** — Upload your own MP3, WAV, OGG, or M4A clips (stored locally in IndexedDB, max 5 MB, configurable `3s` / `6s` / `10s` / `15s` / `Full` duration with smooth fade-out) or use 5 crafted Web Audio tones. Voice notes and chat videos keep playing normally.
- **🎯 Focus Mode, Timed Sprints & Auto Schedule** — Silence noisy chatter while letting **VIPs**, **Urgent keywords**, and **Meetings** break through. Run `25m` / `45m` / `60m` / `90m` sprints, schedule daytime or overnight Focus windows (respects manual overrides), track **Today's Focus Stats**, and review every **Held During Focus** message once you finish.
- **📅 Auto Meeting Radar & 1-Click Add to Calendar** — Automatically detects Google Meet, Zoom, Microsoft Teams, Webex, Jitsi, Whereby & Calendly links plus time phrases (`"in 10 mins"`, `"at 4:30pm"`, `"tomorrow at 9am"`). Adds **`📅 Add to Calendar`** and **`⏰ Remind`** directly on WhatsApp message bubbles, the chat header, Live Meeting HUD, toasts, Digest, Command Palette, Popup & Side Panel — supporting **Google Calendar**, **Outlook Web**, and **`.ics` download**.
- **⚡ 1-Click Catch-Up Digest *(+ Optional BYOK Gemini AI)*** — Click **`Digest`** in any chat or group header to extract meetings, urgent messages, mentions, unanswered questions, shared links & top senders completely offline. Optionally paste your own Gemini API key in **Tools → Digest & Optional AI** for AI bullet summaries, action items & clickable reply chips.
- **✅ Action Tasks & Right-Click Save** — Highlight any text inside WhatsApp Web and right-click → **Refined WhatsApp: Save selection as Task**, or click **`+ Task`** on items inside Digest and Needs Reply. Add priorities & due-time reminders.
- **📨 Safe Scheduled Drafts** — Queue a message draft for a future time. When it's due, Refined WhatsApp chimes, notifies, and 1-click opens the chat and prefills the compose box so **you** stay in control and press Enter.
- **🗂 Custom Chat Folders, Snippets, Notes & Privacy Blur** — Group chats into Telegram-style folder tabs (`Work`, `Clients`, or custom emoji/color folders that can break through Focus Mode), pin per-chat context notes, type `/busy`, `/call`, `/join`, `/noted`, or `/later` for quick replies, and toggle hover-to-unblur **Privacy Blur** (`Alt+Shift+B`).
- **📞 Direct Chat (No Contact Save), Bookmarks Vault & Markdown Export** — Message any phone number without saving it (via Popup, Tools, or `Alt+K`), right-click to bookmark important messages into a searchable vault, and export chat transcripts to `.md` in 1 click.

---

## ⚡ Install in 60 Seconds

*Works on **Google Chrome, Brave, Microsoft Edge, Arc, Opera & Vivaldi**.*

### Option A — Download Release *(Easiest, no Git needed)*

1. Download **`refined-whatsapp-v6.0.0.zip`** from [**Releases**](https://github.com/najeebulhussan/refined-whatsapp/releases/latest) and unzip it.
2. Open Chrome and navigate to `chrome://extensions`.
3. Enable **Developer mode** (top-right toggle).
4. Click **Load unpacked** and select the unzipped folder (containing `manifest.json`).

### Option B — Clone for Developers

```bash
git clone https://github.com/najeebulhussan/refined-whatsapp.git
```

Then go to `chrome://extensions` → **Developer mode** → **Load unpacked** → select `refined-whatsapp/extension`.

---

## 🧪 1-Minute Test Drive (Built-In Simulator)

Want to hear the chimes, see the meeting HUD, and test notifications right away without waiting for a real message?

1. Click the **Refined WhatsApp** toolbar icon → **Open Radar Side Panel**.
2. Open **Tools → Simulate Incoming Message**.
3. Click **Simulate Alert** — hear the meeting arpeggio, see the notification with **Join Meeting** / **Snooze 5m**, and watch the live countdown appear on WhatsApp Web!

---

## ⌨️ Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `Alt+K` | Open Spotlight Command Palette *(inside WhatsApp Web)* |
| `Alt+Shift+F` | Toggle Focus Mode |
| `Alt+Shift+B` | Toggle Privacy Blur |

*(Customize shortcuts anytime at `chrome://extensions/shortcuts`.)*

---

## 🔒 Privacy & Zero Ban Risk

- **100% Local-First:** Zero servers, zero accounts, zero analytics, zero telemetry. Everything lives inside your browser's `chrome.storage.local` and `IndexedDB`.
- **Safe on WhatsApp Web:** No unofficial APIs, no automated bulk messaging, no headless scraping. Refined WhatsApp only enhances your own visible browser tab.
- **Optional AI Key:** The `generativelanguage.googleapis.com` host permission is dormant unless **you** explicitly add your own Gemini API key and click **✨ AI Summary**.
- Read the full [Privacy Policy](https://najeebulhussan.github.io/refined-whatsapp/privacy.html) and [Security Policy](SECURITY.md).

---

## 🏗 Architecture

Refined WhatsApp is built with **zero runtime dependencies and zero build step** — pure Manifest V3 JavaScript, HTML, and CSS.

```mermaid
flowchart LR
  WA["WhatsApp Web DOM"] --> CS["Content Script<br/>(Filter Bar · HUD · Digest · Alt+K)"]
  WA -. "MAIN world" .-> AS["Audio Suppressor<br/>(Mutes default pop)"]
  CS <--> SW["Service Worker<br/>(Rules · Alarms · Notifications)"]
  SW --> OA["Offscreen Audio<br/>(Web Audio + Custom MP3)"]
  OA <--> IDB[("IndexedDB<br/>SmartWAAudioDB")]
  SW <--> ST[("chrome.storage.local")]
  POP["Popup & Side Panel"] <--> ST
  POP <--> SW
  SW -. "Optional BYOK" .-> GEM["Gemini API"]
```

---

## 🗺 Roadmap

- [x] Custom Web Audio chimes & MAIN-world default pop suppressor
- [x] Uploadable custom MP3/WAV/OGG/M4A music clips (IndexedDB)
- [x] Focus Mode, Pomodoro Sprints, Auto Schedule & Focus Vault
- [x] Auto Meeting Radar, Live Countdown HUD & 1-Click Calendar (Google / Outlook / `.ics`)
- [x] 1-Click Local Catch-Up Digest + optional Gemini AI summary
- [x] Spotlight Command Palette (`Alt+K`), Action Tasks & Safe Scheduled Drafts
- [ ] Chrome Web Store publishing *(CWS package & submission kit ready in [`CHROME_WEB_STORE.md`](CHROME_WEB_STORE.md))*
- [x] Multi-language time parsing (`EN`, `ES`, `FR`, `DE`, `PT`, `UR` + Roman Urdu, `AR` + Arabic-Indic digits)
- [x] Shareable sound packs (JSON Export/Import + 4 built-in packs) & 5 custom color themes
- [x] More meeting platforms (Cal.com, Discord Stage, Around, Zoom Gov, Google Calendar, Slack Huddle, Gather)

Have an idea? [Open a feature request](https://github.com/najeebulhussan/refined-whatsapp/issues/new/choose)!

---

## ❓ Frequently Asked Questions

**How do I set a custom MP3 notification sound per contact or group on WhatsApp Web?**
Open the Refined WhatsApp Side Panel → **Sounds**, and upload any `.mp3`, `.wav`, `.ogg`, or `.m4a` clip (up to 5 MB). It stays locally in IndexedDB and appears inside every contact rule and the Sound dropdown right inside the WhatsApp Web chat header.

**Does muting WhatsApp Web's default pop sound also mute voice notes or videos?**
No. Only short/detached notification audio elements are suppressed — in-chat voice notes and video players continue to play normally.

**How does Privacy Blur work during screen sharing?**
Press `Alt+Shift+B` (or click **Blur**) to blur contact names, avatars, previews, header titles, and message bubbles/media. Hover over any single chat or message to temporarily unblur only that item.

**How does 1-Click Add to Calendar work?**
Any message with a Google Meet, Zoom, Teams, Webex, Jitsi, Whereby, or Calendly link — or a time phrase like `"in 10 mins"` or `"at 4:30pm"` — gets an inline **Add to Calendar** button. Switch between **Google Calendar**, **Outlook Web**, and **`.ics` download** in **Tools → Reminder Preferences**.

**Is Refined WhatsApp safe from WhatsApp bans?**
Yes. Zero unofficial APIs, zero automated bulk messaging, zero remote servers, and zero telemetry. Everything runs locally inside your visible WhatsApp Web tab.

**Which browsers are supported?**
Any Chromium browser supporting Manifest V3 extensions: **Chrome, Brave, Microsoft Edge, Arc, Opera, and Vivaldi**.

---

## 🛠 Development

```bash
npm test           # Run unit tests (built-in node:test, 0 deps)
npm run cws:verify # Run Chrome Web Store compliance & CSP checks
npm run icons      # Regenerate PNG extension icons
```

See [CONTRIBUTING.md](CONTRIBUTING.md) and [CHANGELOG.md](CHANGELOG.md) to get involved.

---

<div align="center">

If **Refined WhatsApp** saved you from missing a meeting or drowning in group notifications, **give it a ⭐ Star** — it helps more people discover it!

Released under the [MIT License](LICENSE) · Built by [@najeebulhussan](https://github.com/najeebulhussan)

<sub>Refined WhatsApp is an independent open-source project and is not affiliated with, endorsed by, or connected to WhatsApp LLC or Meta Platforms, Inc.</sub>

</div>
