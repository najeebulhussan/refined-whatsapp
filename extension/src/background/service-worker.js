'use strict';

importScripts(
  '../shared/constants.js',
  '../shared/packs.js',
  '../shared/timezone.js',
  '../shared/parser.js',
  '../shared/rules.js',
  '../shared/storage.js',
  '../shared/schedule.js',
  '../shared/agenda.js'
);

const { Constants, Packs, Timezone, Parser, Rules, Storage, Schedule, Agenda } = globalThis.SmartWA;
const WHATSAPP_URL = 'https://web.whatsapp.com/*';
const ICON_PATH = chrome.runtime.getURL('icons/icon128.png');
const OFFSCREEN_URL = 'src/offscreen/offscreen.html';
const NOTIF_META_KEY = 'smartwa_notif_meta';

let offscreenCreatePromise = null;

// --- Notification metadata persistence (survives SW restarts) ---
async function getNotifMetaMap() {
  try {
    if (chrome.storage.session) {
      const res = await chrome.storage.session.get([NOTIF_META_KEY]);
      return res[NOTIF_META_KEY] || {};
    }
  } catch (_) {}
  const res = await chrome.storage.local.get([NOTIF_META_KEY]);
  return res[NOTIF_META_KEY] || {};
}

async function setNotifMeta(notifId, meta) {
  const map = await getNotifMetaMap();
  map[notifId] = meta;
  // Prune if oversized
  const keys = Object.keys(map);
  if (keys.length > 60) {
    keys.slice(0, keys.length - 60).forEach((k) => delete map[k]);
  }
  try {
    if (chrome.storage.session) {
      await chrome.storage.session.set({ [NOTIF_META_KEY]: map });
      return;
    }
  } catch (_) {}
  await chrome.storage.local.set({ [NOTIF_META_KEY]: map });
}

async function popNotifMeta(notifId) {
  const map = await getNotifMetaMap();
  const meta = map[notifId] || null;
  if (meta) {
    delete map[notifId];
    try {
      if (chrome.storage.session) {
        await chrome.storage.session.set({ [NOTIF_META_KEY]: map });
      } else {
        await chrome.storage.local.set({ [NOTIF_META_KEY]: map });
      }
    } catch (_) {}
  }
  return meta;
}

// --- Offscreen Web Audio helper ---
async function ensureOffscreenDocument() {
  if (offscreenCreatePromise) return offscreenCreatePromise;

  offscreenCreatePromise = (async () => {
    try {
      if (chrome.runtime.getContexts) {
        const existing = await chrome.runtime.getContexts({
          contextTypes: ['OFFSCREEN_DOCUMENT'],
          documentUrls: [chrome.runtime.getURL(OFFSCREEN_URL)]
        });
        if (existing.length > 0) return;
      }
      await chrome.offscreen.createDocument({
        url: OFFSCREEN_URL,
        reasons: ['AUDIO_PLAYBACK'],
        justification: 'Play distinct Refined WhatsApp notification chimes for WhatsApp Web priority alerts.'
      });
    } catch (err) {
      // Ignore error if another call already created the document
      const msg = String((err && err.message) || '');
      if (!/single offscreen|already exists/i.test(msg)) {
        console.warn('SmartWA offscreen error:', msg);
      }
    } finally {
      offscreenCreatePromise = null;
    }
  })();

  return offscreenCreatePromise;
}

async function playSound(sound, volume, maxDurationSec) {
  if (!sound || sound === 'silent') return;
  try {
    let resolvedMaxSec = maxDurationSec;
    let recipe = null;
    const all = await Storage.getAll();
    if (Constants.isCustomSound(sound) && resolvedMaxSec === undefined) {
      const trackId = Constants.getCustomSoundId(sound);
      const meta = all.customSounds.find((t) => t.id === trackId);
      resolvedMaxSec = meta && typeof meta.maxDurationSec === 'number'
        ? meta.maxDurationSec
        : (typeof all.settings.customSoundMaxSec === 'number' ? all.settings.customSoundMaxSec : 6);
    } else if (all.settings.customSynthRecipes && all.settings.customSynthRecipes[sound]) {
      recipe = all.settings.customSynthRecipes[sound];
    }
    await ensureOffscreenDocument();
    await chrome.runtime.sendMessage({
      type: 'OFFSCREEN_PLAY_SOUND',
      sound,
      volume: typeof volume === 'number' ? volume : 0.75,
      maxDurationSec: resolvedMaxSec,
      recipe
    });
  } catch (err) {
    console.warn('SmartWA playSound failed:', err);
  }
}

async function stopSound() {
  try {
    if (chrome.runtime.getContexts) {
      const existing = await chrome.runtime.getContexts({
        contextTypes: ['OFFSCREEN_DOCUMENT'],
        documentUrls: [chrome.runtime.getURL(OFFSCREEN_URL)]
      });
      if (existing.length === 0) return;
    }
    await chrome.runtime.sendMessage({ type: 'OFFSCREEN_STOP_SOUND' });
  } catch (_) {}
}

async function handleFocusTransition(prevFocusMode, nextFocusMode, { isManual = true } = {}) {
  const all = await Storage.getAll();
  const now = Date.now();

  if (!prevFocusMode && nextFocusMode) {
    await Storage.clearFocusHeld();
    await Storage.setFocusStartedAt(now);
    return;
  }

  if (prevFocusMode && !nextFocusMode) {
    // Accumulate focus minutes for today's stats
    if (all.focusStartedAt && all.focusStartedAt <= now) {
      const mins = Math.max(1, Math.round((now - all.focusStartedAt) / 60000));
      await Storage.incrementDailyStat('focusMinutes', mins);
    }
    await Storage.setFocusStartedAt(null);
    await Storage.setFocusTimerEnd(null);
    chrome.alarms.clear('focus-timer::end');

    // If manually turned off inside an active work schedule window, remember override
    if (isManual && all.settings.workSchedule && all.settings.workSchedule.enabled) {
      const win = Schedule.isWithinScheduleWindow(all.settings.workSchedule, new Date(now));
      if (win.active && win.windowKey) {
        await Storage.updateSettings({
          workSchedule: {
            ...all.settings.workSchedule,
            manualOverrideKey: win.windowKey
          }
        });
      }
    }

    const heldCount = all.focusHeld.length;
    if (heldCount > 0) {
      const msg = `${heldCount} message${heldCount === 1 ? '' : 's'} held while you focused — open Refined WhatsApp Radar to review.`;
      await showNotification({
        title: '🎯 Focus Session Complete',
        message: msg,
        buttons: [{ title: 'Open WhatsApp' }],
        meta: { kind: 'focus-recap' }
      });
      await broadcastToWhatsAppTabs({
        type: 'IN_PAGE_ALERT',
        category: 'work',
        title: 'Focus Session Complete',
        message: msg
      });
    }
  }
}

function parseJsonLoose(rawText) {
  if (!rawText) return null;
  const cleaned = String(rawText)
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  return JSON.parse(cleaned);
}

