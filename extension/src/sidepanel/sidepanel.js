(function () {
  'use strict';

  const { Constants, Packs, Timezone, Parser, Agenda, Storage, AudioDB } = globalThis.SmartWA;

  const MAX_AUDIO_BYTES = 5 * 1024 * 1024; // 5 MB

  let state = {
    settings: { ...Constants.DEFAULT_SETTINGS },
    contacts: {},
    meetings: [],
    snoozes: [],
    needsReply: [],
    alerts: [],
    customSounds: [],
    focusHeld: [],
    focusStartedAt: null,
    focusTimerEnd: null,
    tasks: [],
    scheduledMessages: [],
    dailyStats: { dateKey: '', focusMinutes: 0, blockedCount: 0, tasksCompleted: 0, meetingsTracked: 0 },
    folders: [],
    bookmarks: [],
    waitingOn: [],
    recurringMeetings: []
  };

  let schedSelectedDays = new Set([1, 2, 3, 4, 5]);
  let recSelectedDays = new Set([1, 2, 3, 4, 5]);

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function formatCountdown(targetMs) {
    const diff = targetMs - Date.now();
    if (diff <= -60 * 1000) return 'In progress';
    if (diff <= 60 * 1000) return 'Now';
    const mins = Math.round(diff / 60000);
    if (mins < 60) return `in ${mins}m`;
    const hrs = Math.floor(mins / 60);
    const rem = mins % 60;
    return rem > 0 ? `in ${hrs}h ${rem}m` : `in ${hrs}h`;
  }

  function formatRelativeTime(ts) {
    const mins = Math.max(0, Math.round((Date.now() - ts) / 60000));
    if (mins < 1) return 'just now';
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.round(mins / 60);
    if (hrs < 24) return `${hrs}h ago`;
    return `${Math.round(hrs / 24)}d ago`;
  }

  function formatSoundDisplayName(soundId) {
    if (!soundId || soundId === 'default') return 'Auto';
    if (Constants.isCustomSound(soundId)) {
      const id = Constants.getCustomSoundId(soundId);
      const track = (state.customSounds || []).find((t) => t.id === id);
      return track ? `🎵 ${track.name}` : 'Custom (missing)';
    }
    const found = Constants.SOUNDS[soundId];
    if (found) return found.label;
    if (Packs && Packs.getSoundLabel) {
      const packLbl = Packs.getSoundLabel(soundId, state.settings && state.settings.customSynthRecipes);
      if (packLbl) return packLbl;
    }
    return soundId;
  }

  function formatFileSize(bytes) {
    if (!bytes) return '';
    if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  function populateSoundSelect(selectEl, includeAuto = false) {
    const prev = selectEl.value;
    selectEl.textContent = '';
    if (includeAuto) {
      const opt = el('option', '', 'Auto (by tier)');
      opt.value = 'default';
      selectEl.appendChild(opt);
    }

    const builtInGroup = el('optgroup');
    builtInGroup.label = 'Built-in Tones';
    for (const s of Constants.SOUND_LIST) {
      const opt = el('option', '', s.label);
      opt.value = s.id;
      builtInGroup.appendChild(opt);
    }
    selectEl.appendChild(builtInGroup);

    if (Packs && Packs.SYNTH_RECIPES) {
      const packGroup = el('optgroup');
      packGroup.label = 'Sound Pack Tones';
      for (const [id, rec] of Object.entries(Packs.SYNTH_RECIPES)) {
        const opt = el('option', '', rec.label || id);
        opt.value = id;
        packGroup.appendChild(opt);
      }
      const customRecs = (state.settings && state.settings.customSynthRecipes) || {};
      for (const [id, rec] of Object.entries(customRecs)) {
        if (Packs.SYNTH_RECIPES[id]) continue;
        const opt = el('option', '', `✨ ${(rec && rec.label) || id}`);
        opt.value = id;
        packGroup.appendChild(opt);
      }
      selectEl.appendChild(packGroup);
    }

    const tracks = Array.isArray(state.customSounds) ? state.customSounds : [];
    if (tracks.length > 0) {
      const customGroup = el('optgroup');
      customGroup.label = 'Custom Music';
      for (const t of tracks) {
        const opt = el('option', '', `🎵 ${t.name}`);
        opt.value = `custom:${t.id}`;
        customGroup.appendChild(opt);
      }
      selectEl.appendChild(customGroup);
    }

    if (prev) selectEl.value = prev;
  }

  function populateTierSelect(selectEl) {
    selectEl.textContent = '';
    for (const t of Constants.TIER_LIST) {
      const opt = el('option', '', t.label);
      opt.value = t.id;
      selectEl.appendChild(opt);
    }
  }

  function populateTimezoneSelect(selectEl, autoLabel = 'Auto / Local Timezone') {
    if (!selectEl) return;
    const prev = selectEl.value;
    selectEl.textContent = '';
    const autoOpt = el('option', '', autoLabel);
    autoOpt.value = '';
    selectEl.appendChild(autoOpt);
    for (const z of (Timezone ? Timezone.COMMON_TIMEZONES : [])) {
      const opt = el('option', '', z.label);
      opt.value = z.id;
      selectEl.appendChild(opt);
    }
    if (prev) selectEl.value = prev;
  }

  function renderWorldClock() {
    const strip = document.getElementById('world-clock-strip');
    const homeLbl = document.getElementById('world-clock-home-lbl');
    if (!strip || !Timezone) return;
    strip.textContent = '';

    const localTz = Timezone.isValidTimeZone(state.settings.homeTimezone)
      ? state.settings.homeTimezone
      : Timezone.getLocalTimeZone();
    if (homeLbl) homeLbl.textContent = Timezone.getShortZoneName(localTz);

    const homeClk = Timezone.getClockStatus(localTz);
    const homeTile = el('div', `wc-tile is-home${homeClk.isNight ? ' is-night' : ''}`);
    homeTile.appendChild(el('div', 'wc-zone', `Home · ${homeClk.shortZone}`));
    homeTile.appendChild(el('div', 'wc-time', `${homeClk.icon} ${homeClk.timeText}`));
    homeTile.appendChild(el('div', 'wc-diff', 'Your local time'));
    strip.appendChild(homeTile);

    const pinned = Array.isArray(state.settings.worldClocks) ? state.settings.worldClocks : [];
    const seen = new Set([localTz]);
    for (const tz of pinned) {
      if (!Timezone.isValidTimeZone(tz) || seen.has(tz)) continue;
      seen.add(tz);
      const clk = Timezone.getClockStatus(tz);
      const diff = Timezone.getOffsetDiffLabel(tz, localTz);
      const tile = el('div', `wc-tile${clk.isNight ? ' is-night' : ''}`);
      tile.appendChild(el('div', 'wc-zone', Timezone.getFriendlyZoneLabel(tz)));
      tile.appendChild(el('div', 'wc-time', `${clk.icon} ${clk.timeText}`));
      tile.appendChild(el('div', 'wc-diff', `${clk.shortZone} · ${diff}`));
      strip.appendChild(tile);
    }
  }

  function renderWaitingOn() {
    const list = document.getElementById('waiting-list');
    if (!list) return;
    list.textContent = '';
    const items = (state.waitingOn || [])
      .filter((w) => !w.resolved)
      .sort((a, b) => {
        if (Boolean(a.triggered) !== Boolean(b.triggered)) return a.triggered ? -1 : 1;
        return a.dueAt - b.dueAt;
      });

    if (items.length === 0) {
      list.appendChild(el('div', 'empty', 'No pending follow-ups. Use ⏳ Wait inside any chat header or click + Nudge.'));
      return;
    }

    for (const w of items) {
      const card = el('div', `item${w.triggered ? ' is-due' : ''}`);
      const top = el('div', 'item-top');
      top.appendChild(el('div', 'item-title', w.chatName));
      top.appendChild(el('span', `item-badge${w.triggered ? ' vip' : ' work'}`, w.triggered ? 'NO REPLY YET' : formatCountdown(w.dueAt)));
      card.appendChild(top);
      if (w.note) card.appendChild(el('div', 'item-sub', w.note));

      const acts = el('div', 'item-actions');
      const openBtn = el('button', 'small-btn accent', 'Open Chat');
      openBtn.type = 'button';
      openBtn.addEventListener('click', () => chrome.runtime.sendMessage({ type: 'FOCUS_WHATSAPP_TAB', chatName: w.chatName }));
      acts.appendChild(openBtn);

      const plus4 = el('button', 'small-btn', '+4h');
      plus4.type = 'button';
      plus4.addEventListener('click', () => chrome.runtime.sendMessage({ type: 'SNOOZE_WAITING_ON', id: w.id, minutes: 240 }));
      acts.appendChild(plus4);

      const gotBtn = el('button', 'small-btn', 'Got Reply ✓');
      gotBtn.type = 'button';
      gotBtn.addEventListener('click', () => chrome.runtime.sendMessage({ type: 'RESOLVE_WAITING_ON', id: w.id }));
      acts.appendChild(gotBtn);

      const delBtn = el('button', 'small-btn danger', 'Delete');
      delBtn.type = 'button';
      delBtn.addEventListener('click', () => chrome.runtime.sendMessage({ type: 'DELETE_WAITING_ON', id: w.id }));
      acts.appendChild(delBtn);

      card.appendChild(acts);
      list.appendChild(card);
    }
  }

  function renderWorldClockPicker() {
    const picker = document.getElementById('world-clock-picker');
    if (!picker || !Timezone) return;
    picker.textContent = '';
    const pinned = new Set(Array.isArray(state.settings.worldClocks) ? state.settings.worldClocks : []);
    for (const z of Timezone.COMMON_TIMEZONES) {
      const chip = el('button', `chip is-tz-chip${pinned.has(z.id) ? ' is-on' : ''}`, z.label);
      chip.type = 'button';
      chip.addEventListener('click', () => {
        const next = new Set(Array.isArray(state.settings.worldClocks) ? state.settings.worldClocks : []);
        if (next.has(z.id)) {
          next.delete(z.id);
        } else if (next.size < 6) {
          next.add(z.id);
        }
        chrome.runtime.sendMessage({ type: 'UPDATE_SETTINGS', patch: { worldClocks: Array.from(next) } });
      });
      picker.appendChild(chip);
    }
  }

  function renderTodayAgenda() {
    const list = document.getElementById('agenda-list');
    const countEl = document.getElementById('agenda-count');
    if (!list || !Agenda) return;
    list.textContent = '';

    const items = Agenda.buildTodayAgenda({
      meetings: state.meetings,
      recurringMeetings: state.recurringMeetings,
      tasks: state.tasks,
      waitingOn: state.waitingOn,
      scheduledMessages: state.scheduledMessages,
      snoozes: state.snoozes,
      settings: state.settings
    });
    if (countEl) countEl.textContent = String(items.length);

    if (items.length === 0) {
      list.appendChild(el('div', 'empty', 'Clear sky for the next 24 hours. Meetings, standups, tasks, drafts & follow-ups appear here.'));
      return;
    }

    for (const it of items.slice(0, 12)) {
      const catClass = it.kind === 'meeting' || it.kind === 'recurring'
        ? 'cat-meeting'
        : it.kind === 'waiting'
          ? 'cat-vip'
          : it.isDue
            ? 'is-due'
            : '';
      const card = el('div', `item ${catClass}`.trim());
      const top = el('div', 'item-top');
      top.appendChild(el('div', 'item-title', `${it.icon} ${it.title}`));
      top.appendChild(el('span', `item-badge${it.isDue ? ' vip' : it.kind === 'meeting' || it.kind === 'recurring' ? ' meeting' : ''}`, it.timeLabel));
      card.appendChild(top);
      if (it.subtitle) card.appendChild(el('div', 'item-sub', it.subtitle));

      const acts = el('div', 'item-actions');
      if (it.url) {
        const join = el('a', 'small-btn meeting', 'Join ↗');
        join.href = it.url;
        join.target = '_blank';
        join.rel = 'noopener noreferrer';
        acts.appendChild(join);
      }
      if (it.chatName) {
        const openBtn = el('button', 'small-btn', 'Open Chat');
        openBtn.type = 'button';
        openBtn.addEventListener('click', () => chrome.runtime.sendMessage({ type: 'FOCUS_WHATSAPP_TAB', chatName: it.chatName }));
        acts.appendChild(openBtn);
      }
      if (acts.children.length > 0) card.appendChild(acts);
      list.appendChild(card);
    }
  }

  function renderRecDaysRow() {
    const row = document.getElementById('rec-days-row');
    if (!row) return;
    row.textContent = '';
    const labels = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    labels.forEach((lbl, idx) => {
      const chip = el('button', `day-chip${recSelectedDays.has(idx) ? ' is-on' : ''}`, lbl);
      chip.type = 'button';
      chip.addEventListener('click', () => {
        if (recSelectedDays.has(idx)) recSelectedDays.delete(idx);
        else recSelectedDays.add(idx);
        chip.classList.toggle('is-on', recSelectedDays.has(idx));
      });
      row.appendChild(chip);
    });
  }

  function renderRecurringMeetings() {
    const list = document.getElementById('recurring-list');
    if (!list) return;
    list.textContent = '';
    const items = Array.isArray(state.recurringMeetings) ? state.recurringMeetings : [];
    if (items.length === 0) {
      list.appendChild(el('div', 'empty', 'No recurring standups yet. Pin Mon–Fri Texas/team calls so you never miss them.'));
      return;
    }
    const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const homeTz = state.settings && state.settings.homeTimezone ? state.settings.homeTimezone : null;
    for (const r of items) {
      const card = el('div', `item${r.enabled !== false ? ' cat-meeting' : ''}`);
      const top = el('div', 'item-top');
      top.appendChild(el('div', 'item-title', `🔁 ${r.title}`));
      const nextOcc = Agenda && r.enabled !== false ? Agenda.computeNextOccurrence(r, Date.now(), homeTz) : null;
      top.appendChild(el('span', `item-badge${r.enabled !== false ? ' meeting' : ''}`, r.enabled === false ? 'PAUSED' : (nextOcc ? formatCountdown(nextOcc.scheduledAt) : r.timeHHMM)));
      card.appendChild(top);

      const daysStr = (r.days || []).map((d) => dayNames[d]).join(', ');
      const subParts = [daysStr, nextOcc ? nextOcc.dualLabel : r.timeHHMM, r.chatName || ''].filter(Boolean).join(' · ');
      card.appendChild(el('div', 'item-sub', subParts));

      const acts = el('div', 'item-actions');
      if (r.url) {
        const join = el('a', 'small-btn meeting', 'Join ↗');
        join.href = r.url;
        join.target = '_blank';
        join.rel = 'noopener noreferrer';
        acts.appendChild(join);
      }
      const toggleBtn = el('button', 'small-btn', r.enabled === false ? 'Resume' : 'Pause');
      toggleBtn.type = 'button';
      toggleBtn.addEventListener('click', () => {
        chrome.runtime.sendMessage({ type: 'UPDATE_RECURRING_MEETING', id: r.id, patch: { enabled: r.enabled === false } });
      });
      acts.appendChild(toggleBtn);
      const delBtn = el('button', 'small-btn danger', 'Delete');
      delBtn.type = 'button';
      delBtn.addEventListener('click', () => {
        chrome.runtime.sendMessage({ type: 'DELETE_RECURRING_MEETING', id: r.id });
      });
      acts.appendChild(delBtn);

      card.appendChild(acts);
      list.appendChild(card);
    }
  }

  // --- Tabs ---
  document.querySelectorAll('.tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.getAttribute('data-tab');
      document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('is-active', t === btn));
      document.querySelectorAll('.panel').forEach((p) => p.classList.toggle('is-active', p.id === `tab-${target}`));
    });
  });

  // --- Top bar controls ---
  const topFocus = document.getElementById('top-focus');
  const topBlur = document.getElementById('top-blur');
  const topWa = document.getElementById('top-wa');

  topFocus.addEventListener('click', () => {
    chrome.runtime.sendMessage({ type: 'UPDATE_SETTINGS', patch: { focusMode: !state.settings.focusMode } });
  });
  topBlur.addEventListener('click', () => {
    chrome.runtime.sendMessage({ type: 'UPDATE_SETTINGS', patch: { privacyBlur: !state.settings.privacyBlur } });
  });
  topWa.addEventListener('click', () => {
    chrome.runtime.sendMessage({ type: 'FOCUS_WHATSAPP_TAB' });
  });

  // --- Render Radar Tab ---
  function renderDailyStats() {
    const ds = state.dailyStats || {};
    document.getElementById('dstat-focus').textContent = `${ds.focusMinutes || 0}m`;
    document.getElementById('dstat-blocked').textContent = String(ds.blockedCount || 0);
    document.getElementById('dstat-meetings').textContent = String(ds.meetingsTracked || 0);
    document.getElementById('dstat-tasks').textContent = String(ds.tasksCompleted || 0);
  }

  function renderSprintCard() {
    const remMs = state.focusTimerEnd ? state.focusTimerEnd - Date.now() : 0;
    const isActive = Boolean(state.settings.focusMode && remMs > 0);
    document.getElementById('sp-sprint-badge').classList.toggle('hidden', !isActive);
    document.getElementById('sp-sprint-presets').classList.toggle('hidden', isActive);
    document.getElementById('sp-sprint-active').classList.toggle('hidden', !isActive);
    if (isActive) {
      const totalSec = Math.max(0, Math.floor(remMs / 1000));
      const mm = Math.floor(totalSec / 60);
      const ss = String(totalSec % 60).padStart(2, '0');
      document.getElementById('sp-sprint-countdown').textContent = `${mm}:${ss} left`;
    }
  }

  function renderMeetings() {
    const list = document.getElementById('meetings-list');
    list.textContent = '';
    const items = state.meetings
      .filter((m) => !m.dismissed && m.scheduledAt >= Date.now() - 2 * 60 * 60 * 1000)
      .sort((a, b) => a.scheduledAt - b.scheduledAt);

    if (items.length === 0) {
      list.appendChild(el('div', 'empty', 'No upcoming meetings yet. Links and meeting times from WhatsApp will appear here automatically.'));
      return;
    }

    for (const m of items) {
      const card = el('div', 'item cat-meeting');
      const top = el('div', 'item-top');
      top.appendChild(el('div', 'item-title', m.title));
      top.appendChild(el('span', 'item-badge meeting', formatCountdown(m.scheduledAt)));
      card.appendChild(top);

      card.appendChild(el('div', 'item-sub', `${m.dualLabel || Parser.formatTimeLabel(m.scheduledAt)} · ${m.sender}${m.platform ? ` · ${m.platform}` : ''}`));
      if (m.snippet) card.appendChild(el('div', 'item-sub', m.snippet));

      const acts = el('div', 'item-actions');
      if (m.url) {
        const join = el('a', 'small-btn meeting', 'Join Meeting');
        join.href = m.url;
        join.target = '_blank';
        join.rel = 'noopener noreferrer';
        acts.appendChild(join);
      }

      const evt = {
        title: m.title,
        details: m.snippet,
        url: m.url,
        scheduledAt: m.scheduledAt
      };
      const provider = state.settings.calendarProvider || 'google';
      const downloadIcs = () => {
        const ics = Parser.buildIcsContent(evt);
        const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
        const blobUrl = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = blobUrl;
        a.download = `${String(m.title || 'meeting').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || 'meeting'}.ics`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
      };

      if (provider === 'ics') {
        const calBtn = el('button', 'small-btn', '📅 Download .ics');
        calBtn.type = 'button';
        calBtn.addEventListener('click', downloadIcs);
        acts.appendChild(calBtn);
      } else {
        const cal = el('a', 'small-btn', provider === 'outlook' ? '📅 Add to Outlook' : '📅 Add to Calendar');
        cal.href = Parser.buildCalendarUrl(provider, evt);
        cal.target = '_blank';
        cal.rel = 'noopener noreferrer';
        acts.appendChild(cal);

        const icsBtn = el('button', 'small-btn', '.ics');
        icsBtn.type = 'button';
        icsBtn.title = 'Download .ics file for Apple/Desktop Calendar';
        icsBtn.addEventListener('click', downloadIcs);
        acts.appendChild(icsBtn);
      }

      const dismiss = el('button', 'small-btn danger', 'Dismiss');
      dismiss.type = 'button';
      dismiss.addEventListener('click', async () => {
        await Storage.updateMeeting(m.id, { dismissed: true });
        chrome.runtime.sendMessage({ type: 'CANCEL_ALARM_ENTITY', kind: 'meeting', id: m.id });
      });
      acts.appendChild(dismiss);

      card.appendChild(acts);
      list.appendChild(card);
    }
  }

  function renderSnoozes() {
    const list = document.getElementById('snoozes-list');
    list.textContent = '';
    const items = state.snoozes
      .filter((s) => !s.done)
      .sort((a, b) => {
        if (Boolean(a.triggered) !== Boolean(b.triggered)) return a.triggered ? -1 : 1;
        return a.wakeAt - b.wakeAt;
      });

    if (items.length === 0) {
      list.appendChild(el('div', 'empty', 'No active snoozes. Use Snooze in any WhatsApp chat header.'));
      return;
    }

    for (const s of items) {
      const card = el('div', `item${s.triggered ? ' is-due' : ''}`);
      const top = el('div', 'item-top');
      top.appendChild(el('div', 'item-title', s.chatName));
      top.appendChild(el('span', `item-badge${s.triggered ? ' vip' : ''}`, s.triggered ? 'DUE NOW' : formatCountdown(s.wakeAt)));
      card.appendChild(top);

      if (s.note) card.appendChild(el('div', 'item-sub', s.note));

      const acts = el('div', 'item-actions');
      const openBtn = el('button', 'small-btn accent', 'Open Chat');
      openBtn.type = 'button';
      openBtn.addEventListener('click', () => {
        chrome.runtime.sendMessage({ type: 'FOCUS_WHATSAPP_TAB', chatName: s.chatName });
      });
      acts.appendChild(openBtn);

      const plus15 = el('button', 'small-btn', '+15m');
      plus15.type = 'button';
      plus15.addEventListener('click', () => {
        chrome.runtime.sendMessage({ type: 'RESCHEDULE_SNOOZE', id: s.id, minutes: 15 });
      });
      acts.appendChild(plus15);

      const done = el('button', 'small-btn', 'Done');
      done.type = 'button';
      done.addEventListener('click', async () => {
        await Storage.updateSnooze(s.id, { done: true });
        chrome.runtime.sendMessage({ type: 'CANCEL_ALARM_ENTITY', kind: 'snooze', id: s.id });
      });
      acts.appendChild(done);

      card.appendChild(acts);
      list.appendChild(card);
    }
  }

  function renderFocusHeld() {
    const card = document.getElementById('focus-held-card');
    const list = document.getElementById('focus-held-list');
    const countEl = document.getElementById('focus-held-count');
    const items = state.focusHeld || [];
    if (items.length === 0) {
      card.classList.add('hidden');
      return;
    }
    card.classList.remove('hidden');
    countEl.textContent = String(items.length);
    list.textContent = '';

    for (const h of items.slice(0, 20)) {
      const row = el('div', 'item');
      const top = el('div', 'item-top');
      top.appendChild(el('div', 'item-title', h.sender));
      top.appendChild(el('span', 'item-badge', formatRelativeTime(h.timestamp)));
      row.appendChild(top);
      row.appendChild(el('div', 'item-sub', h.text));

      const acts = el('div', 'item-actions');
      const openBtn = el('button', 'small-btn accent', 'Open Chat');
      openBtn.type = 'button';
      openBtn.addEventListener('click', () => {
        chrome.runtime.sendMessage({ type: 'FOCUS_WHATSAPP_TAB', chatName: h.sender });
      });
      acts.appendChild(openBtn);
      row.appendChild(acts);
      list.appendChild(row);
    }
  }

  function renderAlerts() {
    const list = document.getElementById('alerts-list');
    list.textContent = '';
    const items = state.alerts.slice(0, 15);
    if (items.length === 0) {
      list.appendChild(el('div', 'empty', 'No priority alerts yet. Try the Simulator in Tools to test right away.'));
      return;
    }

    for (const a of items) {
      const card = el('div', `item cat-${a.category}`);
      const top = el('div', 'item-top');
      top.appendChild(el('div', 'item-title', `${a.simulated ? '[TEST] ' : ''}${a.sender}`));
      top.appendChild(el('span', `item-badge ${a.category}`, a.category.toUpperCase()));
      card.appendChild(top);
      card.appendChild(el('div', 'item-sub', a.text));
      card.appendChild(el('div', 'item-sub', `${formatRelativeTime(a.timestamp)} · sound: ${formatSoundDisplayName(a.sound)}`));
      list.appendChild(card);
    }
  }

  function renderCustomSounds() {
    const list = document.getElementById('custom-sounds-list');
    list.textContent = '';
    const tracks = state.customSounds || [];
    if (tracks.length === 0) {
      list.appendChild(el('div', 'empty', 'No custom music uploaded yet. Upload an MP3/WAV/OGG above to use it for any chat or group.'));
      return;
    }

    for (const t of tracks) {
      const card = el('div', 'item');
      const top = el('div', 'item-top');
      top.appendChild(el('div', 'item-title', `🎵 ${t.name}`));
      const durLabel = t.maxDurationSec > 0 ? `${t.maxDurationSec}s` : 'Full';
      top.appendChild(el('span', 'item-badge work', durLabel));
      card.appendChild(top);
      card.appendChild(el('div', 'item-sub', `${formatFileSize(t.size)} · ${t.mimeType || 'audio'}`));

      const controls = el('div', 'track-controls');

      const playBtn = el('button', 'small-btn accent', '▶ Play');
      playBtn.type = 'button';
      playBtn.addEventListener('click', () => {
        chrome.runtime.sendMessage({
          type: 'PLAY_TEST_SOUND',
          sound: `custom:${t.id}`,
          maxDurationSec: t.maxDurationSec
        });
      });
      controls.appendChild(playBtn);

      const durSel = el('select', 'track-dur-select');
      for (const optDef of [
        { val: 3, lbl: '3s' },
        { val: 6, lbl: '6s' },
        { val: 10, lbl: '10s' },
        { val: 15, lbl: '15s' },
        { val: 0, lbl: 'Full' }
      ]) {
        const opt = el('option', '', optDef.lbl);
        opt.value = String(optDef.val);
        durSel.appendChild(opt);
      }
      durSel.value = String(typeof t.maxDurationSec === 'number' ? t.maxDurationSec : 6);
      durSel.addEventListener('change', () => {
        Storage.updateCustomSound(t.id, { maxDurationSec: parseInt(durSel.value, 10) });
      });
      controls.appendChild(durSel);

      const delBtn = el('button', 'small-btn danger', 'Delete');
      delBtn.type = 'button';
      delBtn.addEventListener('click', async () => {
        chrome.runtime.sendMessage({ type: 'STOP_TEST_SOUND' });
        if (AudioDB && AudioDB.deleteTrack) {
          try { await AudioDB.deleteTrack(t.id); } catch (_) {}
        }
        await Storage.deleteCustomSound(t.id);
      });
      controls.appendChild(delBtn);

      card.appendChild(controls);
      list.appendChild(card);
    }
  }

  // --- Render Sounds & VIPs Tab ---
  function renderAudioControls() {
    const volSlider = document.getElementById('vol-slider');
    const volLabel = document.getElementById('vol-label');
    const chkMuteDef = document.getElementById('chk-mute-default');
    const chkHardMute = document.getElementById('chk-hard-mute');

    volSlider.value = String(state.settings.volume);
    volLabel.textContent = `${Math.round(state.settings.volume * 100)}%`;
    chkMuteDef.checked = Boolean(state.settings.muteDefaultSound);
    chkHardMute.checked = Boolean(state.settings.hardMuteTab);

    const grid = document.getElementById('default-sounds-grid');
    grid.textContent = '';
    const rows = [
      { key: 'vipSound', label: 'VIP' },
      { key: 'urgentSound', label: 'Urgent' },
      { key: 'meetingSound', label: 'Meeting' },
      { key: 'snoozeSound', label: 'Snooze' },
      { key: 'defaultSound', label: 'Default' }
    ];
    for (const r of rows) {
      const row = el('div', 'sound-row');
      row.appendChild(el('div', 'sound-row-label', r.label));
      const sel = el('select');
      populateSoundSelect(sel, false);
      sel.value = state.settings[r.key] || 'soft';
      sel.addEventListener('change', () => {
        chrome.runtime.sendMessage({ type: 'UPDATE_SETTINGS', patch: { [r.key]: sel.value } });
      });
      row.appendChild(sel);

      const testBtn = el('button', 'small-btn', '▶');
      testBtn.type = 'button';
      testBtn.title = 'Play sound preview';
      testBtn.addEventListener('click', () => {
        chrome.runtime.sendMessage({ type: 'PLAY_TEST_SOUND', sound: sel.value });
      });
      row.appendChild(testBtn);
      grid.appendChild(row);
    }
  }

  function renderContacts() {
    const list = document.getElementById('contacts-list');
    list.textContent = '';
    const entries = Object.values(state.contacts).sort((a, b) => (a.name || '').localeCompare(b.name || ''));
    if (entries.length === 0) {
      list.appendChild(el('div', 'empty', 'No contact rules yet. Add VIPs here or toggle ★ VIP inside any chat header.'));
      return;
    }

    for (const c of entries) {
      const card = el('div', `item${c.tier === 'vip' ? ' cat-vip' : ''}`);
      const top = el('div', 'item-top');
      top.appendChild(el('div', 'item-title', c.name));
      top.appendChild(el('span', `item-badge ${c.tier === 'vip' ? 'vip' : c.tier === 'work' ? 'work' : ''}`, (c.tier || 'normal').toUpperCase()));
      card.appendChild(top);
      const crmText = [c.role, c.company].filter(Boolean).join(' · ');
      if (crmText) card.appendChild(el('div', 'item-sub', `💼 ${crmText}`));
      card.appendChild(el('div', 'item-sub', `Sound: ${formatSoundDisplayName(c.sound)}${c.timezone && Timezone ? ` · 🌐 ${Timezone.getFriendlyZoneLabel(c.timezone)}` : ''}`));

      const acts = el('div', 'item-actions');
      if (c.sound && c.sound !== 'default' && c.sound !== 'silent') {
        const play = el('button', 'small-btn', '▶ Test');
        play.type = 'button';
        play.addEventListener('click', () => chrome.runtime.sendMessage({ type: 'PLAY_TEST_SOUND', sound: c.sound }));
        acts.appendChild(play);
      }
      const del = el('button', 'small-btn danger', 'Remove');
      del.type = 'button';
      del.addEventListener('click', () => Storage.deleteContact(c.name));
      acts.appendChild(del);

      card.appendChild(acts);
      list.appendChild(card);
    }
  }

  function renderKeywords() {
    const wrap = document.getElementById('keywords-wrap');
    wrap.textContent = '';
    for (const kw of state.settings.keywords || []) {
      const chip = el('span', 'chip', kw);
      const x = el('button', '', '×');
      x.type = 'button';
      x.addEventListener('click', () => {
        const next = state.settings.keywords.filter((k) => k !== kw);
        chrome.runtime.sendMessage({ type: 'UPDATE_SETTINGS', patch: { keywords: next } });
      });
      chip.appendChild(x);
      wrap.appendChild(chip);
    }
  }

  // --- Render Tasks & Replies Tab ---
  function renderTasks() {
    const list = document.getElementById('tasks-list');
    list.textContent = '';
    const items = (state.tasks || []).slice().sort((a, b) => {
      if (Boolean(a.done) !== Boolean(b.done)) return a.done ? 1 : -1;
      if (a.priority !== b.priority) return a.priority === 'high' ? -1 : 1;
      return b.createdAt - a.createdAt;
    });

    if (items.length === 0) {
      list.appendChild(el('div', 'empty', 'No tasks yet. Highlight any message in WhatsApp Web and right-click → Save as Task, or click + Add.'));
      return;
    }

    for (const t of items.slice(0, 40)) {
      const card = el('div', `item${t.priority === 'high' && !t.done ? ' cat-urgent' : ''}`);
      const row = el('div', 'task-row');

      const chk = el('input');
      chk.type = 'checkbox';
      chk.checked = Boolean(t.done);
      chk.addEventListener('change', () => {
        chrome.runtime.sendMessage({ type: 'TOGGLE_TASK_DONE', id: t.id, done: chk.checked });
      });
      row.appendChild(chk);

      const body = el('div', 'task-body');
      body.appendChild(el('div', `item-title task-title${t.done ? ' is-done' : ''}`, t.title));
      const meta = [
        t.chatName ? `Chat: ${t.chatName}` : null,
        t.dueAt ? `Due: ${Parser.formatTimeLabel(t.dueAt)}` : null,
        t.priority === 'high' && !t.done ? 'HIGH' : null
      ].filter(Boolean).join(' · ');
      if (meta) body.appendChild(el('div', 'item-sub', meta));
      row.appendChild(body);
      card.appendChild(row);

      const acts = el('div', 'item-actions');
      if (t.chatName) {
        const openBtn = el('button', 'small-btn', 'Open Chat');
        openBtn.type = 'button';
        openBtn.addEventListener('click', () => chrome.runtime.sendMessage({ type: 'FOCUS_WHATSAPP_TAB', chatName: t.chatName }));
        acts.appendChild(openBtn);
      }
      const delBtn = el('button', 'small-btn danger', 'Delete');
      delBtn.type = 'button';
      delBtn.addEventListener('click', () => chrome.runtime.sendMessage({ type: 'DELETE_TASK', id: t.id }));
      acts.appendChild(delBtn);

      card.appendChild(acts);
      list.appendChild(card);
    }
  }

  function renderDrafts() {
    const list = document.getElementById('drafts-list');
    list.textContent = '';
    const items = (state.scheduledMessages || []).filter((d) => !d.sent).sort((a, b) => a.sendAt - b.sendAt);
    if (items.length === 0) {
      list.appendChild(el('div', 'empty', 'No scheduled drafts. Queue a message to be reminded & prefilled at the right time.'));
      return;
    }

    for (const d of items) {
      const card = el('div', `item${d.triggered ? ' is-due' : ''}`);
      const top = el('div', 'item-top');
      top.appendChild(el('div', 'item-title', d.chatName));
      top.appendChild(el('span', `item-badge${d.triggered ? ' work' : ''}`, d.triggered ? 'READY NOW' : formatCountdown(d.sendAt)));
      card.appendChild(top);
      card.appendChild(el('div', 'item-sub', d.text));
      card.appendChild(el('div', 'item-sub', `Scheduled: ${Parser.formatTimeLabel(d.sendAt)}`));

      const acts = el('div', 'item-actions');
      const preBtn = el('button', 'small-btn accent', 'Prefill Now');
      preBtn.type = 'button';
      preBtn.addEventListener('click', () => {
        chrome.runtime.sendMessage({ type: 'PREFILL_SCHEDULED_MESSAGE', id: d.id });
      });
      acts.appendChild(preBtn);

      const delBtn = el('button', 'small-btn danger', 'Delete');
      delBtn.type = 'button';
      delBtn.addEventListener('click', () => chrome.runtime.sendMessage({ type: 'DELETE_SCHEDULED_MESSAGE', id: d.id }));
      acts.appendChild(delBtn);

      card.appendChild(acts);
      list.appendChild(card);
    }
  }

  function renderNeedsReply() {
    const list = document.getElementById('reply-list');
    list.textContent = '';
    const priorityRank = { meeting: 0, urgent: 1, vip: 2, work: 3, normal: 4, muted: 5 };
    const items = state.needsReply
      .filter((x) => !x.done)
      .sort((a, b) => (priorityRank[a.category] ?? 9) - (priorityRank[b.category] ?? 9) || b.timestamp - a.timestamp);

    if (items.length === 0) {
      list.appendChild(el('div', 'empty', 'All caught up! Incoming questions and urgent messages appear here until you reply.'));
      return;
    }

    for (const nr of items) {
      const card = el('div', `item cat-${nr.category}`);
      const top = el('div', 'item-top');
      top.appendChild(el('div', 'item-title', nr.chatName));
      top.appendChild(el('span', `item-badge ${nr.category}`, nr.category.toUpperCase()));
      card.appendChild(top);
      card.appendChild(el('div', 'item-sub', nr.text));
      card.appendChild(el('div', 'item-sub', formatRelativeTime(nr.timestamp)));

      const acts = el('div', 'item-actions');
      const openBtn = el('button', 'small-btn accent', 'Open Chat');
      openBtn.type = 'button';
      openBtn.addEventListener('click', () => {
        chrome.runtime.sendMessage({ type: 'FOCUS_WHATSAPP_TAB', chatName: nr.chatName });
      });
      acts.appendChild(openBtn);

      const snzBtn = el('button', 'small-btn', 'Snooze 30m');
      snzBtn.type = 'button';
      snzBtn.addEventListener('click', () => {
        chrome.runtime.sendMessage({
          type: 'CREATE_SNOOZE',
          chatName: nr.chatName,
          note: nr.text.slice(0, 120),
          minutes: 30
        });
      });
      acts.appendChild(snzBtn);

      const taskBtn = el('button', 'small-btn', '+ Task');
      taskBtn.type = 'button';
      taskBtn.addEventListener('click', () => {
        chrome.runtime.sendMessage({
          type: 'CREATE_TASK',
          title: `Reply to ${nr.chatName}: ${nr.text.slice(0, 100)}`,
          chatName: nr.chatName,
          priority: nr.category === 'urgent' || nr.category === 'vip' ? 'high' : 'normal'
        });
        taskBtn.textContent = '✓ Added';
        taskBtn.disabled = true;
      });
      acts.appendChild(taskBtn);

      const doneBtn = el('button', 'small-btn', 'Mark Done');
      doneBtn.type = 'button';
      doneBtn.addEventListener('click', async () => {
        await Storage.dismissNeedsReply(nr.id);
        chrome.runtime.sendMessage({ type: 'REFRESH_BADGE' });
      });
      acts.appendChild(doneBtn);

      card.appendChild(acts);
      list.appendChild(card);
    }
  }

  function renderNotes() {
    const list = document.getElementById('notes-list');
    list.textContent = '';
    const noted = Object.values(state.contacts).filter((c) => c && c.note && c.note.trim());
    if (noted.length === 0) {
      list.appendChild(el('div', 'empty', 'No saved notes yet. Click Note inside any WhatsApp chat header to add context.'));
      return;
    }

    for (const c of noted) {
      const card = el('div', 'item');
      card.appendChild(el('div', 'item-title', c.name));
      const ta = el('textarea');
      ta.rows = 2;
      ta.value = c.note;
      ta.style.marginTop = '6px';
      card.appendChild(ta);

      const acts = el('div', 'item-actions');
      const saveBtn = el('button', 'small-btn accent', 'Save');
      saveBtn.type = 'button';
      saveBtn.addEventListener('click', () => Storage.setContact(c.name, { note: ta.value.trim() }));
      acts.appendChild(saveBtn);

      const openBtn = el('button', 'small-btn', 'Open Chat');
      openBtn.type = 'button';
      openBtn.addEventListener('click', () => chrome.runtime.sendMessage({ type: 'FOCUS_WHATSAPP_TAB', chatName: c.name }));
      acts.appendChild(openBtn);

      card.appendChild(acts);
      list.appendChild(card);
    }
  }

  // --- Render Tools Tab ---
  function renderTools() {
    document.getElementById('sel-lead-time').value = String(state.settings.meetingLeadMinutes || 5);
    document.getElementById('sel-calendar-provider').value = state.settings.calendarProvider || 'google';
    document.getElementById('chk-desktop-notif').checked = Boolean(state.settings.desktopNotifications);
    document.getElementById('chk-inpage-toast').checked = Boolean(state.settings.inPageToasts);
    document.getElementById('chk-busy-bar').checked = state.settings.busyQuickReplyBar !== false;
    const speedSel = document.getElementById('sel-voice-speed');
    if (speedSel) speedSel.value = String(Number(state.settings.voiceNoteSpeed) || 1);
    document.getElementById('chk-vip-tab-count').checked = Boolean(state.settings.vipTabUnreadCount);
    document.getElementById('chk-stealth-tab').checked = Boolean(state.settings.stealthTabMode);
    const stealthInput = document.getElementById('inp-stealth-title');
    if (document.activeElement !== stealthInput) {
      stealthInput.value = state.settings.stealthTabTitle || 'Workspace Notes';
    }
    const homeTzSel = document.getElementById('sel-home-tz');
    if (homeTzSel) {
      populateTimezoneSelect(homeTzSel, `Auto (${Timezone ? Timezone.getShortZoneName(Timezone.getLocalTimeZone()) : 'Local'})`);
      homeTzSel.value = state.settings.homeTimezone || '';
    }
    renderWorldClockPicker();
    const myNameInput = document.getElementById('inp-my-name');
    if (document.activeElement !== myNameInput) {
      myNameInput.value = state.settings.myName || '';
    }
    const keyInput = document.getElementById('inp-gemini-key');
    if (document.activeElement !== keyInput) {
      keyInput.value = state.settings.geminiApiKey || '';
    }

    const list = document.getElementById('snippets-list');
    list.textContent = '';
    const snippets = state.settings.snippets || [];
    if (snippets.length === 0) {
      list.appendChild(el('div', 'empty', 'No snippets yet.'));
      return;
    }
    for (const s of snippets) {
      const card = el('div', 'item');
      const top = el('div', 'item-top');
      top.appendChild(el('div', 'item-title', s.trigger));
      const del = el('button', 'small-btn danger', 'Delete');
      del.type = 'button';
      del.addEventListener('click', () => {
        const next = snippets.filter((x) => x.trigger !== s.trigger);
        chrome.runtime.sendMessage({ type: 'UPDATE_SETTINGS', patch: { snippets: next } });
      });
      top.appendChild(del);
      card.appendChild(top);
      card.appendChild(el('div', 'item-sub', s.text));
      list.appendChild(card);
    }
  }

  function renderScheduleUI() {
    const sched = (state.settings && state.settings.workSchedule) || Constants.DEFAULT_WORK_SCHEDULE;
    document.getElementById('chk-sched-enabled').checked = Boolean(sched.enabled);
    document.getElementById('sched-start').value = sched.startTime || '09:00';
    document.getElementById('sched-end').value = sched.endTime || '17:00';
    schedSelectedDays = new Set(Array.isArray(sched.days) ? sched.days : [1, 2, 3, 4, 5]);

    const daysRow = document.getElementById('sched-days-row');
    daysRow.textContent = '';
    const labels = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    labels.forEach((lbl, idx) => {
      const chip = el('button', `day-chip${schedSelectedDays.has(idx) ? ' is-on' : ''}`, lbl);
      chip.type = 'button';
      chip.addEventListener('click', () => {
        if (schedSelectedDays.has(idx)) schedSelectedDays.delete(idx);
        else schedSelectedDays.add(idx);
        chip.classList.toggle('is-on', schedSelectedDays.has(idx));
      });
      daysRow.appendChild(chip);
    });
  }

  function renderSoundPacks() {
    const grid = document.getElementById('sound-packs-grid');
    if (!grid || !Packs) return;
    grid.textContent = '';
    const activePack = state.settings.soundPack || 'studio';
    for (const pack of Packs.SOUND_PACK_LIST) {
      const btn = el('button', `pack-btn${pack.id === activePack ? ' is-active' : ''}`);
      btn.type = 'button';
      btn.appendChild(el('span', 'pack-btn-name', pack.label));
      btn.appendChild(el('span', 'pack-btn-desc', pack.description));
      btn.addEventListener('click', () => {
        const statusEl = document.getElementById('pack-status');
        chrome.runtime.sendMessage({ type: 'APPLY_SOUND_PACK', packId: pack.id }, (res) => {
          if (res && res.ok) {
            statusEl.textContent = `Applied "${pack.label}" sound pack!`;
            statusEl.classList.remove('hidden');
          }
        });
      });
      grid.appendChild(btn);
    }
  }

  function renderThemeSwatches() {
    const wrap = document.getElementById('theme-swatches');
    if (!wrap || !Packs) return;
    wrap.textContent = '';
    const activeTheme = state.settings.theme || 'emerald';
    for (const theme of Packs.THEME_LIST) {
      const btn = el('button', `swatch-btn${theme.id === activeTheme ? ' is-active' : ''}`);
      btn.type = 'button';
      const dot = el('span', 'swatch-dot');
      dot.style.background = `linear-gradient(135deg, ${theme.accent}, ${theme.accentDeep})`;
      btn.appendChild(dot);
      btn.appendChild(el('span', '', theme.label));
      btn.addEventListener('click', () => {
        if (document.documentElement) document.documentElement.dataset.smartwaTheme = theme.id;
        chrome.runtime.sendMessage({ type: 'UPDATE_SETTINGS', patch: { theme: theme.id } });
      });
      wrap.appendChild(btn);
    }
  }

  function renderOnboarding() {
    const card = document.getElementById('onboarding-card');
    if (!card) return;
    card.classList.toggle('hidden', Boolean(state.settings.onboardingDismissed));
  }

  function renderFolders() {
    const list = document.getElementById('folders-list');
    if (!list) return;
    list.textContent = '';
    const folders = Array.isArray(state.folders) ? state.folders : [];
    if (folders.length === 0) {
      list.appendChild(el('div', 'empty', 'No custom folders yet. Create one above to organize chats as filter tabs.'));
      return;
    }

    for (const f of folders) {
      const assignedCount = Object.values(state.contacts || {}).filter(
        (c) => c && Array.isArray(c.folders) && c.folders.includes(f.id)
      ).length;
      const card = el('div', 'item');
      const top = el('div', 'item-top');
      const titleWrap = el('div', 'item-title');
      const dot = el('span', 'folder-dot-inline');
      dot.style.background = f.color || '#38bdf8';
      titleWrap.appendChild(dot);
      titleWrap.appendChild(document.createTextNode(`${f.icon || '📁'} ${f.name}`));
      top.appendChild(titleWrap);
      const tzTag = f.timezone && Timezone ? ` · ${Timezone.getShortZoneName(f.timezone)}` : '';
      top.appendChild(el('span', `item-badge${f.allowInFocus ? ' vip' : ''}`, f.allowInFocus ? `FOCUS VIP${tzTag}` : `${assignedCount} chat${assignedCount === 1 ? '' : 's'}${tzTag}`));
      card.appendChild(top);

      const acts = el('div', 'item-actions');
      const toggleBtn = el('button', 'small-btn', f.allowInFocus ? 'Mute in Focus' : 'Break Focus');
      toggleBtn.type = 'button';
      toggleBtn.addEventListener('click', () => {
        chrome.runtime.sendMessage({ type: 'UPDATE_FOLDER', id: f.id, patch: { allowInFocus: !f.allowInFocus } });
      });
      acts.appendChild(toggleBtn);

      const delBtn = el('button', 'small-btn danger', 'Delete');
      delBtn.type = 'button';
      delBtn.addEventListener('click', () => {
        chrome.runtime.sendMessage({ type: 'DELETE_FOLDER', id: f.id });
      });
      acts.appendChild(delBtn);

      card.appendChild(acts);
      list.appendChild(card);
    }
  }

  function renderBookmarks() {
    const list = document.getElementById('bookmarks-list');
    const searchEl = document.getElementById('bookmark-search');
    if (!list) return;
    list.textContent = '';
    const q = (searchEl ? searchEl.value : '').trim().toLowerCase();
    const all = Array.isArray(state.bookmarks) ? state.bookmarks : [];
    const items = q
      ? all.filter((b) => (b.text || '').toLowerCase().includes(q) || (b.chatName || '').toLowerCase().includes(q))
      : all;

    if (items.length === 0) {
      list.appendChild(el('div', 'empty', q ? 'No bookmarks match your search.' : 'No bookmarks yet. Highlight any message on WhatsApp Web and right-click → Bookmark selection.'));
      return;
    }

    for (const b of items.slice(0, 50)) {
      const card = el('div', 'item cat-vip');
      const top = el('div', 'item-top');
      top.appendChild(el('div', 'item-title', b.chatName || 'WhatsApp'));
      top.appendChild(el('span', 'item-badge', formatRelativeTime(b.createdAt)));
      card.appendChild(top);
      card.appendChild(el('div', 'item-sub', b.text));

      const acts = el('div', 'item-actions');
      const copyBtn = el('button', 'small-btn accent', 'Copy');
      copyBtn.type = 'button';
      copyBtn.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(b.text);
          copyBtn.textContent = 'Copied!';
          setTimeout(() => { copyBtn.textContent = 'Copy'; }, 1200);
        } catch (_) {}
      });
      acts.appendChild(copyBtn);

      if (b.chatName) {
        const openBtn = el('button', 'small-btn', 'Open Chat');
        openBtn.type = 'button';
        openBtn.addEventListener('click', () => chrome.runtime.sendMessage({ type: 'FOCUS_WHATSAPP_TAB', chatName: b.chatName }));
        acts.appendChild(openBtn);
      }

      const delBtn = el('button', 'small-btn danger', 'Delete');
      delBtn.type = 'button';
      delBtn.addEventListener('click', () => chrome.runtime.sendMessage({ type: 'DELETE_BOOKMARK', id: b.id }));
      acts.appendChild(delBtn);

      card.appendChild(acts);
      list.appendChild(card);
    }
  }

  function renderAll() {
    if (document.documentElement) {
      document.documentElement.dataset.smartwaTheme = state.settings.theme || 'emerald';
    }
    topFocus.classList.toggle('is-focus', Boolean(state.settings.focusMode));
    topFocus.textContent = state.settings.focusMode ? '🎯 Focus ON' : 'Focus';
    topBlur.classList.toggle('is-blur', Boolean(state.settings.privacyBlur));

    populateSoundSelect(document.getElementById('contact-sound'), true);

    renderOnboarding();
    renderDailyStats();
    renderWorldClock();
    renderTodayAgenda();
    renderSprintCard();
    renderMeetings();
    renderRecurringMeetings();
    renderSnoozes();
    renderFocusHeld();
    renderAlerts();
    renderAudioControls();
    renderSoundPacks();
    renderCustomSounds();
    renderFolders();
    renderContacts();
    renderKeywords();
    renderTasks();
    renderDrafts();
    renderWaitingOn();
    renderNeedsReply();
    renderBookmarks();
    renderNotes();
    renderThemeSwatches();
    renderTools();
    renderScheduleUI();
  }

  // --- Wire Forms & Static Handlers ---
  populateTierSelect(document.getElementById('contact-tier'));
  populateSoundSelect(document.getElementById('contact-sound'), true);
  populateTimezoneSelect(document.getElementById('folder-timezone'), 'Timezone: Auto (Local)');
  populateTimezoneSelect(document.getElementById('contact-timezone'), 'Timezone: Auto (Folder / Local)');
  populateTimezoneSelect(document.getElementById('rec-tz'), 'Timezone: Home / Local');
  renderRecDaysRow();

  // Recurring Standups form
  const formRec = document.getElementById('form-add-rec');
  document.getElementById('btn-toggle-add-rec').addEventListener('click', () => formRec.classList.toggle('hidden'));
  document.getElementById('btn-cancel-add-rec').addEventListener('click', () => formRec.classList.add('hidden'));
  formRec.addEventListener('submit', (e) => {
    e.preventDefault();
    const title = document.getElementById('rec-title').value.trim();
    const timeHHMM = document.getElementById('rec-time').value || '10:00';
    const timezone = document.getElementById('rec-tz').value || '';
    const chatName = document.getElementById('rec-chat').value.trim();
    const url = document.getElementById('rec-url').value.trim();
    const days = Array.from(recSelectedDays).sort((a, b) => a - b);
    if (!title || days.length === 0) return;
    chrome.runtime.sendMessage({
      type: 'CREATE_RECURRING_MEETING',
      title,
      timeHHMM,
      timezone,
      days,
      chatName,
      url: url || null
    });
    formRec.reset();
    document.getElementById('rec-time').value = '10:00';
    recSelectedDays = new Set([1, 2, 3, 4, 5]);
    renderRecDaysRow();
    formRec.classList.add('hidden');
  });

  // Add manual meeting form
  const formMtg = document.getElementById('form-add-mtg');
  document.getElementById('btn-toggle-add-mtg').addEventListener('click', () => {
    formMtg.classList.toggle('hidden');
    if (!formMtg.classList.contains('hidden')) {
      const def = new Date(Date.now() + 20 * 60 * 1000);
      def.setSeconds(0, 0);
      const localIso = new Date(def.getTime() - def.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
      document.getElementById('mtg-when').value = localIso;
    }
  });
  document.getElementById('btn-cancel-add-mtg').addEventListener('click', () => formMtg.classList.add('hidden'));
  formMtg.addEventListener('submit', (e) => {
    e.preventDefault();
    const title = document.getElementById('mtg-title').value.trim();
    const whenVal = document.getElementById('mtg-when').value;
    const url = document.getElementById('mtg-url').value.trim();
    const scheduledAt = new Date(whenVal).getTime();
    if (!title || !Number.isFinite(scheduledAt)) return;
    chrome.runtime.sendMessage({
      type: 'CREATE_MANUAL_MEETING',
      title,
      sender: 'Manual',
      scheduledAt,
      url: url || null
    });
    formMtg.reset();
    formMtg.classList.add('hidden');
  });

  document.getElementById('btn-clear-alerts').addEventListener('click', () => Storage.clearAlerts());
  document.getElementById('btn-clear-held').addEventListener('click', () => Storage.clearFocusHeld());

  // Quick-Start onboarding card
  document.getElementById('btn-dismiss-onboarding').addEventListener('click', () => {
    chrome.runtime.sendMessage({ type: 'UPDATE_SETTINGS', patch: { onboardingDismissed: true } });
  });
  document.getElementById('btn-onboard-sim').addEventListener('click', () => {
    const toolsTab = document.querySelector('.tab[data-tab="tools"]');
    if (toolsTab) toolsTab.click();
    const sim = document.getElementById('form-sim');
    if (sim) sim.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });

  // Custom Chat Folders form
  document.getElementById('form-add-folder').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = document.getElementById('folder-name').value.trim();
    const icon = document.getElementById('folder-icon').value.trim() || '📁';
    const color = document.getElementById('folder-color').value || '#38bdf8';
    const allowInFocus = document.getElementById('folder-breakthrough').checked;
    const timezone = document.getElementById('folder-timezone').value || '';
    if (!name) return;
    chrome.runtime.sendMessage({ type: 'CREATE_FOLDER', name, icon, color, allowInFocus, timezone });
    e.target.reset();
    document.getElementById('folder-icon').value = '📁';
    document.getElementById('folder-color').value = '#38bdf8';
  });

  // Bookmarks live search
  document.getElementById('bookmark-search').addEventListener('input', () => renderBookmarks());

  // Quick Chat any phone number (no contact save)
  document.getElementById('form-direct-chat').addEventListener('submit', (e) => {
    e.preventDefault();
    const phone = document.getElementById('direct-phone').value.trim();
    const text = document.getElementById('direct-text').value.trim();
    const statusEl = document.getElementById('direct-status');
    chrome.runtime.sendMessage({ type: 'OPEN_DIRECT_CHAT', phone, text }, (res) => {
      statusEl.classList.remove('hidden');
      if (res && res.ok) {
        statusEl.textContent = 'Opening WhatsApp Web chat...';
        e.target.reset();
      } else {
        statusEl.textContent = (res && res.error) || 'Enter a valid phone number with country code.';
      }
    });
  });

  // Export / Import shareable sound packs
  document.getElementById('btn-export-pack').addEventListener('click', () => {
    if (!Packs) return;
    const packObj = Packs.buildShareableSoundPack({
      name: `${Packs.getSoundPack(state.settings.soundPack).label} Custom`,
      author: state.settings.myName || 'Refined WhatsApp User',
      settings: state.settings,
      customRecipes: state.settings.customSynthRecipes || {}
    });
    const blob = new Blob([JSON.stringify(packObj, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `refined-whatsapp-sound-pack-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    const statusEl = document.getElementById('pack-status');
    statusEl.textContent = 'Sound pack JSON exported — share it with friends!';
    statusEl.classList.remove('hidden');
  });

  const importPackFile = document.getElementById('import-pack-file');
  document.getElementById('btn-import-pack').addEventListener('click', () => importPackFile.click());
  importPackFile.addEventListener('change', async () => {
    const file = importPackFile.files && importPackFile.files[0];
    const statusEl = document.getElementById('pack-status');
    if (!file) return;
    try {
      const text = await file.text();
      chrome.runtime.sendMessage({ type: 'APPLY_SOUND_PACK', packData: text }, (res) => {
        statusEl.textContent = res && res.ok
          ? `Imported & applied "${res.packName}"!`
          : `Import failed: ${(res && res.error) || 'Invalid pack file.'}`;
        statusEl.classList.remove('hidden');
      });
    } catch (err) {
      statusEl.textContent = `Import failed: ${err.message}`;
      statusEl.classList.remove('hidden');
    } finally {
      importPackFile.value = '';
    }
  });

  // Focus Sprint Timer buttons
  document.querySelectorAll('[data-sprint]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mins = parseInt(btn.getAttribute('data-sprint'), 10) || 25;
      chrome.runtime.sendMessage({ type: 'START_FOCUS_TIMER', minutes: mins });
    });
  });
  document.getElementById('btn-sp-stop-sprint').addEventListener('click', () => {
    chrome.runtime.sendMessage({ type: 'STOP_FOCUS_TIMER' });
  });

  // Action Tasks form
  const formTask = document.getElementById('form-add-task');
  document.getElementById('btn-toggle-add-task').addEventListener('click', () => formTask.classList.toggle('hidden'));
  document.getElementById('btn-cancel-add-task').addEventListener('click', () => formTask.classList.add('hidden'));
  formTask.addEventListener('submit', (e) => {
    e.preventDefault();
    const title = document.getElementById('task-title').value.trim();
    const chatName = document.getElementById('task-chat').value.trim();
    const priority = document.getElementById('task-priority').value;
    const dueVal = document.getElementById('task-due').value;
    const dueAt = dueVal ? new Date(dueVal).getTime() : null;
    if (!title) return;
    chrome.runtime.sendMessage({ type: 'CREATE_TASK', title, chatName, priority, dueAt });
    formTask.reset();
    formTask.classList.add('hidden');
  });

  // Waiting on Them form
  const formWait = document.getElementById('form-add-wait');
  document.getElementById('btn-toggle-add-wait').addEventListener('click', () => formWait.classList.toggle('hidden'));
  document.getElementById('btn-cancel-add-wait').addEventListener('click', () => formWait.classList.add('hidden'));
  formWait.addEventListener('submit', (e) => {
    e.preventDefault();
    const chatName = document.getElementById('wait-chat').value.trim();
    const note = document.getElementById('wait-note').value.trim();
    const hours = parseInt(document.getElementById('wait-hours').value, 10) || 24;
    if (!chatName) return;
    chrome.runtime.sendMessage({ type: 'CREATE_WAITING_ON', chatName, note, hours });
    formWait.reset();
    formWait.classList.add('hidden');
  });

  // Scheduled Drafts form
  const formDraft = document.getElementById('form-add-draft');
  document.getElementById('btn-toggle-add-draft').addEventListener('click', () => {
    formDraft.classList.toggle('hidden');
    if (!formDraft.classList.contains('hidden')) {
      const def = new Date(Date.now() + 30 * 60 * 1000);
      def.setSeconds(0, 0);
      document.getElementById('draft-when').value = new Date(def.getTime() - def.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    }
  });
  document.getElementById('btn-cancel-add-draft').addEventListener('click', () => formDraft.classList.add('hidden'));
  formDraft.addEventListener('submit', (e) => {
    e.preventDefault();
    const chatName = document.getElementById('draft-chat').value.trim();
    const text = document.getElementById('draft-text').value.trim();
    const whenVal = document.getElementById('draft-when').value;
    const sendAt = new Date(whenVal).getTime();
    if (!chatName || !text || !Number.isFinite(sendAt)) return;
    chrome.runtime.sendMessage({ type: 'CREATE_SCHEDULED_MESSAGE', chatName, text, sendAt });
    formDraft.reset();
    formDraft.classList.add('hidden');
  });

  // Auto Focus Schedule form
  document.getElementById('form-schedule').addEventListener('submit', (e) => {
    e.preventDefault();
    const enabled = document.getElementById('chk-sched-enabled').checked;
    const startTime = document.getElementById('sched-start').value || '09:00';
    const endTime = document.getElementById('sched-end').value || '17:00';
    const days = Array.from(schedSelectedDays).sort((a, b) => a - b);
    const statusEl = document.getElementById('sched-status');
    chrome.runtime.sendMessage({
      type: 'UPDATE_SETTINGS',
      patch: {
        workSchedule: {
          enabled,
          days,
          startTime,
          endTime,
          lastWindowKey: null,
          manualOverrideKey: null
        }
      }
    }, () => {
      statusEl.textContent = enabled
        ? `Saved! Auto Focus active ${startTime}–${endTime} on selected days.`
        : 'Schedule saved (disabled).';
      statusEl.classList.remove('hidden');
    });
  });

  document.getElementById('btn-stop-audio').addEventListener('click', () => {
    chrome.runtime.sendMessage({ type: 'STOP_TEST_SOUND' });
  });

  // Upload custom music track
  document.getElementById('form-upload-audio').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fileInput = document.getElementById('audio-file-input');
    const nameInput = document.getElementById('audio-name-input');
    const durSel = document.getElementById('audio-duration-select');
    const statusEl = document.getElementById('upload-status');
    const showStatus = (msg) => {
      statusEl.textContent = msg;
      statusEl.classList.remove('hidden');
    };

    const file = fileInput.files && fileInput.files[0];
    if (!file) {
      showStatus('Choose an audio file first.');
      return;
    }
    if (file.size > MAX_AUDIO_BYTES) {
      showStatus('File is too large (max 5 MB). Trim the clip and try again.');
      return;
    }
    if (!AudioDB || !AudioDB.isSupported()) {
      showStatus('IndexedDB is unavailable in this browser.');
      return;
    }

    const baseName = nameInput.value.trim() || file.name.replace(/\.[^.]+$/, '');
    const maxDurationSec = parseInt(durSel.value, 10);
    const id = Constants.makeId('trk');

    try {
      const buffer = await file.arrayBuffer();
      await AudioDB.putTrack({
        id,
        name: baseName,
        mimeType: file.type || 'audio/mpeg',
        buffer
      });
      await Storage.addCustomSound({
        id,
        name: baseName,
        mimeType: file.type || 'audio/mpeg',
        size: file.size,
        maxDurationSec: Number.isFinite(maxDurationSec) ? maxDurationSec : 6
      });
      e.target.reset();
      showStatus(`Uploaded "${baseName}" — now selectable for any chat, group, or alert category.`);
      chrome.runtime.sendMessage({
        type: 'PLAY_TEST_SOUND',
        sound: `custom:${id}`,
        maxDurationSec: Number.isFinite(maxDurationSec) ? maxDurationSec : 6
      });
    } catch (err) {
      showStatus(`Upload failed: ${err.message}`);
    }
  });

  // Digest & optional AI settings (requests optional host permission only when key provided)
  const GEMINI_ORIGIN = 'https://generativelanguage.googleapis.com/*';

  document.getElementById('form-digest-prefs').addEventListener('submit', async (e) => {
    e.preventDefault();
    const myName = document.getElementById('inp-my-name').value.trim();
    const geminiApiKey = document.getElementById('inp-gemini-key').value.trim();
    const statusEl = document.getElementById('digest-prefs-status');

    if (geminiApiKey && chrome.permissions && chrome.permissions.request) {
      try {
        const granted = await chrome.permissions.request({ origins: [GEMINI_ORIGIN] });
        if (!granted) {
          chrome.runtime.sendMessage({ type: 'UPDATE_SETTINGS', patch: { myName, geminiApiKey: '' } }, () => {
            statusEl.textContent = 'Optional Gemini API permission declined — local Catch-Up Digest still works offline.';
            statusEl.classList.remove('hidden');
          });
          return;
        }
      } catch (err) {
        statusEl.textContent = `Could not request permission: ${err.message}`;
        statusEl.classList.remove('hidden');
        return;
      }
    }

    chrome.runtime.sendMessage({ type: 'UPDATE_SETTINGS', patch: { myName, geminiApiKey } }, () => {
      statusEl.textContent = geminiApiKey
        ? 'Saved! Both local Catch-Up Digest and Gemini AI Summary are ready.'
        : 'Saved! Local Catch-Up Digest is active (no API key needed).';
      statusEl.classList.remove('hidden');
    });
  });

  document.getElementById('btn-clear-gemini-key').addEventListener('click', async () => {
    document.getElementById('inp-gemini-key').value = '';
    const statusEl = document.getElementById('digest-prefs-status');
    if (chrome.permissions && chrome.permissions.remove) {
      try {
        await chrome.permissions.remove({ origins: [GEMINI_ORIGIN] });
      } catch (_) {}
    }
    chrome.runtime.sendMessage({ type: 'UPDATE_SETTINGS', patch: { geminiApiKey: '' } }, () => {
      statusEl.textContent = 'Gemini API key cleared and optional permission revoked.';
      statusEl.classList.remove('hidden');
    });
  });

  // Audio controls
  document.getElementById('vol-slider').addEventListener('input', (e) => {
    const val = parseFloat(e.target.value);
    document.getElementById('vol-label').textContent = `${Math.round(val * 100)}%`;
  });
  document.getElementById('vol-slider').addEventListener('change', (e) => {
    chrome.runtime.sendMessage({ type: 'UPDATE_SETTINGS', patch: { volume: parseFloat(e.target.value) } });
  });
  document.getElementById('chk-mute-default').addEventListener('change', (e) => {
    chrome.runtime.sendMessage({ type: 'UPDATE_SETTINGS', patch: { muteDefaultSound: e.target.checked } });
  });
  document.getElementById('chk-hard-mute').addEventListener('change', (e) => {
    chrome.runtime.sendMessage({ type: 'UPDATE_SETTINGS', patch: { hardMuteTab: e.target.checked } });
  });

  // Add contact rule
  document.getElementById('form-add-contact').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = document.getElementById('contact-name').value.trim();
    const tier = document.getElementById('contact-tier').value;
    const sound = document.getElementById('contact-sound').value;
    const role = document.getElementById('contact-role').value.trim();
    const company = document.getElementById('contact-company').value.trim();
    const timezone = document.getElementById('contact-timezone').value || '';
    if (!name) return;
    await Storage.setContact(name, { tier, sound, role, company, timezone });
    e.target.reset();
  });

  // Add urgency keyword
  document.getElementById('form-add-kw').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = document.getElementById('kw-input');
    const kw = input.value.trim().toLowerCase();
    if (!kw) return;
    const existing = state.settings.keywords || [];
    if (!existing.some((k) => k.toLowerCase() === kw)) {
      chrome.runtime.sendMessage({ type: 'UPDATE_SETTINGS', patch: { keywords: [...existing, kw] } });
    }
    input.value = '';
  });

  // Reminder prefs
  document.getElementById('sel-lead-time').addEventListener('change', (e) => {
    chrome.runtime.sendMessage({ type: 'UPDATE_SETTINGS', patch: { meetingLeadMinutes: parseInt(e.target.value, 10) } });
  });
  document.getElementById('sel-calendar-provider').addEventListener('change', (e) => {
    chrome.runtime.sendMessage({ type: 'UPDATE_SETTINGS', patch: { calendarProvider: e.target.value } });
  });
  document.getElementById('chk-desktop-notif').addEventListener('change', (e) => {
    chrome.runtime.sendMessage({ type: 'UPDATE_SETTINGS', patch: { desktopNotifications: e.target.checked } });
  });
  document.getElementById('chk-inpage-toast').addEventListener('change', (e) => {
    chrome.runtime.sendMessage({ type: 'UPDATE_SETTINGS', patch: { inPageToasts: e.target.checked } });
  });
  document.getElementById('chk-busy-bar').addEventListener('change', (e) => {
    chrome.runtime.sendMessage({ type: 'UPDATE_SETTINGS', patch: { busyQuickReplyBar: e.target.checked } });
  });
  document.getElementById('sel-voice-speed').addEventListener('change', (e) => {
    chrome.runtime.sendMessage({ type: 'UPDATE_SETTINGS', patch: { voiceNoteSpeed: parseFloat(e.target.value) || 1 } });
  });
  document.getElementById('chk-vip-tab-count').addEventListener('change', (e) => {
    chrome.runtime.sendMessage({ type: 'UPDATE_SETTINGS', patch: { vipTabUnreadCount: e.target.checked } });
  });
  document.getElementById('chk-stealth-tab').addEventListener('change', (e) => {
    chrome.runtime.sendMessage({ type: 'UPDATE_SETTINGS', patch: { stealthTabMode: e.target.checked } });
  });
  document.getElementById('inp-stealth-title').addEventListener('change', (e) => {
    chrome.runtime.sendMessage({ type: 'UPDATE_SETTINGS', patch: { stealthTabTitle: e.target.value.trim() || 'Workspace Notes' } });
  });
  document.getElementById('sel-home-tz').addEventListener('change', (e) => {
    chrome.runtime.sendMessage({ type: 'UPDATE_SETTINGS', patch: { homeTimezone: e.target.value } });
  });

  // Snippets
  document.getElementById('form-add-snippet').addEventListener('submit', (e) => {
    e.preventDefault();
    let trigger = document.getElementById('snip-trigger').value.trim();
    const text = document.getElementById('snip-text').value.trim();
    if (!trigger || !text) return;
    if (!trigger.startsWith('/')) trigger = `/${trigger}`;
    trigger = trigger.split(/\s+/)[0].toLowerCase();
    const list = (state.settings.snippets || []).filter((s) => s.trigger !== trigger);
    list.push({ trigger, text });
    chrome.runtime.sendMessage({ type: 'UPDATE_SETTINGS', patch: { snippets: list } });
    e.target.reset();
  });

  // Simulator
  document.getElementById('form-sim').addEventListener('submit', (e) => {
    e.preventDefault();
    const sender = document.getElementById('sim-sender').value.trim();
    const text = document.getElementById('sim-text').value.trim();
    const out = document.getElementById('sim-result');
    chrome.runtime.sendMessage({ type: 'INCOMING_MESSAGE', sender, text, simulated: true }, (res) => {
      out.classList.remove('hidden');
      if (chrome.runtime.lastError || !res || !res.ok) {
        out.textContent = 'Simulation failed. Reload the extension and try again.';
        return;
      }
      const d = res.decision;
      out.textContent = `Category: ${d.category.toUpperCase()} | Sound: ${d.shouldPlaySound ? d.sound : 'SUPPRESSED'} | Desktop Notif: ${d.shouldNotify ? 'YES' : 'NO'}${d.suppressedByFocus ? ' (blocked by Focus Mode)' : ''}${res.meeting ? ` | Meeting saved for ${res.meeting.timeLabel}` : ''}`;
    });
  });

  // Backup / Restore
  document.getElementById('btn-export').addEventListener('click', async () => {
    const json = await Storage.exportData();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `refined-whatsapp-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    document.getElementById('backup-status').textContent = 'Backup downloaded.';
  });

  const importFile = document.getElementById('import-file');
  document.getElementById('btn-import').addEventListener('click', () => importFile.click());
  importFile.addEventListener('change', async () => {
    const file = importFile.files && importFile.files[0];
    if (!file) return;
    try {
      const text = await file.text();
      await Storage.importData(text);
      document.getElementById('backup-status').textContent = 'Backup restored!';
      loadAndRender();
    } catch (err) {
      document.getElementById('backup-status').textContent = `Import failed: ${err.message}`;
    } finally {
      importFile.value = '';
    }
  });

  async function loadAndRender() {
    state = await Storage.getAll();
    renderAll();
  }

  chrome.storage.onChanged.addListener((_changes, area) => {
    if (area === 'local') loadAndRender();
  });

  loadAndRender();
  setInterval(() => {
    renderWorldClock();
    renderTodayAgenda();
    renderSprintCard();
    renderMeetings();
    renderRecurringMeetings();
    renderSnoozes();
    renderWaitingOn();
    renderDrafts();
  }, 15000);
  setInterval(() => renderSprintCard(), 1000);
})();
