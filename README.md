# SmartWA — Smart Focus & Meeting Radar for WhatsApp Web

A 100% local, zero-dependency Chrome Extension (Manifest V3) that makes WhatsApp Web work for deep focus. No accounts, no servers, no API keys — everything runs privately in your browser.

## What SmartWA Fixes

- **Spotlight Command Palette (`Alt+K` / `⌘`)** — Jump instantly to any VIP chat, upcoming meeting, focus sprint, digest, snooze, quick-reply snippet, or create a task without touching the mouse.
- **Custom Sounds & Your Own Music (`.mp3`/`.wav`/`.ogg`/`.m4a`)** — Replaces WhatsApp's single "pop" sound with distinct built-in Web Audio chimes **or your own uploaded music clips** (stored locally in IndexedDB, max 5 MB each, configurable `3s`/`6s`/`10s`/`15s`/`Full` clip length with smooth fade-out). Assign them to any chat, group, or alert category.
- **Focus Mode (`Alt+Shift+F`), Timed Sprints & Auto Work-Hours Schedule** — Silences regular chatter while letting **VIPs**, **Urgent keywords**, and **Meetings** break through. Start `25m`/`45m`/`60m`/`90m` Focus Sprints, track daily Focus stats, schedule automatic daytime or overnight Focus windows (respecting manual overrides), and get a **Held During Focus** recap when you finish.
- **Action Tasks & Right-Click Save** — Highlight any text inside WhatsApp Web and right-click → **SmartWA: Save selection as Task**, or click **`+ Task`** on Urgent/Question/AI items inside Digest and Needs Reply. Optional due-time alarms keep you on track.
- **Safe Scheduled Drafts** — Queue a message for a future time. When it's due, SmartWA chimes, notifies, and 1-click opens that chat and prefills the compose box ready for you to press Enter.
- **1-Click Add to Calendar** — Inline **`📅 Add to Calendar`** buttons directly on detected WhatsApp meeting messages, plus the chat header, Live Meeting HUD, alert toasts, Catch-Up Digest, Command Palette, Popup, and Side Panel. Supports **Google Calendar**, **Outlook Web Calendar**, and **`.ics` download** (Apple/Windows/Desktop).
- **Automatic Meeting Radar & Live Countdown HUD** — Spots Google Meet, Zoom, Microsoft Teams, Webex, Jitsi, Whereby, and Calendly links plus time phrases (`"in 10 mins"`, `"at 4:30pm"`, `"tomorrow at 9am"`). Shows a live countdown bar right inside WhatsApp Web for meetings within the hour, plus persistent alerts with one-click **Join** and **Add to Calendar**.
- **1-Click Chat & Group Catch-Up Digest (+ Optional AI)** — Click **Digest** in any chat or group header to instantly surface **Meetings**, **Urgent items**, **Mentions**, **Unanswered Questions**, **Links**, and **Top Senders** — 100% offline. Optionally add a Gemini API key in **Tools → Digest & Optional AI** for AI bullet summaries and clickable reply chips.
- **Snooze & Follow-Up Tracker** — Snooze any open chat (`15m`, `30m`, `1h`, `3h`, `Tomorrow 9 AM`) and track messages in **Needs Reply** until you reply.
- **In-Chat Filter Bar & Header Controls** — Filter chats by `All`, `★ VIP`, `Meetings`, `Reply`, or `Snoozed`, toggle VIP/sound/notes right inside `#main header`, and type `/busy`, `/call`, `/join`, `/noted`, or `/later` for quick-reply snippets.
- **Privacy Blur (`Alt+Shift+B`)** — Blurs names, previews, avatars, and message bubbles until you hover over them.

## Install in 3 Steps

```bash
git clone https://github.com/najeebulhussan/smartwa.git
```

1. Open Chrome and go to `chrome://extensions`.
2. Turn on **Developer mode** (top-right toggle).
3. Click **Load unpacked** and select the `extension/` folder inside the cloned repo.

Open or reload **WhatsApp Web** (`https://web.whatsapp.com/`) and click the **SmartWA** toolbar icon (or **Radar** pill inside WhatsApp Web).

## Try It Right Away (Simulator)

1. Click the **SmartWA** toolbar icon → **Open Radar Side Panel**.
2. Go to the **Tools** tab → **Simulate Incoming Message**.
3. Click **Simulate Alert** to hear the custom meeting chime, see the desktop notification with **Join Meeting** / **Snooze 5m**, and watch the meeting appear on the **Radar** tab with a live countdown.

## Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `Alt+K` | Open SmartWA Command Palette (inside WhatsApp Web) |
| `Alt+Shift+F` | Toggle Focus Mode |
| `Alt+Shift+B` | Toggle Privacy Blur |

*(Customizable anytime at `chrome://extensions/shortcuts`.)*

## Run Tests

```bash
npm test
```

## Regenerate Icons

```bash
npm run icons
```