async function summarizeWithGemini({ chatName, messages }) {
  const settings = await Storage.getSettings();
  const apiKey = String(settings.geminiApiKey || '').trim();
  if (!apiKey) {
    return {
      ok: false,
      error: 'Add a Gemini API key in Tools → Digest & Optional AI to enable AI summaries.'
    };
  }
  if (chrome.permissions && chrome.permissions.contains) {
    const granted = await chrome.permissions.contains({
      origins: ['https://generativelanguage.googleapis.com/*']
    });
    if (!granted) {
      return {
        ok: false,
        error: 'Optional Gemini API access not granted. Open Tools → Digest & Optional AI and click Save to grant access.'
      };
    }
  }
  const model = String(settings.geminiModel || 'gemini-2.5-flash').trim() || 'gemini-2.5-flash';
  const recent = (Array.isArray(messages) ? messages : []).slice(-40);
  if (recent.length === 0) {
    return { ok: false, error: 'No visible messages to summarize in this chat.' };
  }

  let transcript = recent
    .map((m) => `${m.isOutgoing ? 'Me' : (m.sender || 'Other')}: ${String(m.text || '').replace(/\s+/g, ' ').trim()}`)
    .join('\n');
  if (transcript.length > 8000) {
    transcript = transcript.slice(transcript.length - 8000);
  }

  const prompt = [
    `Summarize this WhatsApp conversation ("${chatName || 'Chat'}") concisely for a busy user.`,
    'Return strict JSON with exactly these keys:',
    '{ "bullets": string[] (max 4 short bullets), "actionItems": string[] (max 4 concrete tasks/meetings), "suggestedReplies": string[] (3 short natural replies the user can send) }',
    '',
    'Transcript:',
    transcript
  ].join('\n');

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const resp = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.3,
        responseMimeType: 'application/json'
      }
    })
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    return { ok: false, error: `Gemini API error (${resp.status}): ${errText.slice(0, 140)}` };
  }

  const data = await resp.json();
  const raw =
    data &&
    data.candidates &&
    data.candidates[0] &&
    data.candidates[0].content &&
    data.candidates[0].content.parts &&
    data.candidates[0].content.parts[0] &&
    data.candidates[0].content.parts[0].text;

  if (!raw) {
    return { ok: false, error: 'Gemini returned an empty response.' };
  }

  const parsed = parseJsonLoose(raw);
  return {
    ok: true,
    summary: {
      bullets: Array.isArray(parsed.bullets) ? parsed.bullets.slice(0, 5) : [],
      actionItems: Array.isArray(parsed.actionItems) ? parsed.actionItems.slice(0, 5) : [],
      suggestedReplies: Array.isArray(parsed.suggestedReplies) ? parsed.suggestedReplies.slice(0, 4) : []
    }
  };
}

// --- WhatsApp tab helpers ---
async function getWhatsAppTabs() {
  try {
    return await chrome.tabs.query({ url: WHATSAPP_URL });
  } catch (_) {
    return [];
  }
}

async function broadcastToWhatsAppTabs(payload) {
  const tabs = await getWhatsAppTabs();
  for (const tab of tabs) {
    if (tab.id != null) {
      chrome.tabs.sendMessage(tab.id, payload).catch(() => {});
    }
  }
}

async function syncHardMuteTabs(hardMute) {
  const tabs = await getWhatsAppTabs();
  for (const tab of tabs) {
    if (tab.id != null) {
      chrome.tabs.update(tab.id, { muted: Boolean(hardMute) }).catch(() => {});
    }
  }
}

async function focusWhatsAppTab(chatName) {
  const tabs = await getWhatsAppTabs();
  if (tabs.length > 0) {
    const tab = tabs[0];
    await chrome.tabs.update(tab.id, { active: true });
    if (tab.windowId != null) {
      await chrome.windows.update(tab.windowId, { focused: true });
    }
    if (chatName) {
      setTimeout(() => {
        chrome.tabs.sendMessage(tab.id, { type: 'OPEN_CHAT', chatName }).catch(() => {});
      }, 250);
    }
    return { ok: true, tabId: tab.id };
  }
  const created = await chrome.tabs.create({ url: 'https://web.whatsapp.com/' });
  return { ok: true, tabId: created.id, created: true };
}

// --- Badge updates ---
async function updateBadge() {
  try {
    const all = await Storage.getAll();
    const now = Date.now();
    const soonWindow = now + 60 * 60 * 1000;

    const upcomingMeetings = all.meetings.filter(
      (m) => !m.dismissed && m.scheduledAt >= now - 5 * 60 * 1000 && m.scheduledAt <= soonWindow
    ).length;

    const highNeedsReply = all.needsReply.filter(
      (nr) => !nr.done && (nr.category === 'meeting' || nr.category === 'urgent' || nr.category === 'vip')
    ).length;

    const dueSnoozes = all.snoozes.filter((s) => !s.done && s.triggered).length;
    const dueTasks = all.tasks.filter((t) => !t.done && t.dueAt && t.dueAt <= now).length;
    const dueDrafts = all.scheduledMessages.filter((s) => !s.sent && s.triggered).length;
    const dueWaiting = (all.waitingOn || []).filter((w) => !w.resolved && w.triggered).length;
    const homeTz = all.settings && all.settings.homeTimezone ? all.settings.homeTimezone : null;
    const upcomingRecurring = Agenda
      ? (all.recurringMeetings || []).filter((r) => {
          if (!r || r.enabled === false) return false;
          const next = Agenda.computeNextOccurrence(r, now, homeTz);
          return next && next.scheduledAt >= now - 5 * 60 * 1000 && next.scheduledAt <= soonWindow;
        }).length
      : 0;

    const total = upcomingMeetings + upcomingRecurring + highNeedsReply + dueSnoozes + dueTasks + dueDrafts + dueWaiting;

    if (total > 0) {
      await chrome.action.setBadgeText({ text: String(total > 99 ? '99+' : total) });
      await chrome.action.setBadgeBackgroundColor({
        color: upcomingMeetings > 0 ? '#38bdf8' : dueDrafts > 0 ? '#00a884' : dueSnoozes > 0 ? '#f59e0b' : '#ef4444'
      });
    } else if (all.settings.focusMode) {
      await chrome.action.setBadgeText({ text: 'F' });
      await chrome.action.setBadgeBackgroundColor({ color: '#00a884' });
    } else {
      await chrome.action.setBadgeText({ text: '' });
    }
  } catch (err) {
    console.warn('SmartWA updateBadge error:', err);
  }
}

// --- Alarms scheduling & reconciliation ---
function scheduleMeetingAlarms(meeting, leadMinutes) {
  if (!meeting || meeting.dismissed) return;
  const now = Date.now();
  const lead = Number.isFinite(leadMinutes) ? leadMinutes : 5;
  const leadTime = meeting.scheduledAt - lead * 60 * 1000;

  chrome.alarms.clear(`meeting-lead::${meeting.id}`);
  chrome.alarms.clear(`meeting-start::${meeting.id}`);

  if (!meeting.remindedLead && leadTime > now + 1500) {
    chrome.alarms.create(`meeting-lead::${meeting.id}`, { when: leadTime });
  }
  if (!meeting.remindedStart && meeting.scheduledAt > now + 1500) {
    chrome.alarms.create(`meeting-start::${meeting.id}`, { when: meeting.scheduledAt });
  }
}

