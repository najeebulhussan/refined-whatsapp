(function (root) {
  'use strict';

  const Constants =
    (root.SmartWA && root.SmartWA.Constants) ||
    (typeof require !== 'undefined' ? require('./constants.js') : null);

  const MAX_ALERTS = 50;
  const MAX_FOCUS_HELD = 100;

  function storageGet(keys) {
    return new Promise((resolve) => {
      chrome.storage.local.get(keys, (res) => resolve(res || {}));
    });
  }

  function storageSet(obj) {
    return new Promise((resolve) => {
      chrome.storage.local.set(obj, () => resolve());
    });
  }

  function getTodayKey() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function makeEmptyDailyStats(dateKey = getTodayKey()) {
    return {
      dateKey,
      focusMinutes: 0,
      blockedCount: 0,
      tasksCompleted: 0,
      meetingsTracked: 0
    };
  }

  function normalizeDailyStats(raw) {
    const today = getTodayKey();
    if (!raw || typeof raw !== 'object' || raw.dateKey !== today) {
      return makeEmptyDailyStats(today);
    }
    return {
      dateKey: today,
      focusMinutes: Number(raw.focusMinutes) || 0,
      blockedCount: Number(raw.blockedCount) || 0,
      tasksCompleted: Number(raw.tasksCompleted) || 0,
      meetingsTracked: Number(raw.meetingsTracked) || 0
    };
  }

  function mergeSettings(raw) {
    const base = Constants.DEFAULT_SETTINGS;
    const incoming = raw && typeof raw === 'object' ? raw : {};
    const baseSched = Constants.DEFAULT_WORK_SCHEDULE || {
      enabled: false,
      days: [1, 2, 3, 4, 5],
      startTime: '09:00',
      endTime: '17:00',
      lastWindowKey: null,
      manualOverrideKey: null
    };
    const inSched = incoming.workSchedule && typeof incoming.workSchedule === 'object'
      ? incoming.workSchedule
      : {};
    return {
      ...base,
      ...incoming,
      workSchedule: {
        ...baseSched,
        ...inSched,
        days: Array.isArray(inSched.days) ? inSched.days.slice() : baseSched.days.slice()
      },
      customSynthRecipes:
        incoming.customSynthRecipes && typeof incoming.customSynthRecipes === 'object' && !Array.isArray(incoming.customSynthRecipes)
          ? { ...incoming.customSynthRecipes }
          : {},
      worldClocks: Array.isArray(incoming.worldClocks)
        ? incoming.worldClocks.slice(0, 8)
        : (Array.isArray(base.worldClocks) ? base.worldClocks.slice() : []),
      keywords: Array.isArray(incoming.keywords) ? incoming.keywords : base.keywords.slice(),
      snippets: Array.isArray(incoming.snippets)
        ? incoming.snippets
        : base.snippets.map((s) => ({ ...s }))
    };
  }

  async function getAll() {
    const data = await storageGet([
      'settings',
      'contacts',
      'meetings',
      'snoozes',
      'needsReply',
      'alerts',
      'customSounds',
      'focusHeld',
      'focusStartedAt',
      'focusTimerEnd',
      'tasks',
      'scheduledMessages',
      'dailyStats',
      'folders',
      'bookmarks',
      'waitingOn',
      'recurringMeetings'
    ]);
    const folders = Array.isArray(data.folders)
      ? data.folders
      : (Constants.DEFAULT_FOLDERS || []).map((f) => ({ ...f }));
    return {
      settings: mergeSettings(data.settings),
      contacts: data.contacts && typeof data.contacts === 'object' ? data.contacts : {},
      meetings: Array.isArray(data.meetings) ? data.meetings : [],
      snoozes: Array.isArray(data.snoozes) ? data.snoozes : [],
      needsReply: Array.isArray(data.needsReply) ? data.needsReply : [],
      alerts: Array.isArray(data.alerts) ? data.alerts : [],
      customSounds: Array.isArray(data.customSounds) ? data.customSounds : [],
      focusHeld: Array.isArray(data.focusHeld) ? data.focusHeld : [],
      focusStartedAt: typeof data.focusStartedAt === 'number' ? data.focusStartedAt : null,
      focusTimerEnd: typeof data.focusTimerEnd === 'number' ? data.focusTimerEnd : null,
      tasks: Array.isArray(data.tasks) ? data.tasks : [],
      scheduledMessages: Array.isArray(data.scheduledMessages) ? data.scheduledMessages : [],
      dailyStats: normalizeDailyStats(data.dailyStats),
      folders,
      bookmarks: Array.isArray(data.bookmarks) ? data.bookmarks : [],
      waitingOn: Array.isArray(data.waitingOn) ? data.waitingOn : [],
      recurringMeetings: Array.isArray(data.recurringMeetings) ? data.recurringMeetings : []
    };
  }

  async function getSettings() {
    const data = await storageGet(['settings']);
    return mergeSettings(data.settings);
  }

  async function updateSettings(patch) {
    const current = await getSettings();
    const next = mergeSettings({ ...current, ...(patch || {}) });
    await storageSet({ settings: next });
    return next;
  }

  async function ensureDefaults() {
    const all = await getAll();
    await storageSet(all);
    return all;
  }

  async function setContact(name, patch) {
    const key = Constants.normalizeKey(name);
    if (!key) return null;
    const data = await storageGet(['contacts']);
    const contacts = data.contacts && typeof data.contacts === 'object' ? { ...data.contacts } : {};
    const existing = contacts[key] || {
      name: String(name).trim(),
      tier: 'normal',
      sound: 'default',
      note: '',
      role: '',
      company: '',
      timezone: '',
      updatedAt: Date.now()
    };
    const next = {
      ...existing,
      ...(patch || {}),
      name: (patch && patch.name) || existing.name || String(name).trim(),
      updatedAt: Date.now()
    };
    contacts[key] = next;
    await storageSet({ contacts });
    return next;
  }

  async function deleteContact(name) {
    const key = Constants.normalizeKey(name);
    if (!key) return;
    const data = await storageGet(['contacts']);
    const contacts = data.contacts && typeof data.contacts === 'object' ? { ...data.contacts } : {};
    delete contacts[key];
    await storageSet({ contacts });
  }

  async function addMeeting(meeting) {
    const data = await storageGet(['meetings']);
    const meetings = Array.isArray(data.meetings) ? data.meetings.slice() : [];
    const entry = {
      id: meeting.id || Constants.makeId('mtg'),
      title: meeting.title || 'WhatsApp Meeting',
      sender: meeting.sender || 'Unknown',
      senderKey: Constants.normalizeKey(meeting.sender || meeting.title),
      url: meeting.url || null,
      platform: meeting.platform || null,
      snippet: meeting.snippet || '',
      scheduledAt: meeting.scheduledAt || Date.now() + 5 * 60 * 1000,
      timeLabel: meeting.timeLabel || '',
      sourceTz: meeting.sourceTz || '',
      dualLabel: meeting.dualLabel || '',
      createdAt: meeting.createdAt || Date.now(),
      remindedLead: Boolean(meeting.remindedLead),
      remindedStart: Boolean(meeting.remindedStart),
      dismissed: Boolean(meeting.dismissed),
      manual: Boolean(meeting.manual)
    };
    meetings.push(entry);
    meetings.sort((a, b) => a.scheduledAt - b.scheduledAt);
    await storageSet({ meetings });
    return entry;
  }

  async function updateMeeting(id, patch) {
    const data = await storageGet(['meetings']);
    const meetings = Array.isArray(data.meetings) ? data.meetings.slice() : [];
    const idx = meetings.findIndex((m) => m.id === id);
    if (idx === -1) return null;
    meetings[idx] = { ...meetings[idx], ...(patch || {}) };
    meetings.sort((a, b) => a.scheduledAt - b.scheduledAt);
    await storageSet({ meetings });
    return meetings[idx];
  }

  async function deleteMeeting(id) {
    const data = await storageGet(['meetings']);
    const meetings = (Array.isArray(data.meetings) ? data.meetings : []).filter((m) => m.id !== id);
    await storageSet({ meetings });
  }

  async function addSnooze(snooze) {
    const data = await storageGet(['snoozes']);
    const snoozes = Array.isArray(data.snoozes) ? data.snoozes.slice() : [];
    const entry = {
      id: snooze.id || Constants.makeId('snz'),
      chatName: snooze.chatName || 'Chat',
      senderKey: Constants.normalizeKey(snooze.chatName),
      note: snooze.note || '',
      wakeAt: snooze.wakeAt || Date.now() + 30 * 60 * 1000,
      createdAt: snooze.createdAt || Date.now(),
      triggered: Boolean(snooze.triggered),
      done: Boolean(snooze.done)
    };
    snoozes.push(entry);
    snoozes.sort((a, b) => a.wakeAt - b.wakeAt);
    await storageSet({ snoozes });
    return entry;
  }

  async function updateSnooze(id, patch) {
    const data = await storageGet(['snoozes']);
    const snoozes = Array.isArray(data.snoozes) ? data.snoozes.slice() : [];
    const idx = snoozes.findIndex((s) => s.id === id);
    if (idx === -1) return null;
    snoozes[idx] = { ...snoozes[idx], ...(patch || {}) };
    snoozes.sort((a, b) => a.wakeAt - b.wakeAt);
    await storageSet({ snoozes });
    return snoozes[idx];
  }

  async function deleteSnooze(id) {
    const data = await storageGet(['snoozes']);
    const snoozes = (Array.isArray(data.snoozes) ? data.snoozes : []).filter((s) => s.id !== id);
    await storageSet({ snoozes });
  }

  async function upsertNeedsReply(item) {
    const key = Constants.normalizeKey(item.chatName);
    if (!key) return null;
    const data = await storageGet(['needsReply']);
    const list = Array.isArray(data.needsReply) ? data.needsReply.slice() : [];
    const idx = list.findIndex((x) => x.senderKey === key && !x.done);
    const entry = {
      id: idx !== -1 ? list[idx].id : Constants.makeId('nr'),
      chatName: item.chatName,
      senderKey: key,
      text: String(item.text || '').slice(0, 200),
      category: item.category || 'normal',
      timestamp: item.timestamp || Date.now(),
      done: false
    };
    if (idx !== -1) {
      list[idx] = entry;
    } else {
      list.unshift(entry);
    }
    await storageSet({ needsReply: list.slice(0, 100) });
    return entry;
  }

  async function markReplied(chatName) {
    const key = Constants.normalizeKey(chatName);
    if (!key) return;
    const data = await storageGet(['needsReply']);
    const list = Array.isArray(data.needsReply) ? data.needsReply : [];
    let changed = false;
    const next = list.map((item) => {
      if (item.senderKey === key && !item.done) {
        changed = true;
        return { ...item, done: true, repliedAt: Date.now() };
      }
      return item;
    });
    if (changed) {
      await storageSet({ needsReply: next });
    }
  }

  async function dismissNeedsReply(id) {
    const data = await storageGet(['needsReply']);
    const next = (Array.isArray(data.needsReply) ? data.needsReply : []).filter((x) => x.id !== id);
    await storageSet({ needsReply: next });
  }

  async function addAlert(alert) {
    const data = await storageGet(['alerts']);
    const alerts = Array.isArray(data.alerts) ? data.alerts.slice() : [];
    const entry = {
      id: alert.id || Constants.makeId('alt'),
      sender: alert.sender || 'Unknown',
      senderKey: Constants.normalizeKey(alert.sender),
      text: String(alert.text || '').slice(0, 220),
      category: alert.category || 'normal',
      sound: alert.sound || 'soft',
      meetingUrl: alert.meetingUrl || null,
      timestamp: alert.timestamp || Date.now(),
      simulated: Boolean(alert.simulated)
    };
    alerts.unshift(entry);
    await storageSet({ alerts: alerts.slice(0, MAX_ALERTS) });
    return entry;
  }

  async function clearAlerts() {
    await storageSet({ alerts: [] });
  }

  async function addCustomSound(meta) {
    const data = await storageGet(['customSounds']);
    const list = Array.isArray(data.customSounds) ? data.customSounds.slice() : [];
    const entry = {
      id: meta.id || Constants.makeId('trk'),
      name: String(meta.name || 'Custom Track').trim(),
      mimeType: String(meta.mimeType || 'audio/mpeg'),
      size: Number(meta.size) || 0,
      maxDurationSec: typeof meta.maxDurationSec === 'number' ? meta.maxDurationSec : 6,
      createdAt: meta.createdAt || Date.now()
    };
    list.push(entry);
    await storageSet({ customSounds: list });
    return entry;
  }

  async function updateCustomSound(id, patch) {
    const data = await storageGet(['customSounds']);
    const list = Array.isArray(data.customSounds) ? data.customSounds.slice() : [];
    const idx = list.findIndex((t) => t.id === id);
    if (idx === -1) return null;
    list[idx] = { ...list[idx], ...(patch || {}) };
    await storageSet({ customSounds: list });
    return list[idx];
  }

  async function deleteCustomSound(id) {
    const soundRef = `custom:${id}`;
    const data = await storageGet(['customSounds', 'contacts', 'settings']);
    const customSounds = (Array.isArray(data.customSounds) ? data.customSounds : []).filter((t) => t.id !== id);

    // Clean up dangling references in contacts
    const contacts = data.contacts && typeof data.contacts === 'object' ? { ...data.contacts } : {};
    for (const [k, c] of Object.entries(contacts)) {
      if (c && c.sound === soundRef) {
        contacts[k] = { ...c, sound: 'default', updatedAt: Date.now() };
      }
    }

    // Clean up dangling references in category sound settings
    const settings = mergeSettings(data.settings);
    const categoryDefaults = {
      defaultSound: Constants.DEFAULT_SETTINGS.defaultSound,
      vipSound: Constants.DEFAULT_SETTINGS.vipSound,
      urgentSound: Constants.DEFAULT_SETTINGS.urgentSound,
      meetingSound: Constants.DEFAULT_SETTINGS.meetingSound,
      snoozeSound: Constants.DEFAULT_SETTINGS.snoozeSound
    };
    for (const [field, fallback] of Object.entries(categoryDefaults)) {
      if (settings[field] === soundRef) {
        settings[field] = fallback;
      }
    }

    await storageSet({ customSounds, contacts, settings });
  }

  async function addFocusHeld(item) {
    const data = await storageGet(['focusHeld']);
    const list = Array.isArray(data.focusHeld) ? data.focusHeld.slice() : [];
    const entry = {
      id: item.id || Constants.makeId('fh'),
      sender: String(item.sender || 'Unknown'),
      senderKey: Constants.normalizeKey(item.senderKey || item.sender),
      text: String(item.text || '').slice(0, 200),
      category: item.category || 'normal',
      timestamp: item.timestamp || Date.now()
    };
    list.unshift(entry);
    await storageSet({ focusHeld: list.slice(0, MAX_FOCUS_HELD) });
    return entry;
  }

  async function clearFocusHeld() {
    await storageSet({ focusHeld: [] });
  }

  async function setFocusStartedAt(ts) {
    await storageSet({ focusStartedAt: typeof ts === 'number' ? ts : null });
  }

  async function setFocusTimerEnd(ts) {
    await storageSet({ focusTimerEnd: typeof ts === 'number' ? ts : null });
  }

  async function addTask(task) {
    const data = await storageGet(['tasks']);
    const list = Array.isArray(data.tasks) ? data.tasks.slice() : [];
    const entry = {
      id: task.id || Constants.makeId('tsk'),
      title: String(task.title || 'Task').trim().slice(0, 240),
      chatName: String(task.chatName || '').trim(),
      senderKey: Constants.normalizeKey(task.chatName || ''),
      dueAt: typeof task.dueAt === 'number' && Number.isFinite(task.dueAt) ? task.dueAt : null,
      priority: task.priority === 'high' ? 'high' : 'normal',
      done: Boolean(task.done),
      reminded: Boolean(task.reminded),
      createdAt: task.createdAt || Date.now()
    };
    list.unshift(entry);
    await storageSet({ tasks: list.slice(0, 150) });
    return entry;
  }

  async function updateTask(id, patch) {
    const data = await storageGet(['tasks']);
    const list = Array.isArray(data.tasks) ? data.tasks.slice() : [];
    const idx = list.findIndex((t) => t.id === id);
    if (idx === -1) return null;
    list[idx] = { ...list[idx], ...(patch || {}) };
    await storageSet({ tasks: list });
    return list[idx];
  }

  async function deleteTask(id) {
    const data = await storageGet(['tasks']);
    const next = (Array.isArray(data.tasks) ? data.tasks : []).filter((t) => t.id !== id);
    await storageSet({ tasks: next });
  }

  async function addScheduledMessage(item) {
    const data = await storageGet(['scheduledMessages']);
    const list = Array.isArray(data.scheduledMessages) ? data.scheduledMessages.slice() : [];
    const entry = {
      id: item.id || Constants.makeId('sch'),
      chatName: String(item.chatName || '').trim(),
      senderKey: Constants.normalizeKey(item.chatName || ''),
      text: String(item.text || '').trim().slice(0, 1000),
      sendAt: typeof item.sendAt === 'number' ? item.sendAt : Date.now() + 30 * 60 * 1000,
      triggered: Boolean(item.triggered),
      sent: Boolean(item.sent),
      createdAt: item.createdAt || Date.now()
    };
    list.push(entry);
    list.sort((a, b) => a.sendAt - b.sendAt);
    await storageSet({ scheduledMessages: list.slice(0, 100) });
    return entry;
  }

  async function updateScheduledMessage(id, patch) {
    const data = await storageGet(['scheduledMessages']);
    const list = Array.isArray(data.scheduledMessages) ? data.scheduledMessages.slice() : [];
    const idx = list.findIndex((s) => s.id === id);
    if (idx === -1) return null;
    list[idx] = { ...list[idx], ...(patch || {}) };
    list.sort((a, b) => a.sendAt - b.sendAt);
    await storageSet({ scheduledMessages: list });
    return list[idx];
  }

  async function deleteScheduledMessage(id) {
    const data = await storageGet(['scheduledMessages']);
    const next = (Array.isArray(data.scheduledMessages) ? data.scheduledMessages : []).filter((s) => s.id !== id);
    await storageSet({ scheduledMessages: next });
  }

  async function incrementDailyStat(field, delta = 1) {
    const data = await storageGet(['dailyStats']);
    const stats = normalizeDailyStats(data.dailyStats);
    if (Object.prototype.hasOwnProperty.call(stats, field) && field !== 'dateKey') {
      stats[field] = Math.max(0, (Number(stats[field]) || 0) + Number(delta || 0));
      await storageSet({ dailyStats: stats });
    }
    return stats;
  }

  async function addFolder(folder) {
    const data = await storageGet(['folders']);
    const list = Array.isArray(data.folders)
      ? data.folders.slice()
      : (Constants.DEFAULT_FOLDERS || []).map((f) => ({ ...f }));
    const entry = {
      id: folder.id || Constants.makeId('fld'),
      name: String(folder.name || 'Folder').trim().slice(0, 24),
      icon: String(folder.icon || '📁').trim().slice(0, 4) || '📁',
      color: String(folder.color || '#38bdf8'),
      allowInFocus: Boolean(folder.allowInFocus),
      timezone: String(folder.timezone || '').trim()
    };
    list.push(entry);
    await storageSet({ folders: list.slice(0, 12) });
    return entry;
  }

  async function updateFolder(id, patch) {
    const data = await storageGet(['folders']);
    const list = Array.isArray(data.folders)
      ? data.folders.slice()
      : (Constants.DEFAULT_FOLDERS || []).map((f) => ({ ...f }));
    const idx = list.findIndex((f) => f.id === id);
    if (idx === -1) return null;
    list[idx] = { ...list[idx], ...(patch || {}) };
    await storageSet({ folders: list });
    return list[idx];
  }

  async function deleteFolder(id) {
    const data = await storageGet(['folders', 'contacts']);
    const list = (Array.isArray(data.folders) ? data.folders : []).filter((f) => f.id !== id);
    const contacts = data.contacts && typeof data.contacts === 'object' ? { ...data.contacts } : {};
    for (const [k, c] of Object.entries(contacts)) {
      if (c && Array.isArray(c.folders) && c.folders.includes(id)) {
        contacts[k] = { ...c, folders: c.folders.filter((x) => x !== id), updatedAt: Date.now() };
      }
    }
    await storageSet({ folders: list, contacts });
  }

  async function toggleContactFolder(chatName, folderId) {
    const key = Constants.normalizeKey(chatName);
    if (!key || !folderId) return null;
    const data = await storageGet(['contacts']);
    const contacts = data.contacts && typeof data.contacts === 'object' ? { ...data.contacts } : {};
    const existing = contacts[key] || {
      name: String(chatName).trim(),
      tier: 'normal',
      sound: 'default',
      note: '',
      folders: [],
      updatedAt: Date.now()
    };
    const curr = Array.isArray(existing.folders) ? existing.folders : [];
    const nextFolders = curr.includes(folderId) ? curr.filter((x) => x !== folderId) : [...curr, folderId];
    const next = { ...existing, folders: nextFolders, updatedAt: Date.now() };
    contacts[key] = next;
    await storageSet({ contacts });
    return next;
  }

  async function addBookmark(bookmark) {
    const data = await storageGet(['bookmarks']);
    const list = Array.isArray(data.bookmarks) ? data.bookmarks.slice() : [];
    const entry = {
      id: bookmark.id || Constants.makeId('bm'),
      text: String(bookmark.text || '').trim().slice(0, 600),
      chatName: String(bookmark.chatName || '').trim(),
      senderKey: Constants.normalizeKey(bookmark.chatName || ''),
      createdAt: bookmark.createdAt || Date.now()
    };
    if (!entry.text) return null;
    list.unshift(entry);
    await storageSet({ bookmarks: list.slice(0, 150) });
    return entry;
  }

  async function deleteBookmark(id) {
    const data = await storageGet(['bookmarks']);
    const next = (Array.isArray(data.bookmarks) ? data.bookmarks : []).filter((b) => b.id !== id);
    await storageSet({ bookmarks: next });
  }

  async function addWaitingOn(item) {
    const data = await storageGet(['waitingOn']);
    const list = Array.isArray(data.waitingOn) ? data.waitingOn.slice() : [];
    const entry = {
      id: item.id || Constants.makeId('wt'),
      chatName: String(item.chatName || 'Chat').trim(),
      senderKey: Constants.normalizeKey(item.chatName || 'Chat'),
      note: String(item.note || '').trim().slice(0, 220),
      dueAt: typeof item.dueAt === 'number' && Number.isFinite(item.dueAt)
        ? item.dueAt
        : Date.now() + 24 * 60 * 60 * 1000,
      createdAt: item.createdAt || Date.now(),
      triggered: Boolean(item.triggered),
      resolved: Boolean(item.resolved),
      resolvedReason: item.resolvedReason || ''
    };
    list.unshift(entry);
    list.sort((a, b) => a.dueAt - b.dueAt);
    await storageSet({ waitingOn: list.slice(0, 120) });
    return entry;
  }

  async function updateWaitingOn(id, patch) {
    const data = await storageGet(['waitingOn']);
    const list = Array.isArray(data.waitingOn) ? data.waitingOn.slice() : [];
    const idx = list.findIndex((w) => w.id === id);
    if (idx === -1) return null;
    list[idx] = { ...list[idx], ...(patch || {}) };
    list.sort((a, b) => a.dueAt - b.dueAt);
    await storageSet({ waitingOn: list });
    return list[idx];
  }

  async function deleteWaitingOn(id) {
    const data = await storageGet(['waitingOn']);
    const next = (Array.isArray(data.waitingOn) ? data.waitingOn : []).filter((w) => w.id !== id);
    await storageSet({ waitingOn: next });
  }

  async function resolveWaitingOnBySender(chatName) {
    const key = Constants.normalizeKey(chatName);
    if (!key) return [];
    const data = await storageGet(['waitingOn']);
    const list = Array.isArray(data.waitingOn) ? data.waitingOn : [];
    const resolvedIds = [];
    const next = list.map((w) => {
      if (w && !w.resolved && w.senderKey === key) {
        resolvedIds.push(w.id);
        return { ...w, resolved: true, resolvedReason: 'replied', resolvedAt: Date.now() };
      }
      return w;
    });
    if (resolvedIds.length > 0) {
      await storageSet({ waitingOn: next });
    }
    return resolvedIds;
  }

  async function addRecurringMeeting(item) {
    const data = await storageGet(['recurringMeetings']);
    const list = Array.isArray(data.recurringMeetings) ? data.recurringMeetings.slice() : [];
    const entry = {
      id: item.id || Constants.makeId('rec'),
      title: String(item.title || 'Recurring Call').trim().slice(0, 100),
      days: Array.isArray(item.days) ? item.days.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6) : [1, 2, 3, 4, 5],
      timeHHMM: String(item.timeHHMM || '09:00').trim(),
      timezone: String(item.timezone || '').trim(),
      url: item.url ? String(item.url).trim() : null,
      chatName: String(item.chatName || '').trim(),
      enabled: item.enabled !== false,
      createdAt: item.createdAt || Date.now()
    };
    list.push(entry);
    await storageSet({ recurringMeetings: list.slice(0, 30) });
    return entry;
  }

  async function updateRecurringMeeting(id, patch) {
    const data = await storageGet(['recurringMeetings']);
    const list = Array.isArray(data.recurringMeetings) ? data.recurringMeetings.slice() : [];
    const idx = list.findIndex((r) => r.id === id);
    if (idx === -1) return null;
    list[idx] = { ...list[idx], ...(patch || {}) };
    await storageSet({ recurringMeetings: list });
    return list[idx];
  }

  async function deleteRecurringMeeting(id) {
    const data = await storageGet(['recurringMeetings']);
    const next = (Array.isArray(data.recurringMeetings) ? data.recurringMeetings : []).filter((r) => r.id !== id);
    await storageSet({ recurringMeetings: next });
  }

  async function exportData() {
    const all = await getAll();
    return JSON.stringify(
      {
        version: 6,
        exportedAt: new Date().toISOString(),
        ...all
      },
      null,
      2
    );
  }

  async function importData(jsonString) {
    const parsed = typeof jsonString === 'string' ? JSON.parse(jsonString) : jsonString;
    if (!parsed || typeof parsed !== 'object') {
      throw new Error('Invalid backup JSON.');
    }
    const patch = {};
    if (parsed.settings && typeof parsed.settings === 'object') {
      patch.settings = mergeSettings(parsed.settings);
    }
    if (parsed.contacts && typeof parsed.contacts === 'object' && !Array.isArray(parsed.contacts)) {
      patch.contacts = parsed.contacts;
    }
    if (Array.isArray(parsed.meetings)) patch.meetings = parsed.meetings;
    if (Array.isArray(parsed.snoozes)) patch.snoozes = parsed.snoozes;
    if (Array.isArray(parsed.needsReply)) patch.needsReply = parsed.needsReply;
    if (Array.isArray(parsed.alerts)) patch.alerts = parsed.alerts.slice(0, MAX_ALERTS);
    if (Array.isArray(parsed.customSounds)) patch.customSounds = parsed.customSounds;
    if (Array.isArray(parsed.focusHeld)) patch.focusHeld = parsed.focusHeld.slice(0, MAX_FOCUS_HELD);
    if (typeof parsed.focusStartedAt === 'number' || parsed.focusStartedAt === null) {
      patch.focusStartedAt = parsed.focusStartedAt;
    }
    if (Array.isArray(parsed.tasks)) patch.tasks = parsed.tasks.slice(0, 150);
    if (Array.isArray(parsed.scheduledMessages)) patch.scheduledMessages = parsed.scheduledMessages.slice(0, 100);
    if (parsed.dailyStats && typeof parsed.dailyStats === 'object') {
      patch.dailyStats = normalizeDailyStats(parsed.dailyStats);
    }
    if (Array.isArray(parsed.folders)) patch.folders = parsed.folders.slice(0, 12);
    if (Array.isArray(parsed.bookmarks)) patch.bookmarks = parsed.bookmarks.slice(0, 150);
    if (Array.isArray(parsed.waitingOn)) patch.waitingOn = parsed.waitingOn.slice(0, 120);
    if (Array.isArray(parsed.recurringMeetings)) patch.recurringMeetings = parsed.recurringMeetings.slice(0, 30);
    await storageSet(patch);
    return getAll();
  }

  const Storage = {
    getAll,
    getSettings,
    updateSettings,
    ensureDefaults,
    setContact,
    deleteContact,
    addMeeting,
    updateMeeting,
    deleteMeeting,
    addSnooze,
    updateSnooze,
    deleteSnooze,
    upsertNeedsReply,
    markReplied,
    dismissNeedsReply,
    addAlert,
    clearAlerts,
    addCustomSound,
    updateCustomSound,
    deleteCustomSound,
    addFocusHeld,
    clearFocusHeld,
    setFocusStartedAt,
    setFocusTimerEnd,
    addTask,
    updateTask,
    deleteTask,
    addScheduledMessage,
    updateScheduledMessage,
    deleteScheduledMessage,
    incrementDailyStat,
    addFolder,
    updateFolder,
    deleteFolder,
    toggleContactFolder,
    addBookmark,
    deleteBookmark,
    addWaitingOn,
    updateWaitingOn,
    deleteWaitingOn,
    resolveWaitingOnBySender,
    addRecurringMeeting,
    updateRecurringMeeting,
    deleteRecurringMeeting,
    exportData,
    importData
  };

  root.SmartWA = root.SmartWA || {};
  root.SmartWA.Storage = Storage;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Storage;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