function scheduleSnoozeAlarm(snooze) {
  if (!snooze || snooze.done) return;
  chrome.alarms.clear(`snooze::${snooze.id}`);
  if (!snooze.triggered && snooze.wakeAt > Date.now() + 1000) {
    chrome.alarms.create(`snooze::${snooze.id}`, { when: snooze.wakeAt });
  }
}

function scheduleTaskAlarm(task) {
  if (!task || task.done) return;
  chrome.alarms.clear(`task::${task.id}`);
  if (!task.reminded && task.dueAt && task.dueAt > Date.now() + 1000) {
    chrome.alarms.create(`task::${task.id}`, { when: task.dueAt });
  }
}

function scheduleDraftAlarm(draft) {
  if (!draft || draft.sent) return;
  chrome.alarms.clear(`schedmsg::${draft.id}`);
  if (!draft.triggered && draft.sendAt && draft.sendAt > Date.now() + 1000) {
    chrome.alarms.create(`schedmsg::${draft.id}`, { when: draft.sendAt });
  }
}

function scheduleWaitingAlarm(item) {
  if (!item || item.resolved) return;
  chrome.alarms.clear(`waiting::${item.id}`);
  if (!item.triggered && item.dueAt && item.dueAt > Date.now() + 1000) {
    chrome.alarms.create(`waiting::${item.id}`, { when: item.dueAt });
  }
}

function scheduleRecurringAlarms(rec, leadMinutes, homeTimezone, baseNowMs = Date.now()) {
  if (!rec || !rec.id) return;
  chrome.alarms.clear(`rec-lead::${rec.id}`);
  chrome.alarms.clear(`rec-start::${rec.id}`);
  if (rec.enabled === false || !Agenda) return;

  const next = Agenda.computeNextOccurrence(rec, baseNowMs, homeTimezone || null);
  if (!next) return;
  const lead = Number.isFinite(leadMinutes) ? leadMinutes : 5;
  const now = Date.now();
  const leadTime = next.scheduledAt - lead * 60 * 1000;
  if (leadTime > now + 1500) {
    chrome.alarms.create(`rec-lead::${rec.id}`, { when: leadTime });
  }
  if (next.scheduledAt > now + 1500) {
    chrome.alarms.create(`rec-start::${rec.id}`, { when: next.scheduledAt });
  }
}

async function reconcileAlarms() {
  const all = await Storage.getAll();
  for (const m of all.meetings) {
    scheduleMeetingAlarms(m, all.settings.meetingLeadMinutes);
  }
  for (const r of all.recurringMeetings || []) {
    scheduleRecurringAlarms(r, all.settings.meetingLeadMinutes, all.settings.homeTimezone);
  }
  for (const s of all.snoozes) {
    scheduleSnoozeAlarm(s);
  }
  for (const t of all.tasks) {
    scheduleTaskAlarm(t);
  }
  for (const d of all.scheduledMessages) {
    scheduleDraftAlarm(d);
  }
  for (const w of all.waitingOn || []) {
    scheduleWaitingAlarm(w);
  }
  if (all.focusTimerEnd && all.focusTimerEnd > Date.now() + 1000) {
    chrome.alarms.create('focus-timer::end', { when: all.focusTimerEnd });
  }
  chrome.alarms.create('schedule-tick', { periodInMinutes: 1 });
}

function registerContextMenus() {
  if (!chrome.contextMenus) return;
  try {
    chrome.contextMenus.removeAll(() => {
      chrome.contextMenus.create({
        id: 'smartwa-save-task',
        title: 'Refined WhatsApp: Save selection as Task',
        contexts: ['selection'],
        documentUrlPatterns: ['https://web.whatsapp.com/*']
      });
      chrome.contextMenus.create({
        id: 'smartwa-bookmark',
        title: 'Refined WhatsApp: Bookmark selection',
        contexts: ['selection'],
        documentUrlPatterns: ['https://web.whatsapp.com/*']
      });
      chrome.contextMenus.create({
        id: 'smartwa-wait-24h',
        title: 'Refined WhatsApp: Nudge if no reply in 24h',
        contexts: ['selection'],
        documentUrlPatterns: ['https://web.whatsapp.com/*']
      });
    });
  } catch (err) {
    console.warn('SmartWA contextMenus setup failed:', err);
  }
}

async function prefillWhatsAppDraft(chatName, text) {
  const tabs = await getWhatsAppTabs();
  if (tabs.length > 0) {
    const tab = tabs[0];
    await chrome.tabs.update(tab.id, { active: true });
    if (tab.windowId != null) {
      await chrome.windows.update(tab.windowId, { focused: true });
    }
    setTimeout(() => {
      chrome.tabs.sendMessage(tab.id, {
        type: 'PREFILL_CHAT_DRAFT',
        chatName,
        text
      }).catch(() => {});
    }, 300);
    return { ok: true, tabId: tab.id };
  }
  const created = await chrome.tabs.create({ url: 'https://web.whatsapp.com/' });
  return { ok: true, tabId: created.id, created: true };
}

// --- Notification creation helper ---
async function showNotification({ id, title, message, buttons = [], requireInteraction = false, meta = {} }) {
  const notifId = id || Constants.makeId('notif');
  const options = {
    type: 'basic',
    iconUrl: ICON_PATH,
    title: title || 'Refined WhatsApp',
    message: message || '',
    priority: requireInteraction ? 2 : 1,
    requireInteraction: Boolean(requireInteraction)
  };
  if (buttons.length > 0) {
    options.buttons = buttons.slice(0, 2);
  }
  await setNotifMeta(notifId, meta);
  return new Promise((resolve) => {
    chrome.notifications.create(notifId, options, () => resolve(notifId));
  });
}

// --- Core incoming message pipeline ---
async function handleIncomingMessage(payload) {
  const sender = String((payload && payload.sender) || 'Unknown').trim();
  const text = String((payload && payload.text) || '').trim();
  const simulated = Boolean(payload && payload.simulated);
  if (!text) return { ok: false, error: 'Empty message text' };

  const all = await Storage.getAll();
  const now = Date.now();
  const decision = Rules.evaluateIncomingMessage({
    sender,
    text,
    nowMs: now,
    settings: all.settings,
    contacts: all.contacts,
    folders: all.folders
  });

  // Auto-cancel active "Waiting on Them" follow-up nudges when they reply
  if (!simulated) {
    const resolvedIds = await Storage.resolveWaitingOnBySender(sender);
    if (resolvedIds.length > 0) {
      for (const wid of resolvedIds) {
        chrome.alarms.clear(`waiting::${wid}`);
      }
      await broadcastToWhatsAppTabs({
        type: 'IN_PAGE_ALERT',
        category: 'work',
        title: `✅ ${sender} replied`,
        message: `${resolvedIds.length} follow-up nudge${resolvedIds.length === 1 ? '' : 's'} auto-canceled.`,
        chatName: sender
      });
    }
  }

  // Save meeting if detected (with deduplication)
  let savedMeeting = null;
  if (decision.parsed.isMeeting) {
    const existing = all.meetings.find((m) => {
      if (m.dismissed) return false;
      const sameSender = m.senderKey === decision.senderKey;
      const sameUrl = decision.parsed.meetingUrl && m.url === decision.parsed.meetingUrl;
      const closeInTime = Math.abs(m.createdAt - now) < 5 * 60 * 1000;
      return (sameUrl && closeInTime) || (sameSender && closeInTime && m.snippet === text.slice(0, 180));
    });

    if (existing) {
      savedMeeting = existing;
    } else {
      const scheduledAt = decision.parsed.timeInfo
        ? decision.parsed.timeInfo.scheduledAt
        : now + 5 * 60 * 1000;
      const platform = decision.parsed.platform || 'Meeting';
      savedMeeting = await Storage.addMeeting({
        title: `${platform} with ${sender}`,
        sender,
        url: decision.parsed.meetingUrl,
        platform: decision.parsed.platform,
        snippet: text.slice(0, 180),
        scheduledAt,
        timeLabel: decision.parsed.timeInfo
          ? decision.parsed.timeInfo.label
          : Parser.formatTimeLabel(scheduledAt),
        sourceTz: (decision.parsed.timeInfo && decision.parsed.timeInfo.sourceTz) || (decision.resolvedTimezone && decision.resolvedTimezone.timeZone) || '',
        dualLabel: (decision.parsed.timeInfo && decision.parsed.timeInfo.dualLabel) || '',
        manual: false
      });
      scheduleMeetingAlarms(savedMeeting, all.settings.meetingLeadMinutes);
      await Storage.incrementDailyStat('meetingsTracked', 1);
    }
  }

  // Upsert Needs Reply for important messages or questions
  if (
    decision.category === 'meeting' ||
    decision.category === 'urgent' ||
    decision.category === 'vip' ||
    decision.parsed.isQuestion
  ) {
    await Storage.upsertNeedsReply({
      chatName: sender,
      text,
      category: decision.category,
      timestamp: now
    });
  }

  // Log priority alerts (always log simulated messages)
  if (
    simulated ||
    decision.category === 'meeting' ||
    decision.category === 'urgent' ||
    decision.category === 'vip'
  ) {
    await Storage.addAlert({
      sender,
      text,
      category: decision.category,
      sound: decision.shouldPlaySound ? decision.sound : 'silent',
      meetingUrl: decision.parsed.meetingUrl,
      timestamp: now,
      simulated
    });
  }

  // Focus Session Vault: remember messages held while Focus Mode is ON
  if (decision.suppressedByFocus) {
    await Storage.addFocusHeld({
      sender,
      senderKey: decision.senderKey,
      text: text.slice(0, 200),
      category: decision.category,
      timestamp: now
    });
    await Storage.incrementDailyStat('blockedCount', 1);
  }

  // Play custom sound
  if (decision.shouldPlaySound) {
    await playSound(decision.sound, all.settings.volume);
  }

  // Desktop notification
  if (decision.shouldNotify) {
    const metaInfo = Constants.CATEGORY_META[decision.category] || Constants.CATEGORY_META.normal;
    const titlePrefix = simulated ? '[TEST] ' : '';
    const title = `${titlePrefix}${metaInfo.icon} ${metaInfo.label}: ${sender}`;
    const buttons = [];
    if (decision.parsed.meetingUrl) {
      buttons.push({ title: 'Join Meeting' });
      buttons.push({ title: 'Snooze 5m' });
    } else {
      buttons.push({ title: 'Open WhatsApp' });
      buttons.push({ title: 'Snooze 15m' });
    }
    await showNotification({
      title,
      message: text.slice(0, 160),
      buttons,
      requireInteraction: decision.category === 'meeting' || decision.category === 'urgent',
      meta: {
        kind: 'message',
        chatName: sender,
        meetingUrl: decision.parsed.meetingUrl,
        meetingId: savedMeeting ? savedMeeting.id : null
      }
    });
  }

  await updateBadge();

  return {
    ok: true,
    decision,
    meeting: savedMeeting
  };
}

// --- Lifecycle Listeners ---
chrome.runtime.onInstalled.addListener(async () => {
  await Storage.ensureDefaults();
  registerContextMenus();
  await reconcileAlarms();
  await updateBadge();
  const settings = await Storage.getSettings();
  if (settings.hardMuteTab) {
    await syncHardMuteTabs(true);
  }
});

chrome.runtime.onStartup.addListener(async () => {
  await Storage.ensureDefaults();
  await reconcileAlarms();
  await updateBadge();
  const settings = await Storage.getSettings();
  if (settings.hardMuteTab) {
    await syncHardMuteTabs(true);
  }
});

if (chrome.contextMenus && chrome.contextMenus.onClicked) {
  chrome.contextMenus.onClicked.addListener(async (info, tab) => {
    const isTask = info.menuItemId === 'smartwa-save-task';
    const isBookmark = info.menuItemId === 'smartwa-bookmark';
    const isWait = info.menuItemId === 'smartwa-wait-24h';
    if (!isTask && !isBookmark && !isWait) return;

    const selected = String(info.selectionText || '').trim();
    if (!selected) return;

    let chatName = '';
    if (tab && tab.id != null) {
      try {
        const res = await chrome.tabs.sendMessage(tab.id, { type: 'GET_ACTIVE_CHAT' });
        if (res && res.chatName) chatName = res.chatName;
      } catch (_) {}
    }

    if (isTask) {
      await Storage.addTask({
        title: selected.slice(0, 220),
        chatName,
        priority: 'normal'
      });
      await updateBadge();
      if (tab && tab.id != null) {
        chrome.tabs.sendMessage(tab.id, {
          type: 'IN_PAGE_ALERT',
          category: 'work',
          title: '✓ Saved to Refined WhatsApp Tasks',
          message: selected.slice(0, 120)
        }).catch(() => {});
      }
    } else if (isBookmark) {
      await Storage.addBookmark({ text: selected, chatName });
      if (tab && tab.id != null) {
        chrome.tabs.sendMessage(tab.id, {
          type: 'IN_PAGE_ALERT',
          category: 'vip',
          title: '📌 Saved to Bookmarks Vault',
          message: selected.slice(0, 120)
        }).catch(() => {});
      }
    } else if (isWait) {
      const entry = await Storage.addWaitingOn({
        chatName: chatName || 'Chat',
        note: selected.slice(0, 140),
        dueAt: Date.now() + 24 * 60 * 60 * 1000
      });
      scheduleWaitingAlarm(entry);
      await updateBadge();
      if (tab && tab.id != null) {
        chrome.tabs.sendMessage(tab.id, {
          type: 'IN_PAGE_ALERT',
          category: 'work',
          title: `⏳ Waiting on ${chatName || 'reply'}`,
          message: 'Will nudge you in 24h if they haven\'t replied (auto-cancels on reply).'
        }).catch(() => {});
      }
    }
  });
}

// --- Alarm Listener ---
chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (!alarm || !alarm.name) return;

  if (alarm.name === 'schedule-tick') {
    const all = await Storage.getAll();
    const sched = all.settings.workSchedule;
    const trans = Schedule.computeScheduleTransition({
      schedule: sched,
      nowDate: new Date(),
      currentFocusMode: Boolean(all.settings.focusMode)
    });
    if (trans.patchSchedule) {
      const nextSched = { ...sched, ...trans.patchSchedule };
      const patch = { workSchedule: nextSched };
      if (trans.shouldChange) patch.focusMode = trans.nextFocusMode;
      const prevFocus = Boolean(all.settings.focusMode);
      const next = await Storage.updateSettings(patch);
      if (trans.shouldChange) {
        await handleFocusTransition(prevFocus, next.focusMode, { isManual: false });
        await broadcastToWhatsAppTabs({ type: 'SETTINGS_UPDATED', settings: next });
        await broadcastToWhatsAppTabs({
          type: 'IN_PAGE_ALERT',
          category: next.focusMode ? 'work' : 'normal',
          title: next.focusMode ? 'Scheduled Focus ON' : 'Scheduled Focus OFF',
          message: next.focusMode
            ? `Auto work-hours window active (${sched.startTime}–${sched.endTime}).`
            : 'Auto work-hours window ended.'
        });
        await updateBadge();
      }
    }
    return;
  }

  const [kind, id] = alarm.name.split('::');
  if (!id) return;

  const all = await Storage.getAll();

  if (kind === 'focus-timer' && id === 'end') {
    await playSound(all.settings.vipSound || 'chime', all.settings.volume);
    const prevFocus = Boolean(all.settings.focusMode);
    await Storage.setFocusTimerEnd(null);
    const next = await Storage.updateSettings({ focusMode: false });
    await handleFocusTransition(prevFocus, false, { isManual: false });
    await broadcastToWhatsAppTabs({ type: 'SETTINGS_UPDATED', settings: next });
    await broadcastToWhatsAppTabs({
      type: 'IN_PAGE_ALERT',
      category: 'work',
      title: '🎯 Focus Sprint Complete!',
      message: 'Nice deep work! Check Radar for anything held during your sprint.'
    });
    await updateBadge();
    return;
  }

  if (kind === 'meeting-lead' || kind === 'meeting-start') {
    const meeting = all.meetings.find((m) => m.id === id);
    if (!meeting || meeting.dismissed) return;

    const isStart = kind === 'meeting-start';
    const title = isStart
      ? `📅 Starting NOW: ${meeting.title}`
      : `📅 Meeting in ${all.settings.meetingLeadMinutes}m: ${meeting.title}`;
    const body = meeting.snippet || (meeting.url ? `Click Join Meeting to open ${meeting.platform || 'call'}.` : `From ${meeting.sender}`);

    await playSound(all.settings.meetingSound || 'meeting', all.settings.volume);

    const buttons = [];
    if (meeting.url) {
      buttons.push({ title: 'Join Meeting' });
      buttons.push({ title: 'Snooze 5m' });
    } else {
      buttons.push({ title: 'Open WhatsApp' });
      buttons.push({ title: 'Snooze 5m' });
    }

    await showNotification({
      id: `${kind}_${meeting.id}_${Date.now()}`,
      title,
      message: body.slice(0, 180),
      buttons,
      requireInteraction: true,
      meta: {
        kind: 'meeting',
        meetingId: meeting.id,
        chatName: meeting.sender,
        meetingUrl: meeting.url
      }
    });

    await Storage.updateMeeting(meeting.id, isStart ? { remindedStart: true } : { remindedLead: true });
    await broadcastToWhatsAppTabs({
      type: 'IN_PAGE_ALERT',
      category: 'meeting',
      title: isStart ? `Starting NOW: ${meeting.title}` : `In ${all.settings.meetingLeadMinutes}m: ${meeting.title}`,
      message: body.slice(0, 140),
      chatName: meeting.sender,
      meetingUrl: meeting.url,
      scheduledAt: meeting.scheduledAt
    });
    await updateBadge();
  } else if (kind === 'snooze') {
    const snooze = all.snoozes.find((s) => s.id === id);
    if (!snooze || snooze.done) return;

    await playSound(all.settings.snoozeSound || 'radar', all.settings.volume);
    await Storage.updateSnooze(snooze.id, { triggered: true });

    const title = `⏰ Snooze Reminder: ${snooze.chatName}`;
    const message = snooze.note || 'Time to check back on this WhatsApp chat.';

    await showNotification({
      id: `snooze_${snooze.id}_${Date.now()}`,
      title,
      message,
      buttons: [{ title: 'Open Chat' }, { title: 'Snooze 15m' }],
      requireInteraction: true,
      meta: {
        kind: 'snooze',
        snoozeId: snooze.id,
        chatName: snooze.chatName
      }
    });

    await broadcastToWhatsAppTabs({
      type: 'IN_PAGE_ALERT',
      category: 'vip',
      title: `Reminder: ${snooze.chatName}`,
      message,
      chatName: snooze.chatName
    });
    await updateBadge();
  } else if (kind === 'task') {
    const task = all.tasks.find((t) => t.id === id);
    if (!task || task.done) return;

    await playSound(all.settings.snoozeSound || 'radar', all.settings.volume);
    await Storage.updateTask(task.id, { reminded: true });

    await showNotification({
      id: `task_${task.id}_${Date.now()}`,
      title: `✓ Task Due: ${task.title.slice(0, 60)}`,
      message: task.chatName ? `From chat: ${task.chatName}` : 'Due right now in Refined WhatsApp Tasks.',
      buttons: [{ title: 'Open WhatsApp' }, { title: 'Snooze 15m' }],
      requireInteraction: true,
      meta: {
        kind: 'task',
        taskId: task.id,
        chatName: task.chatName
      }
    });

    await broadcastToWhatsAppTabs({
      type: 'IN_PAGE_ALERT',
      category: task.priority === 'high' ? 'urgent' : 'work',
      title: '✓ Task Due',
      message: task.title.slice(0, 140),
      chatName: task.chatName || undefined
    });
    await updateBadge();
  } else if (kind === 'schedmsg') {
    const draft = all.scheduledMessages.find((s) => s.id === id);
    if (!draft || draft.sent) return;

    await playSound(all.settings.snoozeSound || 'radar', all.settings.volume);
    await Storage.updateScheduledMessage(draft.id, { triggered: true });

    await showNotification({
      id: `schedmsg_${draft.id}_${Date.now()}`,
      title: `📨 Draft Ready: ${draft.chatName}`,
      message: draft.text.slice(0, 150),
      buttons: [{ title: 'Open & Prefill' }, { title: 'Snooze 15m' }],
      requireInteraction: true,
      meta: {
        kind: 'schedmsg',
        draftId: draft.id,
        chatName: draft.chatName,
        text: draft.text
      }
    });

    await broadcastToWhatsAppTabs({
      type: 'IN_PAGE_ALERT',
      category: 'work',
      title: `Draft Ready: ${draft.chatName}`,
      message: draft.text.slice(0, 120),
      chatName: draft.chatName
    });
    await updateBadge();
  } else if (kind === 'waiting') {
    const item = (all.waitingOn || []).find((w) => w.id === id);
    if (!item || item.resolved) return;

    await playSound(all.settings.snoozeSound || 'radar', all.settings.volume);
    await Storage.updateWaitingOn(item.id, { triggered: true });

    const title = `⏳ No reply yet: ${item.chatName}`;
    const message = item.note || 'Follow up on your message — they haven\'t replied yet.';

    await showNotification({
      id: `waiting_${item.id}_${Date.now()}`,
      title,
      message: message.slice(0, 180),
      buttons: [{ title: 'Open Chat' }, { title: 'Snooze 4h' }],
      requireInteraction: true,
      meta: {
        kind: 'waiting',
        waitingId: item.id,
        chatName: item.chatName
      }
    });

    await broadcastToWhatsAppTabs({
      type: 'IN_PAGE_ALERT',
      category: 'vip',
      title,
      message: message.slice(0, 140),
      chatName: item.chatName
    });
    await updateBadge();
  } else if (kind === 'rec-lead' || kind === 'rec-start') {
    const rec = (all.recurringMeetings || []).find((r) => r.id === id);
    if (!rec || rec.enabled === false) return;

    const isStart = kind === 'rec-start';
    const nextOcc = Agenda ? Agenda.computeNextOccurrence(rec, Date.now(), all.settings.homeTimezone) : null;
    const title = isStart
      ? `🔁 Starting NOW: ${rec.title}`
      : `🔁 Standup in ${all.settings.meetingLeadMinutes}m: ${rec.title}`;
    const body = nextOcc
      ? `${nextOcc.dualLabel}${rec.chatName ? ` · ${rec.chatName}` : ''}`
      : (rec.chatName || 'Recurring standup alert');

    await playSound(all.settings.meetingSound || 'meeting', all.settings.volume);

    const buttons = [];
    if (rec.url) {
      buttons.push({ title: 'Join Meeting' });
      buttons.push({ title: 'Snooze 5m' });
    } else {
      buttons.push({ title: 'Open WhatsApp' });
      buttons.push({ title: 'Snooze 5m' });
    }

    await showNotification({
      id: `${kind}_${rec.id}_${Date.now()}`,
      title,
      message: body.slice(0, 180),
      buttons,
      requireInteraction: true,
      meta: {
        kind: 'meeting',
        chatName: rec.chatName || rec.title,
        meetingUrl: rec.url || null
      }
    });

    await broadcastToWhatsAppTabs({
      type: 'IN_PAGE_ALERT',
      category: 'meeting',
      title,
      message: body.slice(0, 140),
      chatName: rec.chatName || undefined,
      meetingUrl: rec.url || undefined,
      scheduledAt: nextOcc ? nextOcc.scheduledAt : Date.now()
    });

    if (isStart) {
      scheduleRecurringAlarms(rec, all.settings.meetingLeadMinutes, all.settings.homeTimezone, Date.now() + 10 * 60 * 1000);
    }
    await updateBadge();
  }
});

// --- Notification Click & Buttons ---
chrome.notifications.onButtonClicked.addListener(async (notifId, btnIdx) => {
  const meta = await popNotifMeta(notifId);
  chrome.notifications.clear(notifId);
  if (!meta) return;

  if (btnIdx === 0) {
    if (meta.kind === 'schedmsg' && meta.chatName && meta.text) {
      await prefillWhatsAppDraft(meta.chatName, meta.text);
      if (meta.draftId) {
        await Storage.updateScheduledMessage(meta.draftId, { sent: true });
        await updateBadge();
      }
    } else if (meta.meetingUrl) {
      await chrome.tabs.create({ url: meta.meetingUrl });
    } else {
      await focusWhatsAppTab(meta.chatName);
    }
  } else if (btnIdx === 1) {
    const minutes = meta.kind === 'meeting' || meta.meetingUrl ? 5 : 15;
    if (meta.kind === 'snooze' && meta.snoozeId) {
      const updated = await Storage.updateSnooze(meta.snoozeId, {
        wakeAt: Date.now() + minutes * 60 * 1000,
        triggered: false
      });
      if (updated) scheduleSnoozeAlarm(updated);
    } else if (meta.kind === 'task' && meta.taskId) {
      const updated = await Storage.updateTask(meta.taskId, {
        dueAt: Date.now() + minutes * 60 * 1000,
        reminded: false
      });
      if (updated) scheduleTaskAlarm(updated);
    } else if (meta.kind === 'schedmsg' && meta.draftId) {
      const updated = await Storage.updateScheduledMessage(meta.draftId, {
        sendAt: Date.now() + minutes * 60 * 1000,
        triggered: false
      });
      if (updated) scheduleDraftAlarm(updated);
    } else if (meta.kind === 'waiting' && meta.waitingId) {
      const updated = await Storage.updateWaitingOn(meta.waitingId, {
        dueAt: Date.now() + 4 * 60 * 60 * 1000,
        triggered: false
      });
      if (updated) scheduleWaitingAlarm(updated);
    } else {
      const snooze = await Storage.addSnooze({
        chatName: meta.chatName || 'Meeting Reminder',
        note: meta.meetingUrl ? `Join: ${meta.meetingUrl}` : `Follow up with ${meta.chatName || 'chat'}`,
        wakeAt: Date.now() + minutes * 60 * 1000
      });
      scheduleSnoozeAlarm(snooze);
    }
    await updateBadge();
  }
});

chrome.notifications.onClicked.addListener(async (notifId) => {
  const meta = await popNotifMeta(notifId);
  chrome.notifications.clear(notifId);
  if (!meta) {
    await focusWhatsAppTab();
    return;
  }
  if (meta.kind === 'schedmsg' && meta.chatName && meta.text) {
    await prefillWhatsAppDraft(meta.chatName, meta.text);
    if (meta.draftId) {
      await Storage.updateScheduledMessage(meta.draftId, { sent: true });
      await updateBadge();
    }
  } else if (meta.meetingUrl) {
    await chrome.tabs.create({ url: meta.meetingUrl });
  } else {
    await focusWhatsAppTab(meta.chatName);
  }
});

// --- Keyboard Shortcuts ---
chrome.commands.onCommand.addListener(async (command) => {
  if (command === 'toggle-focus-mode') {
    const current = await Storage.getSettings();
    const next = await Storage.updateSettings({ focusMode: !current.focusMode });
    await handleFocusTransition(current.focusMode, next.focusMode);
    await broadcastToWhatsAppTabs({ type: 'SETTINGS_UPDATED', settings: next });
    await broadcastToWhatsAppTabs({
      type: 'IN_PAGE_ALERT',
      category: next.focusMode ? 'work' : 'normal',
      title: next.focusMode ? 'Focus Mode ON' : 'Focus Mode OFF',
      message: next.focusMode
        ? 'Only VIP, Urgent & Meeting alerts can break through.'
        : 'All configured message sounds restored.'
    });
    await updateBadge();
  } else if (command === 'toggle-privacy-blur') {
    const current = await Storage.getSettings();
    const next = await Storage.updateSettings({ privacyBlur: !current.privacyBlur });
    await broadcastToWhatsAppTabs({ type: 'SETTINGS_UPDATED', settings: next });
  }
});

// --- Message Router ---
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || !msg.type) return false;

  (async () => {
    switch (msg.type) {
      case 'INCOMING_MESSAGE':
        return await handleIncomingMessage(msg);

      case 'PLAY_TEST_SOUND': {
        const settings = await Storage.getSettings();
        const vol = typeof msg.volume === 'number' ? msg.volume : settings.volume;
        await playSound(msg.sound || 'chime', vol, msg.maxDurationSec);
        return { ok: true };
      }

      case 'STOP_TEST_SOUND': {
        await stopSound();
        return { ok: true };
      }

      case 'APPLY_SOUND_PACK': {
        let pack = null;
        if (msg.packId) {
          pack = Packs.getSoundPack(msg.packId);
        } else if (msg.packData) {
          const check = Packs.validateSoundPack(msg.packData);
          if (!check.ok) return { ok: false, error: check.error };
          pack = check.pack;
        }
        if (!pack) return { ok: false, error: 'Sound pack not found.' };
        const current = await Storage.getSettings();
        const nextRecipes = {
          ...(current.customSynthRecipes || {}),
          ...(pack.recipes || {})
        };
        const next = await Storage.updateSettings({
          soundPack: pack.id || 'custom',
          ...pack.mapping,
          customSynthRecipes: nextRecipes
        });
        await playSound(next.vipSound || 'chime', next.volume);
        return { ok: true, settings: next, packName: pack.label || pack.name };
      }

      case 'AI_SUMMARIZE_CHAT': {
        return await summarizeWithGemini({
          chatName: msg.chatName,
          messages: msg.messages
        });
      }

      case 'START_FOCUS_TIMER': {
        const mins = Math.max(1, Math.min(240, parseInt(msg.minutes, 10) || 25));
        const endAt = Date.now() + mins * 60 * 1000;
        const prev = await Storage.getSettings();
        await Storage.setFocusTimerEnd(endAt);
        const next = await Storage.updateSettings({ focusMode: true });
        if (!prev.focusMode) {
          await handleFocusTransition(false, true, { isManual: true });
        }
        chrome.alarms.create('focus-timer::end', { when: endAt });
        await broadcastToWhatsAppTabs({ type: 'SETTINGS_UPDATED', settings: next });
        await updateBadge();
        return { ok: true, focusTimerEnd: endAt };
      }

      case 'STOP_FOCUS_TIMER': {
        const prev = await Storage.getSettings();
        chrome.alarms.clear('focus-timer::end');
        await Storage.setFocusTimerEnd(null);
        const next = await Storage.updateSettings({ focusMode: false });
        if (prev.focusMode) {
          await handleFocusTransition(true, false, { isManual: true });
        }
        await broadcastToWhatsAppTabs({ type: 'SETTINGS_UPDATED', settings: next });
        await updateBadge();
        return { ok: true };
      }

      case 'CREATE_TASK': {
        const task = await Storage.addTask({
          title: msg.title,
          chatName: msg.chatName || '',
          dueAt: msg.dueAt || null,
          priority: msg.priority || 'normal'
        });
        scheduleTaskAlarm(task);
        await updateBadge();
        return { ok: true, task };
      }

      case 'TOGGLE_TASK_DONE': {
        const updated = await Storage.updateTask(msg.id, { done: Boolean(msg.done) });
        if (updated && updated.done) {
          chrome.alarms.clear(`task::${msg.id}`);
          await Storage.incrementDailyStat('tasksCompleted', 1);
        } else if (updated) {
          scheduleTaskAlarm(updated);
        }
        await updateBadge();
        return { ok: true, task: updated };
      }

      case 'DELETE_TASK': {
        chrome.alarms.clear(`task::${msg.id}`);
        await Storage.deleteTask(msg.id);
        await updateBadge();
        return { ok: true };
      }

      case 'CREATE_SCHEDULED_MESSAGE': {
        const draft = await Storage.addScheduledMessage({
          chatName: msg.chatName,
          text: msg.text,
          sendAt: msg.sendAt || Date.now() + 30 * 60 * 1000
        });
        scheduleDraftAlarm(draft);
        await updateBadge();
        return { ok: true, draft };
      }

      case 'PREFILL_SCHEDULED_MESSAGE': {
        const all = await Storage.getAll();
        const draft = all.scheduledMessages.find((s) => s.id === msg.id);
        if (!draft) return { ok: false, error: 'Draft not found.' };
        chrome.alarms.clear(`schedmsg::${draft.id}`);
        await Storage.updateScheduledMessage(draft.id, { sent: true, triggered: true });
        await prefillWhatsAppDraft(draft.chatName, draft.text);
        await updateBadge();
        return { ok: true };
      }

      case 'DELETE_SCHEDULED_MESSAGE': {
        chrome.alarms.clear(`schedmsg::${msg.id}`);
        await Storage.deleteScheduledMessage(msg.id);
        await updateBadge();
        return { ok: true };
      }

      case 'CREATE_SNOOZE': {
        const snooze = await Storage.addSnooze({
          chatName: msg.chatName,
          note: msg.note || '',
          wakeAt: msg.wakeAt || Date.now() + (msg.minutes || 30) * 60 * 1000
        });
        scheduleSnoozeAlarm(snooze);
        await updateBadge();
        return { ok: true, snooze };
      }

      case 'CREATE_MANUAL_MEETING': {
        const settings = await Storage.getSettings();
        const scheduledAt = msg.scheduledAt || Date.now() + 15 * 60 * 1000;
        const parsedLink = msg.url ? Parser.extractMeetingUrl(msg.url) : null;
        const meeting = await Storage.addMeeting({
          title: msg.title || 'Scheduled Meeting',
          sender: msg.sender || 'Manual',
          url: parsedLink ? parsedLink.url : (msg.url || null),
          platform: parsedLink ? parsedLink.platform : null,
          snippet: msg.snippet || '',
          scheduledAt,
          timeLabel: msg.timeLabel || Parser.formatTimeLabel(scheduledAt),
          sourceTz: msg.sourceTz || '',
          dualLabel: msg.dualLabel || '',
          manual: true
        });
        scheduleMeetingAlarms(meeting, settings.meetingLeadMinutes);
        await updateBadge();
        return { ok: true, meeting };
      }

      case 'CREATE_WAITING_ON': {
        const entry = await Storage.addWaitingOn({
          chatName: msg.chatName || 'Chat',
          note: msg.note || '',
          dueAt: typeof msg.dueAt === 'number' && Number.isFinite(msg.dueAt)
            ? msg.dueAt
            : Date.now() + (msg.hours || 24) * 60 * 60 * 1000
        });
        scheduleWaitingAlarm(entry);
        await updateBadge();
        return { ok: true, waiting: entry };
      }

      case 'RESOLVE_WAITING_ON': {
        chrome.alarms.clear(`waiting::${msg.id}`);
        const updated = await Storage.updateWaitingOn(msg.id, {
          resolved: true,
          resolvedReason: 'manual',
          resolvedAt: Date.now()
        });
        await updateBadge();
        return { ok: true, waiting: updated };
      }

      case 'SNOOZE_WAITING_ON': {
        const mins = msg.minutes || 240;
        const updated = await Storage.updateWaitingOn(msg.id, {
          dueAt: Date.now() + mins * 60 * 1000,
          triggered: false
        });
        if (updated) scheduleWaitingAlarm(updated);
        await updateBadge();
        return { ok: true, waiting: updated };
      }

      case 'DELETE_WAITING_ON': {
        chrome.alarms.clear(`waiting::${msg.id}`);
        await Storage.deleteWaitingOn(msg.id);
        await updateBadge();
        return { ok: true };
      }

      case 'CREATE_RECURRING_MEETING': {
        const settings = await Storage.getSettings();
        const rec = await Storage.addRecurringMeeting({
          title: msg.title,
          days: msg.days,
          timeHHMM: msg.timeHHMM,
          timezone: msg.timezone || '',
          url: msg.url || null,
          chatName: msg.chatName || '',
          enabled: msg.enabled !== false
        });
        scheduleRecurringAlarms(rec, settings.meetingLeadMinutes, settings.homeTimezone);
        await updateBadge();
        return { ok: true, recurring: rec };
      }

      case 'UPDATE_RECURRING_MEETING': {
        const settings = await Storage.getSettings();
        const updated = await Storage.updateRecurringMeeting(msg.id, msg.patch || {});
        if (updated) {
          scheduleRecurringAlarms(updated, settings.meetingLeadMinutes, settings.homeTimezone);
        }
        await updateBadge();
        return { ok: true, recurring: updated };
      }

      case 'DELETE_RECURRING_MEETING': {
        chrome.alarms.clear(`rec-lead::${msg.id}`);
        chrome.alarms.clear(`rec-start::${msg.id}`);
        await Storage.deleteRecurringMeeting(msg.id);
        await updateBadge();
        return { ok: true };
      }

      case 'CANCEL_ALARM_ENTITY': {
        if (msg.kind === 'meeting' && msg.id) {
          chrome.alarms.clear(`meeting-lead::${msg.id}`);
          chrome.alarms.clear(`meeting-start::${msg.id}`);
        } else if (msg.kind === 'snooze' && msg.id) {
          chrome.alarms.clear(`snooze::${msg.id}`);
        }
        await updateBadge();
        return { ok: true };
      }

      case 'CHAT_REPLIED': {
        if (msg.chatName) {
          await Storage.markReplied(msg.chatName);
          await updateBadge();
        }
        return { ok: true };
      }

      case 'UPDATE_SETTINGS': {
        const prev = await Storage.getSettings();
        const next = await Storage.updateSettings(msg.patch || {});
        if (Object.prototype.hasOwnProperty.call(msg.patch || {}, 'focusMode')) {
          await handleFocusTransition(prev.focusMode, next.focusMode);
        }
        if (Object.prototype.hasOwnProperty.call(msg.patch || {}, 'hardMuteTab')) {
          await syncHardMuteTabs(next.hardMuteTab);
        }
        await broadcastToWhatsAppTabs({ type: 'SETTINGS_UPDATED', settings: next });
        await updateBadge();
        return { ok: true, settings: next };
      }

      case 'RESCHEDULE_SNOOZE': {
        const updated = await Storage.updateSnooze(msg.id, {
          wakeAt: Date.now() + (msg.minutes || 15) * 60 * 1000,
          triggered: false
        });
        if (updated) scheduleSnoozeAlarm(updated);
        await updateBadge();
        return { ok: true, snooze: updated };
      }

      case 'REFRESH_BADGE': {
        await updateBadge();
        return { ok: true };
      }

      case 'FOCUS_WHATSAPP_TAB': {
        return await focusWhatsAppTab(msg.chatName);
      }

      case 'OPEN_DIRECT_CHAT': {
        const url = Parser.buildDirectChatUrl(msg.phone, msg.text || '');
        if (!url) {
          return { ok: false, error: 'Enter a valid phone number with country code (7–15 digits).' };
        }
        const tabs = await getWhatsAppTabs();
        if (tabs.length > 0 && tabs[0].id != null) {
          const tab = tabs[0];
          await chrome.tabs.update(tab.id, { url, active: true });
          if (tab.windowId != null) {
            await chrome.windows.update(tab.windowId, { focused: true });
          }
          return { ok: true, url, tabId: tab.id };
        }
        const created = await chrome.tabs.create({ url });
        return { ok: true, url, tabId: created.id, created: true };
      }

      case 'CREATE_BOOKMARK': {
        const bm = await Storage.addBookmark({ text: msg.text, chatName: msg.chatName || '' });
        return bm ? { ok: true, bookmark: bm } : { ok: false, error: 'Empty bookmark text.' };
      }

      case 'DELETE_BOOKMARK': {
        await Storage.deleteBookmark(msg.id);
        return { ok: true };
      }

      case 'CREATE_FOLDER': {
        const folder = await Storage.addFolder({
          name: msg.name,
          icon: msg.icon,
          color: msg.color,
          allowInFocus: msg.allowInFocus,
          timezone: msg.timezone || ''
        });
        return { ok: true, folder };
      }

      case 'UPDATE_FOLDER': {
        const folder = await Storage.updateFolder(msg.id, msg.patch || {});
        return { ok: true, folder };
      }

      case 'DELETE_FOLDER': {
        await Storage.deleteFolder(msg.id);
        return { ok: true };
      }

      case 'TOGGLE_CONTACT_FOLDER': {
        const contact = await Storage.toggleContactFolder(msg.chatName, msg.folderId);
        return { ok: true, contact };
      }

      case 'OPEN_SIDE_PANEL': {
        try {
          if (chrome.sidePanel && chrome.sidePanel.open) {
            if (sender && sender.tab && sender.tab.id != null) {
              await chrome.sidePanel.open({ tabId: sender.tab.id });
              return { ok: true };
            }
            if (msg.windowId != null) {
              await chrome.sidePanel.open({ windowId: msg.windowId });
              return { ok: true };
            }
          }
          return { ok: false, error: 'sidePanel API unavailable in this context' };
        } catch (err) {
          return { ok: false, error: String((err && err.message) || err) };
        }
      }

      default:
        return { ok: false, error: `Unknown message type: ${msg.type}` };
    }
  })()
    .then((result) => sendResponse(result))
    .catch((err) => sendResponse({ ok: false, error: String((err && err.message) || err) }));

  return true;
});
