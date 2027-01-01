(function () {
  'use strict';

  const { Constants, Timezone, Parser, Storage, Digest, Agenda } = globalThis.SmartWA;
  if (!Constants || !Parser || !Storage) return;

  const WARMUP_MS = 3500;
  const DEDUPE_TTL_MS = 60 * 1000;
  const STEALTH_FAVICON_DATA =
    'data:image/svg+xml;charset=utf-8,' +
    encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="#1e293b"/><rect x="8" y="8" width="16" height="3" rx="1.5" fill="#94a3b8"/><rect x="8" y="14.5" width="12" height="3" rx="1.5" fill="#64748b"/><rect x="8" y="21" width="14" height="3" rx="1.5" fill="#64748b"/></svg>');

  let state = {
    settings: { ...Constants.DEFAULT_SETTINGS },
    contacts: {},
    meetings: [],
    snoozes: [],
    needsReply: [],
    customSounds: [],
    focusHeld: [],
    tasks: [],
    scheduledMessages: [],
    focusTimerEnd: null,
    folders: [],
    bookmarks: [],
    waitingOn: [],
    recurringMeetings: []
  };

  let originalFaviconHref = '';
  let lastRawTitle = '';
  let titleObserver = null;
  let applyingTitle = false;
  let busyBarDismissed = false;
  const dismissedRecKeys = new Set();

  let activeFilter = 'all';
  let activeChatTitle = '';
  let warmupDone = false;
  let warmupStarted = false;
  let openPopover = null;

  const seenPreviews = new Map(); // normalizedChatTitle -> last preview string
  const seenMainMsgIds = new Set();
  const dedupeCache = new Map(); // "senderKey::snippet" -> timestamp

  let paneObserver = null;
  let mainObserver = null;
  let paneDebounce = null;
  let mainDebounce = null;
  let snippetState = { visible: false, items: [], selectedIndex: 0, query: '' };

  function syncAudioSuppressorFlag() {
    const mute = Boolean(state.settings.muteDefaultSound);
    const speed = Number(state.settings.voiceNoteSpeed) || 1;
    if (document.documentElement) {
      document.documentElement.dataset.smartwaMuteDefault = mute ? 'true' : 'false';
      document.documentElement.dataset.smartwaVoiceSpeed = String(speed);
    }
    window.dispatchEvent(new CustomEvent('smartwa-config', { detail: { muteDefaultSound: mute, voiceNoteSpeed: speed } }));
  }

  function syncVoiceSpeed() {
    const speed = Number(state.settings.voiceNoteSpeed) || 1;
    if (document.documentElement) {
      document.documentElement.dataset.smartwaVoiceSpeed = String(speed);
    }
    window.dispatchEvent(new CustomEvent('smartwa-voice-speed', { detail: { speed } }));
    try {
      document.querySelectorAll('#main audio').forEach((audio) => {
        try { audio.playbackRate = speed; } catch (_) {}
      });
    } catch (_) {}
  }

  function cycleVoiceSpeed() {
    const list = Constants.VOICE_SPEEDS || [1, 1.5, 2, 2.5, 3];
    const curr = Number(state.settings.voiceNoteSpeed) || 1;
    const idx = list.indexOf(curr);
    const next = list[(idx + 1) % list.length];
    state.settings.voiceNoteSpeed = next;
    syncVoiceSpeed();
    chrome.runtime.sendMessage({ type: 'UPDATE_SETTINGS', patch: { voiceNoteSpeed: next } });
    const wrap = document.getElementById('smartwa-chat-actions');
    if (wrap && activeChatTitle) syncHeaderActionValues(wrap, activeChatTitle);
    showToast({ category: 'work', title: `⚡ Voice note speed: ${next}×` });
  }

  function syncPrivacyBlur() {
    const on = Boolean(state.settings.privacyBlur);
    if (document.documentElement) {
      document.documentElement.classList.toggle('smartwa-privacy-blur', on);
      document.documentElement.dataset.smartwaBlur = on ? 'true' : 'false';
      document.documentElement.dataset.smartwaTheme = state.settings.theme || 'emerald';
    }
    if (document.body) {
      document.body.classList.toggle('smartwa-privacy-blur', on);
    }
    syncStealthTab();
  }

  function getFaviconLink() {
    return document.querySelector('link[rel="shortcut icon"], link[rel="icon"], link[rel*="icon"]');
  }

  function setFaviconHref(href) {
    const link = getFaviconLink();
    if (!link || !href) return;
    if (!originalFaviconHref && link.href && link.href !== STEALTH_FAVICON_DATA) {
      originalFaviconHref = link.href;
    }
    if (link.href !== href) {
      link.href = href;
    }
  }

  function getPriorityTabCount() {
    const highReply = (state.needsReply || []).filter(
      (nr) => !nr.done && (nr.category === 'meeting' || nr.category === 'urgent' || nr.category === 'vip')
    ).length;
    const dueWaiting = (state.waitingOn || []).filter((w) => !w.resolved && w.triggered).length;
    return highReply + dueWaiting;
  }

  function syncStealthTab() {
    if (applyingTitle) return;
    const stealthActive = Boolean(state.settings.privacyBlur && state.settings.stealthTabMode);
    const stealthTitle = String(state.settings.stealthTabTitle || 'Workspace Notes').trim() || 'Workspace Notes';
    const currentTitle = document.title || '';

    if (currentTitle && currentTitle !== stealthTitle && !currentTitle.startsWith('(★ ')) {
      lastRawTitle = currentTitle;
    }

    applyingTitle = true;
    try {
      if (stealthActive) {
        if (document.title !== stealthTitle) document.title = stealthTitle;
        setFaviconHref(STEALTH_FAVICON_DATA);
      } else {
        if (originalFaviconHref) setFaviconHref(originalFaviconHref);
        if (state.settings.vipTabUnreadCount) {
          const baseTitle = (lastRawTitle || currentTitle || 'WhatsApp').replace(/^\((?:\d+|★\s*\d+)\)\s*/, '').trim() || 'WhatsApp';
          const count = getPriorityTabCount();
          const target = count > 0 ? `(★ ${count}) ${baseTitle}` : baseTitle;
          if (document.title !== target) document.title = target;
        } else if (lastRawTitle && (currentTitle === stealthTitle || currentTitle.startsWith('(★ '))) {
          document.title = lastRawTitle;
        }
      }
    } finally {
      applyingTitle = false;
    }
  }

  function ensureTitleObserver() {
    if (titleObserver) return;
    const titleEl = document.querySelector('title');
    if (!titleEl) return;
    if (!originalFaviconHref) {
      const link = getFaviconLink();
      if (link && link.href) originalFaviconHref = link.href;
    }
    titleObserver = new MutationObserver(() => {
      if (applyingTitle) return;
      syncStealthTab();
    });
    titleObserver.observe(titleEl, { childList: true, characterData: true, subtree: true });
  }

  function getChatTimezoneInfo(chatName) {
    if (!Timezone) return { timeZone: null, source: 'local', localTimeZone: null };
    const key = Constants.normalizeKey(chatName);
    const contact = key ? state.contacts[key] : null;
    return Timezone.resolveChatTimeZone({
      contact,
      folders: state.folders,
      settings: state.settings
    });
  }

  function resolveSnippetText(rawText) {
    if (!Timezone || !Timezone.expandSnippetTemplate) return String(rawText || '');
    const chatName = activeChatTitle || getActiveChatTitle() || '';
    const tzInfo = getChatTimezoneInfo(chatName);
    return Timezone.expandSnippetTemplate(rawText, {
      chatName,
      theirTz: tzInfo.timeZone,
      localTz: tzInfo.localTimeZone,
      focusTimerEnd: state.focusTimerEnd
    });
  }

  function isDuplicate(senderKey, text) {
    const now = Date.now();
    for (const [k, ts] of dedupeCache.entries()) {
      if (now - ts > DEDUPE_TTL_MS) dedupeCache.delete(k);
    }
    const sig = `${senderKey}::${String(text || '').trim().toLowerCase().slice(0, 80)}`;
    if (dedupeCache.has(sig)) return true;
    dedupeCache.set(sig, now);
    return false;
  }

  function escapeText(str) {
    return String(str || '');
  }

  // --- Toast notifications ---
  function getToastContainer() {
    let container = document.getElementById('smartwa-toast-container');
    if (!container) {
      container = document.createElement('div');
      container.id = 'smartwa-toast-container';
      document.body.appendChild(container);
    }
    return container;
  }

  function sanitizeFilename(str) {
    return String(str || 'refined-whatsapp-meeting')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'refined-whatsapp-meeting';
  }

  function downloadIcsFile(event) {
    const ics = Parser.buildIcsContent(event);
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${sanitizeFilename(event.title)}.ics`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function openOneClickCalendar(event) {
    const provider = (state.settings && state.settings.calendarProvider) || 'google';
    if (provider === 'ics') {
      downloadIcsFile(event);
      showToast({
        category: 'meeting',
        title: '📅 Calendar file downloaded',
        message: `Open the .ics file to add "${event.title || 'Meeting'}" to your calendar.`
      });
      return;
    }
    const calUrl = Parser.buildCalendarUrl(provider, event);
    window.open(calUrl, '_blank', 'noopener,noreferrer');
  }

  function getNextHalfHourMs() {
    const d = new Date();
    d.setSeconds(0, 0);
    const m = d.getMinutes();
    d.setMinutes(m < 30 ? 30 : 60);
    return d.getTime();
  }

  function showToast({ category = 'normal', title, message, meetingUrl, chatName, scheduledAt, calendarEvent }) {
    const container = getToastContainer();
    const el = document.createElement('div');
    el.className = `smartwa-toast cat-${category}`;

    const header = document.createElement('div');
    header.className = 'smartwa-toast-header';

    const titleEl = document.createElement('div');
    titleEl.className = 'smartwa-toast-title';
    titleEl.textContent = escapeText(title || 'Refined WhatsApp Alert');

    const closeBtn = document.createElement('button');
    closeBtn.className = 'smartwa-toast-close';
    closeBtn.type = 'button';
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', () => el.remove());

    header.appendChild(titleEl);
    header.appendChild(closeBtn);
    el.appendChild(header);

    if (message) {
      const body = document.createElement('div');
      body.className = 'smartwa-toast-body';
      body.textContent = escapeText(message);
      el.appendChild(body);
    }

    const actions = document.createElement('div');
    actions.className = 'smartwa-toast-actions';
    let hasActions = false;

    if (meetingUrl) {
      const joinLink = document.createElement('a');
      joinLink.className = 'smartwa-toast-btn meeting';
      joinLink.href = meetingUrl;
      joinLink.target = '_blank';
      joinLink.rel = 'noopener noreferrer';
      joinLink.textContent = 'Join Meeting';
      actions.appendChild(joinLink);
      hasActions = true;
    }

    if (category === 'meeting' || meetingUrl) {
      const calBtn = document.createElement('button');
      calBtn.type = 'button';
      calBtn.className = 'smartwa-toast-btn';
      calBtn.textContent = '📅 Calendar';
      calBtn.addEventListener('click', () => {
        const evt = calendarEvent || {
          title: chatName ? `Meeting with ${chatName}` : (title || 'WhatsApp Meeting'),
          details: message || '',
          url: meetingUrl || null,
          scheduledAt: Number.isFinite(scheduledAt) ? scheduledAt : Date.now() + 5 * 60 * 1000
        };
        openOneClickCalendar(evt);
      });
      actions.appendChild(calBtn);
      hasActions = true;
    }

    if (chatName) {
      const openBtn = document.createElement('button');
      openBtn.type = 'button';
      openBtn.className = 'smartwa-toast-btn primary';
      openBtn.textContent = 'Open Chat';
      openBtn.addEventListener('click', () => {
        openChatByName(chatName);
        el.remove();
      });
      actions.appendChild(openBtn);
      hasActions = true;
    }

    if (hasActions) {
      el.appendChild(actions);
    }

    container.prepend(el);
    while (container.children.length > 4) {
      container.lastChild.remove();
    }

    const ttl = category === 'meeting' || category === 'urgent' ? 14000 : 7500;
    setTimeout(() => {
      if (el.isConnected) el.remove();
    }, ttl);
  }

  // --- DOM Extractors (semantic & resilient) ---
  function getChatRows() {
    const pane = document.getElementById('pane-side');
    if (!pane) return [];
    const listItems = pane.querySelectorAll('[role="listitem"], [role="row"]');
    if (listItems.length > 0) return Array.from(listItems);
    return Array.from(pane.querySelectorAll('[data-testid="cell-frame-container"]'));
  }

  function extractRowInfo(row) {
    const titleEl =
      row.querySelector('[data-testid="cell-frame-title"] span[title]') ||
      row.querySelector('span[title][dir="auto"]') ||
      row.querySelector('span[title]');
    const title = titleEl ? (titleEl.getAttribute('title') || titleEl.textContent || '').trim() : '';
    if (!title) return null;

    const previewEl =
      row.querySelector('[data-testid="last-msg-status"] + span') ||
      row.querySelector('span[data-testid="last-msg-text"]') ||
      row.querySelector('div[role="gridcell"] ~ div span[title]') ||
      Array.from(row.querySelectorAll('span[dir="ltr"], span[dir="auto"]')).find(
        (el) => el !== titleEl && el.textContent.trim() && !el.querySelector('span[title]')
      );
    const preview = previewEl ? (previewEl.getAttribute('title') || previewEl.textContent || '').trim() : '';

    const unreadEl = row.querySelector(
      '[aria-label*="unread" i], [data-testid="icon-unread-count"], span[aria-label*="message" i]'
    );
    const hasUnread = Boolean(unreadEl && /\d|unread/i.test((unreadEl.getAttribute('aria-label') || '') + unreadEl.textContent));

    return { row, title, key: Constants.normalizeKey(title), preview, hasUnread };
  }

  function getActiveChatTitle() {
    const header = document.querySelector('#main header');
    if (!header) return '';
    const el =
      header.querySelector('[data-testid="conversation-info-header-chat-title"]') ||
      header.querySelector('span[dir="auto"]');
    return el ? (el.textContent || '').trim() : '';
  }

  function openChatByName(targetName) {
    const targetKey = Constants.normalizeKey(targetName);
    if (!targetKey) return false;
    const rows = getChatRows();
    for (const row of rows) {
      const info = extractRowInfo(row);
      if (info && info.key === targetKey) {
        row.scrollIntoView({ block: 'center', behavior: 'smooth' });
        const clickable = row.querySelector('[data-testid="cell-frame-container"]') || row;
        clickable.click();
        return true;
      }
    }
    // Partial match fallback
    for (const row of rows) {
      const info = extractRowInfo(row);
      if (info && (info.key.includes(targetKey) || targetKey.includes(info.key))) {
        row.scrollIntoView({ block: 'center', behavior: 'smooth' });
        const clickable = row.querySelector('[data-testid="cell-frame-container"]') || row;
        clickable.click();
        return true;
      }
    }
    return false;
  }

  // --- Dispatch message to background ---
  function reportIncoming(sender, text) {
    const senderKey = Constants.normalizeKey(sender);
    if (!senderKey || !text || isDuplicate(senderKey, text)) return;

    chrome.runtime.sendMessage(
      { type: 'INCOMING_MESSAGE', sender, text },
      (res) => {
        if (chrome.runtime.lastError || !res || !res.ok || !res.decision) return;
        const d = res.decision;
        if (d.shouldToast) {
          const meta = Constants.CATEGORY_META[d.category] || Constants.CATEGORY_META.normal;
          const scheduledAt = res.meeting && res.meeting.scheduledAt
            ? res.meeting.scheduledAt
            : (d.parsed && d.parsed.timeInfo ? d.parsed.timeInfo.scheduledAt : null);
          showToast({
            category: d.category,
            title: `${meta.icon} ${meta.label}: ${d.sender}`,
            message: d.text.slice(0, 140),
            meetingUrl: d.parsed && d.parsed.meetingUrl,
            chatName: d.sender,
            scheduledAt,
            calendarEvent: d.category === 'meeting'
              ? {
                  title: `${(d.parsed && d.parsed.platform) || 'Meeting'} with ${d.sender}`,
                  details: d.text.slice(0, 300),
                  url: d.parsed && d.parsed.meetingUrl,
                  scheduledAt: scheduledAt || Date.now() + 5 * 60 * 1000
                }
              : null
          });
        }
      }
    );
  }

  // --- Filter Bar UI ---
  function computeFilterCounts() {
    const vipKeys = new Set(
      Object.entries(state.contacts)
        .filter(([, c]) => c && c.tier === 'vip')
        .map(([k]) => k)
    );
    const meetingKeys = new Set(
      state.meetings.filter((m) => !m.dismissed).map((m) => m.senderKey)
    );
    const needsReplyKeys = new Set(
      state.needsReply.filter((nr) => !nr.done).map((nr) => nr.senderKey)
    );
    const snoozedKeys = new Set(
      state.snoozes.filter((s) => !s.done).map((s) => s.senderKey)
    );
    const waitingKeys = new Set(
      (state.waitingOn || []).filter((w) => !w.resolved).map((w) => w.senderKey)
    );
    return { vipKeys, meetingKeys, needsReplyKeys, snoozedKeys, waitingKeys };
  }

  function applyChatFilter() {
    const rows = getChatRows();
    const { vipKeys, meetingKeys, needsReplyKeys, snoozedKeys, waitingKeys } = computeFilterCounts();

    for (const row of rows) {
      if (activeFilter === 'all') {
        row.classList.remove('smartwa-chat-hidden');
        continue;
      }
      const info = extractRowInfo(row);
      if (!info) {
        row.classList.remove('smartwa-chat-hidden');
        continue;
      }

      let show = true;
      if (activeFilter === 'vip') show = vipKeys.has(info.key);
      else if (activeFilter === 'meetings') {
        const parsed = Parser.parseMessage(info.preview, { keywords: state.settings.keywords });
        show = meetingKeys.has(info.key) || parsed.isMeeting;
      } else if (activeFilter === 'reply') {
        show = needsReplyKeys.has(info.key);
      } else if (activeFilter === 'snoozed') {
        show = snoozedKeys.has(info.key);
      } else if (activeFilter === 'waiting') {
        show = waitingKeys.has(info.key);
      } else if (activeFilter.startsWith('folder:')) {
        const fid = activeFilter.slice('folder:'.length);
        const c = state.contacts[info.key];
        show = Boolean(c && Array.isArray(c.folders) && c.folders.includes(fid));
      }
      row.classList.toggle('smartwa-chat-hidden', !show);
    }

    updateFilterBarUI();
  }

  let filterResizeObserver = null;
  let filterTrackDragging = false;
  let filterTrackDragged = false;

  function updateFilterScrollButtons(bar) {
    if (!bar) return;
    const row = bar.querySelector('.smartwa-filter-row');
    const track = bar.querySelector('.smartwa-filter-track');
    const leftBtn = bar.querySelector('.smartwa-scroll-btn.left');
    const rightBtn = bar.querySelector('.smartwa-scroll-btn.right');
    if (!row || !track) return;

    const maxScroll = Math.max(0, track.scrollWidth - track.clientWidth);
    const hasLeft = track.scrollLeft > 4;
    const hasRight = maxScroll > 4 && track.scrollLeft < maxScroll - 4;

    row.classList.toggle('has-left', hasLeft);
    row.classList.toggle('has-right', hasRight);
    if (leftBtn) leftBtn.classList.toggle('is-visible', hasLeft);
    if (rightBtn) rightBtn.classList.toggle('is-visible', hasRight);
  }

  function syncFolderFilterPills(bar) {
    if (!bar) return;
    const track = bar.querySelector('.smartwa-filter-track') || bar;
    const folders = Array.isArray(state.folders) ? state.folders : [];
    const folderItems = folders.map((f) => {
      const num = Object.values(state.contacts || {}).filter(
        (c) => c && Array.isArray(c.folders) && c.folders.includes(f.id)
      ).length;
      return { f, num };
    });
    const sig = JSON.stringify(
      folderItems.map(({ f, num }) => [f.id, f.name, f.icon, f.color, f.allowInFocus ? 1 : 0, num])
    );

    if (bar.dataset.folderSig !== sig) {
      bar.dataset.folderSig = sig;
      track.querySelectorAll('[data-folder-pill="1"]').forEach((n) => n.remove());

      for (const { f, num } of folderItems) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'smartwa-pill is-folder';
        btn.setAttribute('data-filter', `folder:${f.id}`);
        btn.setAttribute('data-folder-pill', '1');
        if (f.allowInFocus) btn.title = `${f.name} (breaks through Focus Mode)`;

        const dot = document.createElement('span');
        dot.className = 'smartwa-folder-dot';
        dot.style.background = f.color || '#38bdf8';
        btn.appendChild(dot);

        btn.appendChild(document.createTextNode(`${f.icon || '📁'} ${f.name}`));

        const count = document.createElement('span');
        count.className = 'smartwa-pill-count';
        count.textContent = num > 0 ? String(num) : '';
        count.style.display = num > 0 ? 'inline-flex' : 'none';
        btn.appendChild(count);

        btn.addEventListener('click', () => {
          if (filterTrackDragged) return;
          activeFilter = `folder:${f.id}`;
          applyChatFilter();
          btn.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' });
        });
        track.appendChild(btn);
      }
    }

    track.querySelectorAll('[data-folder-pill="1"]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.getAttribute('data-filter') === activeFilter);
    });
    requestAnimationFrame(() => updateFilterScrollButtons(bar));
  }

  function updateFilterBarUI() {
    const bar = document.getElementById('smartwa-filter-bar');
    if (!bar) return;

    syncFolderFilterPills(bar);

    const { vipKeys, meetingKeys, needsReplyKeys, snoozedKeys, waitingKeys } = computeFilterCounts();
    const countMap = {
      all: null,
      vip: vipKeys.size,
      meetings: meetingKeys.size,
      reply: needsReplyKeys.size,
      waiting: waitingKeys.size,
      snoozed: snoozedKeys.size
    };

    bar.querySelectorAll('[data-filter]').forEach((btn) => {
      const f = btn.getAttribute('data-filter');
      btn.classList.toggle('is-active', f === activeFilter);
      if (f && f.startsWith('folder:')) return;
      const countEl = btn.querySelector('.smartwa-pill-count');
      if (countEl) {
        const c = countMap[f];
        countEl.textContent = c > 0 ? String(c) : '';
        countEl.style.display = c > 0 ? 'inline-flex' : 'none';
      }
    });

    const focusBtn = bar.querySelector('[data-action="focus"]');
    if (focusBtn) {
      const sprintRemMs = state.focusTimerEnd ? state.focusTimerEnd - Date.now() : 0;
      const isFocus = Boolean(state.settings.focusMode);
      focusBtn.classList.toggle('is-focus-on', isFocus);
      if (isFocus && sprintRemMs > 0) {
        focusBtn.textContent = `🎯 ${Math.max(1, Math.ceil(sprintRemMs / 60000))}m`;
      } else {
        focusBtn.textContent = isFocus ? '🎯 Focus ON' : 'Focus';
      }
    }

    const blurBtn = bar.querySelector('[data-action="blur"]');
    if (blurBtn) {
      blurBtn.classList.toggle('is-blur-on', Boolean(state.settings.privacyBlur));
    }
  }

  function ensureFilterBar() {
    const pane = document.getElementById('pane-side');
    if (!pane || !pane.parentElement) return;
    if (document.getElementById('smartwa-filter-bar')) return;

    const bar = document.createElement('div');
    bar.id = 'smartwa-filter-bar';

    // Row 1: Scrollable filter & folder pills with left/right arrows
    const filterRow = document.createElement('div');
    filterRow.className = 'smartwa-filter-row';

    const leftBtn = document.createElement('button');
    leftBtn.type = 'button';
    leftBtn.className = 'smartwa-scroll-btn left';
    leftBtn.setAttribute('aria-label', 'Scroll filters left');
    leftBtn.textContent = '‹';

    const track = document.createElement('div');
    track.className = 'smartwa-filter-track';

    const rightBtn = document.createElement('button');
    rightBtn.type = 'button';
    rightBtn.className = 'smartwa-scroll-btn right';
    rightBtn.setAttribute('aria-label', 'Scroll filters right');
    rightBtn.textContent = '›';

    const filters = [
      { id: 'all', label: 'All' },
      { id: 'vip', label: '★ VIP' },
      { id: 'meetings', label: 'Meetings' },
      { id: 'reply', label: 'Reply' },
      { id: 'waiting', label: 'Waiting' },
      { id: 'snoozed', label: 'Snoozed' }
    ];

    for (const f of filters) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'smartwa-pill';
      btn.setAttribute('data-filter', f.id);
      btn.textContent = f.label;
      if (f.id !== 'all') {
        const count = document.createElement('span');
        count.className = 'smartwa-pill-count';
        count.style.display = 'none';
        btn.appendChild(count);
      }
      btn.addEventListener('click', () => {
        if (filterTrackDragged) return;
        activeFilter = f.id;
        applyChatFilter();
        btn.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' });
      });
      track.appendChild(btn);
    }

    leftBtn.addEventListener('click', () => {
      track.scrollBy({ left: -160, behavior: 'smooth' });
    });
    rightBtn.addEventListener('click', () => {
      track.scrollBy({ left: 160, behavior: 'smooth' });
    });

    // Convert vertical mouse wheel to horizontal scroll over the filter track
    track.addEventListener('wheel', (e) => {
      if (track.scrollWidth > track.clientWidth + 1 && Math.abs(e.deltaY) >= Math.abs(e.deltaX)) {
        e.preventDefault();
        track.scrollLeft += e.deltaY;
      }
    }, { passive: false });

    // Smooth click-and-drag scrolling with click guard
    let startX = 0;
    let startScrollLeft = 0;
    track.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      filterTrackDragging = true;
      filterTrackDragged = false;
      startX = e.clientX;
      startScrollLeft = track.scrollLeft;
    });
    const onMouseMove = (e) => {
      if (!filterTrackDragging) return;
      const dx = e.clientX - startX;
      if (Math.abs(dx) > 5) {
        filterTrackDragged = true;
        track.classList.add('is-dragging');
        track.scrollLeft = startScrollLeft - dx;
      }
    };
    const onMouseUp = () => {
      if (!filterTrackDragging) return;
      filterTrackDragging = false;
      track.classList.remove('is-dragging');
      if (filterTrackDragged) {
        setTimeout(() => { filterTrackDragged = false; }, 60);
      }
    };
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);

    track.addEventListener('scroll', () => updateFilterScrollButtons(bar), { passive: true });
    window.addEventListener('resize', () => updateFilterScrollButtons(bar), { passive: true });

    if (typeof ResizeObserver !== 'undefined') {
      if (filterResizeObserver) filterResizeObserver.disconnect();
      filterResizeObserver = new ResizeObserver(() => updateFilterScrollButtons(bar));
      filterResizeObserver.observe(track);
    }

    filterRow.appendChild(leftBtn);
    filterRow.appendChild(track);
    filterRow.appendChild(rightBtn);
    bar.appendChild(filterRow);

    // Row 2: Pinned always-visible quick actions
    const actionRow = document.createElement('div');
    actionRow.className = 'smartwa-action-row';

    const focusBtn = document.createElement('button');
    focusBtn.type = 'button';
    focusBtn.className = 'smartwa-pill smartwa-action-pill';
    focusBtn.setAttribute('data-action', 'focus');
    focusBtn.title = 'Toggle Focus Mode (Alt+Shift+F)';
    focusBtn.textContent = 'Focus';
    focusBtn.addEventListener('click', () => {
      chrome.runtime.sendMessage({
        type: 'UPDATE_SETTINGS',
        patch: { focusMode: !state.settings.focusMode }
      });
    });
    actionRow.appendChild(focusBtn);

    const blurBtn = document.createElement('button');
    blurBtn.type = 'button';
    blurBtn.className = 'smartwa-pill smartwa-action-pill';
    blurBtn.setAttribute('data-action', 'blur');
    blurBtn.title = 'Toggle Privacy Blur (Alt+Shift+B)';
    blurBtn.textContent = 'Blur';
    blurBtn.addEventListener('click', () => {
      const next = !state.settings.privacyBlur;
      state.settings.privacyBlur = next;
      syncPrivacyBlur();
      updateFilterBarUI();
      chrome.runtime.sendMessage({
        type: 'UPDATE_SETTINGS',
        patch: { privacyBlur: next }
      });
    });
    actionRow.appendChild(blurBtn);

    const radarBtn = document.createElement('button');
    radarBtn.type = 'button';
    radarBtn.className = 'smartwa-pill smartwa-action-pill';
    radarBtn.title = 'Open Refined WhatsApp Radar Side Panel';
    radarBtn.textContent = 'Radar';
    radarBtn.addEventListener('click', () => {
      chrome.runtime.sendMessage({ type: 'OPEN_SIDE_PANEL' }, (res) => {
        if (chrome.runtime.lastError || !res || !res.ok) {
          showToast({
            category: 'work',
            title: 'Open Side Panel',
            message: 'Click the Refined WhatsApp icon in your Chrome toolbar to open the Radar side panel.'
          });
        }
      });
    });
    actionRow.appendChild(radarBtn);

    const cmdBtn = document.createElement('button');
    cmdBtn.type = 'button';
    cmdBtn.className = 'smartwa-pill smartwa-action-pill';
    cmdBtn.title = 'Open Command Palette (Alt+K)';
    cmdBtn.textContent = '⌘ Alt+K';
    cmdBtn.addEventListener('click', () => openCommandPalette());
    actionRow.appendChild(cmdBtn);

    bar.appendChild(actionRow);

    pane.parentElement.insertBefore(bar, pane);
    updateFilterBarUI();
    renderMeetingHud();
    requestAnimationFrame(() => updateFilterScrollButtons(bar));
  }

  // --- Live Meeting Countdown HUD ---
  function formatHudCountdown(targetMs) {
    const diff = targetMs - Date.now();
    if (diff <= 60 * 1000 && diff >= -60 * 1000) return 'NOW';
    if (diff < -60 * 1000) return 'LIVE';
    const mins = Math.round(diff / 60000);
    if (mins < 60) return `in ${mins}m`;
    return `in ${Math.floor(mins / 60)}h ${mins % 60}m`;
  }

  function getUpcomingMeetingsForHud() {
    const now = Date.now();
    const list = [];
    for (const m of state.meetings || []) {
      if (!m || m.dismissed) continue;
      if (m.scheduledAt >= now - 10 * 60 * 1000 && m.scheduledAt <= now + 60 * 60 * 1000) {
        list.push({ ...m, isRecurring: false });
      }
    }
    if (Agenda && Array.isArray(state.recurringMeetings)) {
      const homeTz = state.settings && state.settings.homeTimezone ? state.settings.homeTimezone : null;
      for (const r of state.recurringMeetings) {
        if (!r || r.enabled === false) continue;
        const next = Agenda.computeNextOccurrence(r, now, homeTz);
        if (!next || dismissedRecKeys.has(`${r.id}:${next.occurrenceKey}`)) continue;
        if (next.scheduledAt >= now - 10 * 60 * 1000 && next.scheduledAt <= now + 60 * 60 * 1000) {
          list.push({
            id: r.id,
            title: `🔁 ${r.title}`,
            sender: r.chatName || 'Recurring Standup',
            url: r.url || null,
            snippet: '',
            scheduledAt: next.scheduledAt,
            dualLabel: next.dualLabel,
            isRecurring: true,
            occurrenceKey: next.occurrenceKey
          });
        }
      }
    }
    list.sort((a, b) => a.scheduledAt - b.scheduledAt);
    return list;
  }

  function renderMeetingHud() {
    const bar = document.getElementById('smartwa-filter-bar');
    const existing = document.getElementById('smartwa-meeting-hud');

    const soon = getUpcomingMeetingsForHud();

    if (!bar || !bar.parentElement || soon.length === 0) {
      if (existing) existing.remove();
      return;
    }

    const mtg = soon[0];
    let hud = existing;
    if (!hud) {
      hud = document.createElement('div');
      hud.id = 'smartwa-meeting-hud';
      bar.insertAdjacentElement('afterend', hud);
    }

    hud.textContent = '';

    const dot = document.createElement('span');
    dot.className = 'smartwa-hud-dot';
    hud.appendChild(dot);

    const info = document.createElement('div');
    info.className = 'smartwa-hud-info';

    const title = document.createElement('span');
    title.className = 'smartwa-hud-title';
    title.textContent = mtg.dualLabel ? `${mtg.title} (${mtg.dualLabel})` : mtg.title;
    info.appendChild(title);

    const badge = document.createElement('span');
    badge.className = 'smartwa-hud-badge';
    badge.textContent = formatHudCountdown(mtg.scheduledAt);
    info.appendChild(badge);
    hud.appendChild(info);

    if (mtg.url) {
      const join = document.createElement('a');
      join.className = 'smartwa-hud-join';
      join.href = mtg.url;
      join.target = '_blank';
      join.rel = 'noopener noreferrer';
      join.textContent = 'Join';
      hud.appendChild(join);
    }

    const calHudBtn = document.createElement('button');
    calHudBtn.type = 'button';
    calHudBtn.className = 'smartwa-hud-cal';
    calHudBtn.title = '1-click Add to Calendar';
    calHudBtn.textContent = '📅 Cal';
    calHudBtn.addEventListener('click', () => {
      openOneClickCalendar({
        title: mtg.title,
        details: mtg.snippet || '',
        url: mtg.url || null,
        scheduledAt: mtg.scheduledAt
      });
    });
    hud.appendChild(calHudBtn);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'smartwa-hud-close';
    closeBtn.title = 'Dismiss meeting alert';
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', async () => {
      if (mtg.isRecurring) {
        dismissedRecKeys.add(`${mtg.id}:${mtg.occurrenceKey}`);
        renderMeetingHud();
        return;
      }
      await Storage.updateMeeting(mtg.id, { dismissed: true });
      chrome.runtime.sendMessage({ type: 'CANCEL_ALARM_ENTITY', kind: 'meeting', id: mtg.id });
    });
    hud.appendChild(closeBtn);
  }

  function renderBusyQuickReplyBar() {
    const footer = document.querySelector('#main footer');
    const existing = document.getElementById('smartwa-busy-bar');
    const now = Date.now();
    const inMeeting = getUpcomingMeetingsForHud().some(
      (m) => m.scheduledAt >= now - 45 * 60 * 1000 && m.scheduledAt <= now + 15 * 60 * 1000
    );
    const isBusy = Boolean(state.settings.focusMode || inMeeting);
    const shouldShow =
      state.settings.busyQuickReplyBar !== false &&
      Boolean(footer && footer.parentElement) &&
      !busyBarDismissed &&
      isBusy;

    if (!shouldShow) {
      if (existing) existing.remove();
      return;
    }

    let bar = existing;
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'smartwa-busy-bar';
      footer.parentElement.insertBefore(bar, footer);
    }

    bar.textContent = '';
    const lbl = document.createElement('span');
    lbl.className = 'smartwa-busy-label';
    lbl.textContent = inMeeting ? '📅 In a call' : '🎯 Focus';
    bar.appendChild(lbl);

    const templates = [
      { label: 'Back soon', text: 'In a call — back at {{focus_end}}.' },
      { label: 'After call', text: 'Saw this {{name}}, replying right after my call.' },
      { label: 'Propose time', text: 'Can we sync at {{their_time}} ({{my_time}})?' }
    ];

    for (const tpl of templates) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'smartwa-busy-chip';
      const expanded = resolveSnippetText(tpl.text);
      chip.title = expanded;
      chip.textContent = tpl.label;
      chip.addEventListener('click', () => {
        insertTextIntoCompose(expanded);
      });
      bar.appendChild(chip);
    }

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'smartwa-hud-close';
    closeBtn.title = 'Hide quick-reply bar for this session';
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', () => {
      busyBarDismissed = true;
      bar.remove();
    });
    bar.appendChild(closeBtn);
  }

  // --- 1-Click Catch-Up Digest Overlay ---
  function insertTextIntoCompose(text) {
    const box = getComposeBox();
    if (!box || !text) return false;
    box.focus();
    try {
      document.execCommand('insertText', false, text);
    } catch (_) {
      box.textContent = (box.textContent || '') + text;
    }
    box.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  }

  function scrapeVisibleMainMessages() {
    const main = document.getElementById('main');
    if (!main) return [];
    const nodes = Array.from(main.querySelectorAll('.message-in, .message-out')).slice(-80);
    const out = [];

    for (const el of nodes) {
      const isOutgoing = el.classList.contains('message-out');
      const copyable = el.querySelector('[data-pre-plain-text]');
      const preAttr = copyable ? copyable.getAttribute('data-pre-plain-text') : '';
      const meta = Digest && Digest.parseWhatsAppPrePlainText
        ? Digest.parseWhatsAppPrePlainText(preAttr)
        : { timestamp: null, sender: '' };
      const text = extractMessageText(el);
      if (!text) continue;

      out.push({
        isOutgoing,
        sender: isOutgoing ? 'You' : (meta.sender || activeChatTitle || 'Unknown'),
        timestamp: meta.timestamp,
        text
      });
    }
    return out;
  }

  function makeDigestTaskButton(title, chatName, priority = 'normal') {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'smartwa-digest-task-btn';
    btn.textContent = '+ Task';
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      chrome.runtime.sendMessage({
        type: 'CREATE_TASK',
        title: String(title || '').slice(0, 220),
        chatName: chatName || '',
        priority
      }, () => {
        btn.textContent = '✓ Added';
        btn.disabled = true;
      });
    });
    return btn;
  }

  function exportActiveChatMarkdown(chatName, messages) {
    if (!Digest || !Digest.formatTranscriptMarkdown) return;
    const targetName = chatName || activeChatTitle || getActiveChatTitle() || 'WhatsApp Chat';
    const list = Array.isArray(messages) ? messages : scrapeVisibleMainMessages();
    const md = Digest.formatTranscriptMarkdown(targetName, list);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${sanitizeFilename(targetName)}-transcript-${new Date().toISOString().slice(0, 10)}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast({
      category: 'work',
      title: '📄 Transcript exported',
      message: `Saved ${list.length} messages from ${targetName} as Markdown.`
    });
  }

  function renderDigestSection(parent, title, items, itemClass, renderContent) {
    if (!items || items.length === 0) return;
    const sec = document.createElement('div');
    sec.className = 'smartwa-digest-section';

    const hdr = document.createElement('div');
    hdr.className = 'smartwa-digest-sec-title';
    hdr.textContent = title;
    sec.appendChild(hdr);

    for (const item of items) {
      const row = document.createElement('div');
      row.className = `smartwa-digest-item${itemClass ? ` ${itemClass}` : ''}`;
      renderContent(row, item);
      sec.appendChild(row);
    }
    parent.appendChild(sec);
  }

  function openDigestOverlay() {
    const existing = document.getElementById('smartwa-digest-overlay');
    if (existing) {
      existing.remove();
      return;
    }
    if (!Digest) return;

    const chatName = activeChatTitle || getActiveChatTitle() || 'Chat';
    const messages = scrapeVisibleMainMessages();
    const tzInfo = getChatTimezoneInfo(chatName);
    const digest = Digest.buildLocalDigest(messages, {
      keywords: state.settings.keywords,
      myName: state.settings.myName,
      defaultTimeZone: tzInfo.timeZone,
      localTimeZone: tzInfo.localTimeZone
    });

    const overlay = document.createElement('div');
    overlay.id = 'smartwa-digest-overlay';

    const head = document.createElement('div');
    head.className = 'smartwa-digest-head';

    const title = document.createElement('div');
    title.className = 'smartwa-digest-title';
    title.textContent = `Catch-Up: ${chatName}`;
    head.appendChild(title);

    const headActions = document.createElement('div');
    headActions.className = 'smartwa-digest-head-actions';

    const exportBtn = document.createElement('button');
    exportBtn.type = 'button';
    exportBtn.className = 'smartwa-digest-export-btn';
    exportBtn.title = 'Export visible chat transcript to Markdown (.md)';
    exportBtn.textContent = '⬇ .md';
    exportBtn.addEventListener('click', () => {
      exportActiveChatMarkdown(chatName, messages);
    });
    headActions.appendChild(exportBtn);

    const aiBtn = document.createElement('button');
    aiBtn.type = 'button';
    aiBtn.className = 'smartwa-digest-ai-btn';
    aiBtn.textContent = '✨ AI Summary';
    headActions.appendChild(aiBtn);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'smartwa-toast-close';
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', () => overlay.remove());
    headActions.appendChild(closeBtn);

    head.appendChild(headActions);
    overlay.appendChild(head);

    const body = document.createElement('div');
    body.className = 'smartwa-digest-body';

    const headline = document.createElement('div');
    headline.className = 'smartwa-digest-headline';
    headline.textContent = digest.headline;
    body.appendChild(headline);

    const aiSlot = document.createElement('div');
    aiSlot.id = 'smartwa-digest-ai-slot';
    body.appendChild(aiSlot);

    aiBtn.addEventListener('click', () => {
      aiSlot.textContent = '';
      if (!state.settings.geminiApiKey) {
        const note = document.createElement('div');
        note.className = 'smartwa-digest-note';
        note.textContent = 'Optional: Add a free Gemini API key in Refined WhatsApp Side Panel → Tools → Digest & Optional AI to unlock AI summaries and suggested replies.';
        aiSlot.appendChild(note);
        return;
      }
      aiBtn.disabled = true;
      aiBtn.textContent = 'Summarizing…';
      chrome.runtime.sendMessage(
        { type: 'AI_SUMMARIZE_CHAT', chatName, messages },
        (res) => {
          aiBtn.disabled = false;
          aiBtn.textContent = '✨ AI Summary';
          aiSlot.textContent = '';
          if (chrome.runtime.lastError || !res || !res.ok) {
            const err = document.createElement('div');
            err.className = 'smartwa-digest-note';
            err.textContent = (res && res.error) || 'Could not generate AI summary.';
            aiSlot.appendChild(err);
            return;
          }
          const s = res.summary || {};
          renderDigestSection(aiSlot, 'AI Key Takeaways', s.bullets, '', (row, b) => {
            row.textContent = `• ${b}`;
          });
          renderDigestSection(aiSlot, 'Action Items', s.actionItems, 'is-meeting', (row, a) => {
            row.appendChild(makeDigestTaskButton(a, chatName, 'high'));
            row.appendChild(document.createTextNode(`✓ ${a}`));
          });
          if (Array.isArray(s.suggestedReplies) && s.suggestedReplies.length > 0) {
            const sec = document.createElement('div');
            sec.className = 'smartwa-digest-section';
            const st = document.createElement('div');
            st.className = 'smartwa-digest-sec-title';
            st.textContent = 'Click to Insert Reply';
            sec.appendChild(st);
            const chips = document.createElement('div');
            chips.className = 'smartwa-digest-replies';
            for (const reply of s.suggestedReplies) {
              const chip = document.createElement('button');
              chip.type = 'button';
              chip.className = 'smartwa-reply-chip';
              chip.textContent = reply;
              chip.addEventListener('click', () => {
                insertTextIntoCompose(reply);
                overlay.remove();
              });
              chips.appendChild(chip);
            }
            sec.appendChild(chips);
            aiSlot.appendChild(sec);
          }
        }
      );
    });

    renderDigestSection(body, `Meetings (${digest.meetings.length})`, digest.meetings, 'is-meeting', (row, m) => {
      const s = document.createElement('span');
      s.className = 'smartwa-digest-sender';
      s.textContent = `${m.sender}:`;
      row.appendChild(s);
      row.appendChild(document.createTextNode(` ${m.text}`));

      const mActs = document.createElement('div');
      mActs.className = 'smartwa-digest-mtg-actions';
      if (m.url) {
        const link = document.createElement('a');
        link.className = 'smartwa-msg-cal-btn secondary';
        link.href = m.url;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.textContent = `Join ${m.platform || 'Meeting'}${m.timeLabel ? ` (${m.timeLabel})` : ''} ↗`;
        mActs.appendChild(link);
      }
      const calBtn = document.createElement('button');
      calBtn.type = 'button';
      calBtn.className = 'smartwa-msg-cal-btn';
      calBtn.textContent = '📅 Add to Calendar';
      calBtn.addEventListener('click', () => {
        openOneClickCalendar({
          title: `${m.platform || 'Meeting'} with ${m.sender}`,
          details: m.text,
          url: m.url || null,
          scheduledAt: Number.isFinite(m.scheduledAt) ? m.scheduledAt : getNextHalfHourMs()
        });
      });
      mActs.appendChild(calBtn);
      row.appendChild(mActs);
    });

    renderDigestSection(body, `Urgent (${digest.urgent.length})`, digest.urgent, 'is-urgent', (row, u) => {
      row.appendChild(makeDigestTaskButton(u.text, chatName, 'high'));
      const s = document.createElement('span');
      s.className = 'smartwa-digest-sender';
      s.textContent = `${u.sender}:`;
      row.appendChild(s);
      row.appendChild(document.createTextNode(` ${u.text}`));
    });

    renderDigestSection(body, `Mentions (${digest.mentions.length})`, digest.mentions, 'is-mention', (row, m) => {
      const s = document.createElement('span');
      s.className = 'smartwa-digest-sender';
      s.textContent = `${m.sender}:`;
      row.appendChild(s);
      row.appendChild(document.createTextNode(` ${m.text}`));
    });

    renderDigestSection(body, `Unanswered Questions (${digest.questions.length})`, digest.questions, 'is-question', (row, q) => {
      row.appendChild(makeDigestTaskButton(q.text, chatName, 'normal'));
      const s = document.createElement('span');
      s.className = 'smartwa-digest-sender';
      s.textContent = `${q.sender}:`;
      row.appendChild(s);
      row.appendChild(document.createTextNode(` ${q.text}`));
    });

    renderDigestSection(body, `Links Shared (${digest.links.length})`, digest.links, '', (row, l) => {
      const s = document.createElement('span');
      s.className = 'smartwa-digest-sender';
      s.textContent = `${l.sender}: `;
      row.appendChild(s);
      const a = document.createElement('a');
      a.className = 'smartwa-digest-link';
      a.href = l.url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = l.url;
      row.appendChild(a);
    });

    if (digest.topSenders.length > 1) {
      const sec = document.createElement('div');
      sec.className = 'smartwa-digest-section';
      const st = document.createElement('div');
      st.className = 'smartwa-digest-sec-title';
      st.textContent = 'Most Active';
      sec.appendChild(st);
      const pills = document.createElement('div');
      pills.className = 'smartwa-digest-senders';
      for (const ts of digest.topSenders) {
        const pill = document.createElement('span');
        pill.className = 'smartwa-sender-pill';
        pill.textContent = `${ts.sender} (${ts.count})`;
        pills.appendChild(pill);
      }
      sec.appendChild(pills);
      body.appendChild(sec);
    }

    if (messages.length === 0) {
      const tip = document.createElement('div');
      tip.className = 'smartwa-digest-note';
      tip.textContent = 'Scroll up inside this chat to load messages, then click Digest again.';
      body.appendChild(tip);
    }

    overlay.appendChild(body);
    document.body.appendChild(overlay);
  }

  // --- Spotlight Command Palette (Alt+K) ---
  function closeCommandPalette() {
    const bd = document.getElementById('smartwa-cmd-backdrop');
    if (bd) bd.remove();
  }

  function buildCommandItems(query) {
    const q = String(query || '').trim().toLowerCase();
    const items = [];
    const activeChat = activeChatTitle || getActiveChatTitle() || '';
    const hasSprint = Boolean(state.focusTimerEnd && state.focusTimerEnd > Date.now());

    // Actions
    const actions = [
      {
        group: 'Actions',
        label: state.settings.focusMode ? 'Turn Focus Mode OFF' : 'Turn Focus Mode ON',
        sub: 'Alt+Shift+F',
        run: () => chrome.runtime.sendMessage({ type: 'UPDATE_SETTINGS', patch: { focusMode: !state.settings.focusMode } })
      },
      hasSprint
        ? {
            group: 'Actions',
            label: 'Stop Active Focus Sprint',
            sub: `${Math.max(1, Math.ceil((state.focusTimerEnd - Date.now()) / 60000))}m left`,
            run: () => chrome.runtime.sendMessage({ type: 'STOP_FOCUS_TIMER' })
          }
        : {
            group: 'Actions',
            label: 'Start 25m Focus Sprint',
            sub: 'Pomodoro',
            run: () => chrome.runtime.sendMessage({ type: 'START_FOCUS_TIMER', minutes: 25 })
          },
      {
        group: 'Actions',
        label: 'Start 45m Deep Work Sprint',
        sub: 'Timed Focus',
        run: () => chrome.runtime.sendMessage({ type: 'START_FOCUS_TIMER', minutes: 45 })
      },
      {
        group: 'Actions',
        label: state.settings.privacyBlur ? 'Turn Privacy Blur OFF' : 'Turn Privacy Blur ON',
        sub: 'Alt+Shift+B',
        run: () => chrome.runtime.sendMessage({ type: 'UPDATE_SETTINGS', patch: { privacyBlur: !state.settings.privacyBlur } })
      }
    ];

    if (activeChat) {
      actions.push({
        group: 'Actions',
        label: `Catch-Up Digest: ${activeChat}`,
        sub: 'Summarize chat',
        run: () => openDigestOverlay()
      });
      actions.push({
        group: 'Actions',
        label: `📄 Export Transcript (.md): ${activeChat}`,
        sub: 'Markdown',
        run: () => exportActiveChatMarkdown(activeChat)
      });
      actions.push({
        group: 'Actions',
        label: `📅 Add Meeting to Calendar: ${activeChat}`,
        sub: '1-click Calendar',
        run: () => {
          const key = Constants.normalizeKey(activeChat);
          const match = (state.meetings || []).find((m) => !m.dismissed && m.senderKey === key);
          openOneClickCalendar(
            match
              ? { title: match.title, details: match.snippet || '', url: match.url || null, scheduledAt: match.scheduledAt }
              : { title: `Meeting with ${activeChat}`, details: '', url: null, scheduledAt: getNextHalfHourMs() }
          );
        }
      });
      actions.push({
        group: 'Actions',
        label: `Toggle VIP: ${activeChat}`,
        sub: 'Priority',
        run: async () => {
          const key = Constants.normalizeKey(activeChat);
          const curr = state.contacts[key];
          const nextTier = curr && curr.tier === 'vip' ? 'normal' : 'vip';
          await Storage.setContact(activeChat, { tier: nextTier });
          showToast({
            category: nextTier === 'vip' ? 'vip' : 'normal',
            title: nextTier === 'vip' ? `★ ${activeChat} marked VIP` : `${activeChat} set to Normal`
          });
        }
      });
      actions.push({
        group: 'Actions',
        label: `Snooze ${activeChat} for 30m`,
        sub: 'Reminder',
        run: () => chrome.runtime.sendMessage({ type: 'CREATE_SNOOZE', chatName: activeChat, minutes: 30, note: `Check back on ${activeChat}` })
      });
      actions.push({
        group: 'Actions',
        label: `⏳ Wait for reply (24h): ${activeChat}`,
        sub: 'Auto-cancels on reply',
        run: () => {
          chrome.runtime.sendMessage({
            type: 'CREATE_WAITING_ON',
            chatName: activeChat,
            hours: 24,
            note: `Follow up with ${activeChat}`
          });
          showToast({ category: 'work', title: `⏳ Waiting on ${activeChat}`, message: 'Will nudge you in 24h if no reply.' });
        }
      });
      actions.push({
        group: 'Actions',
        label: `🌐 Set Timezone: ${activeChat}`,
        sub: 'Cross-timezone clock',
        run: () => {
          const btn = document.querySelector('#smartwa-chat-actions [data-role="tz"]');
          if (btn) btn.click();
        }
      });
    }

    actions.push({
      group: 'Actions',
      label: `⚡ Voice Note Speed: Cycle (now ${Number(state.settings.voiceNoteSpeed) || 1}×)`,
      sub: '1× / 1.5× / 2× / 2.5× / 3×',
      run: () => cycleVoiceSpeed()
    });
    actions.push({
      group: 'Actions',
      label: 'Open Refined WhatsApp Radar Side Panel',
      sub: 'Dashboard',
      run: () => chrome.runtime.sendMessage({ type: 'OPEN_SIDE_PANEL' })
    });

    items.push(...actions);

    // Direct chat without saving contact when user types a phone number
    const directDigits = Parser.normalizePhoneNumber && Parser.normalizePhoneNumber(query);
    if (directDigits) {
      items.unshift({
        group: 'Quick Create',
        label: `📞 Chat with +${directDigits} (No Save)`,
        sub: 'Direct WhatsApp',
        run: () => chrome.runtime.sendMessage({ type: 'OPEN_DIRECT_CHAT', phone: directDigits })
      });
    }

    // Custom folders quick-filter jumps
    for (const f of Array.isArray(state.folders) ? state.folders : []) {
      items.push({
        group: 'Folders',
        label: `${f.icon || '📁'} Filter: ${f.name}`,
        sub: f.allowInFocus ? 'Breaks Focus' : 'Chat Folder',
        run: () => {
          activeFilter = `folder:${f.id}`;
          applyChatFilter();
        }
      });
    }

    // Quick task creation when query is non-empty
    if (query && query.trim().length >= 3 && !directDigits) {
      const taskTitle = query.trim();
      items.push({
        group: 'Quick Create',
        label: `Create Task: "${taskTitle}"`,
        sub: activeChat ? `from ${activeChat}` : 'Refined WhatsApp Tasks',
        run: () => {
          chrome.runtime.sendMessage({ type: 'CREATE_TASK', title: taskTitle, chatName: activeChat, priority: 'normal' });
          showToast({ category: 'work', title: '✓ Task Created', message: taskTitle });
        }
      });
    }

    // Upcoming meetings
    const now = Date.now();
    for (const m of (state.meetings || []).filter((x) => !x.dismissed && x.scheduledAt >= now - 15 * 60 * 1000).slice(0, 5)) {
      items.push({
        group: 'Meetings',
        label: m.title,
        sub: m.url ? 'Open link ↗' : m.sender,
        run: () => {
          if (m.url) window.open(m.url, '_blank', 'noopener,noreferrer');
          else openChatByName(m.sender);
        }
      });
    }

    // VIP, CRM-tagged & noted chats
    for (const c of Object.values(state.contacts || {}).filter((x) => x && (x.tier === 'vip' || (x.note && x.note.trim()) || x.role || x.company)).slice(0, 15)) {
      const crm = [c.role, c.company].filter(Boolean).join(' · ');
      const subText = [crm, c.note ? c.note.slice(0, 28) : ''].filter(Boolean).join(' — ') || 'Jump to chat';
      items.push({
        group: 'Chats',
        label: `${c.tier === 'vip' ? '★ ' : ''}${c.name}`,
        sub: subText,
        run: () => openChatByName(c.name)
      });
    }

    // Quick reply snippets
    for (const s of (state.settings.snippets || []).slice(0, 8)) {
      const expanded = resolveSnippetText(s.text);
      items.push({
        group: 'Snippets',
        label: `${s.trigger}`,
        sub: expanded,
        run: () => insertTextIntoCompose(expanded)
      });
    }

    if (!q) return items.slice(0, 18);
    return items.filter((it) =>
      it.group === 'Quick Create' ||
      it.label.toLowerCase().includes(q) ||
      String(it.sub || '').toLowerCase().includes(q) ||
      it.group.toLowerCase().includes(q)
    ).slice(0, 18);
  }

  function openCommandPalette() {
    if (document.getElementById('smartwa-cmd-backdrop')) {
      closeCommandPalette();
      return;
    }

    let selectedIdx = 0;
    let currentItems = [];

    const backdrop = document.createElement('div');
    backdrop.id = 'smartwa-cmd-backdrop';
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) closeCommandPalette();
    });

    const palette = document.createElement('div');
    palette.id = 'smartwa-cmd-palette';

    const searchRow = document.createElement('div');
    searchRow.className = 'smartwa-cmd-search-row';

    const input = document.createElement('input');
    input.id = 'smartwa-cmd-input';
    input.type = 'text';
    input.placeholder = 'Search actions, VIP chats, meetings, snippets, or type a new task...';
    searchRow.appendChild(input);

    const kbd = document.createElement('span');
    kbd.className = 'smartwa-cmd-kbd';
    kbd.textContent = 'Alt+K';
    searchRow.appendChild(kbd);
    palette.appendChild(searchRow);

    const listEl = document.createElement('div');
    listEl.id = 'smartwa-cmd-list';
    palette.appendChild(listEl);

    const footer = document.createElement('div');
    footer.className = 'smartwa-cmd-footer';
    footer.textContent = '↑↓ Navigate  ·  Enter Run  ·  Esc Close';
    palette.appendChild(footer);

    function renderList() {
      currentItems = buildCommandItems(input.value);
      if (selectedIdx >= currentItems.length) selectedIdx = Math.max(0, currentItems.length - 1);
      listEl.textContent = '';

      let lastGroup = '';
      currentItems.forEach((item, idx) => {
        if (item.group !== lastGroup) {
          lastGroup = item.group;
          const grp = document.createElement('div');
          grp.className = 'smartwa-cmd-group';
          grp.textContent = item.group;
          listEl.appendChild(grp);
        }
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `smartwa-cmd-item${idx === selectedIdx ? ' is-selected' : ''}`;

        const lbl = document.createElement('span');
        lbl.textContent = item.label;
        btn.appendChild(lbl);

        if (item.sub) {
          const sub = document.createElement('span');
          sub.className = 'smartwa-cmd-item-sub';
          sub.textContent = item.sub;
          btn.appendChild(sub);
        }

        btn.addEventListener('click', () => {
          closeCommandPalette();
          item.run();
        });
        listEl.appendChild(btn);
      });
    }

    input.addEventListener('input', () => {
      selectedIdx = 0;
      renderList();
    });

    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        selectedIdx = currentItems.length ? (selectedIdx + 1) % currentItems.length : 0;
        renderList();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        selectedIdx = currentItems.length ? (selectedIdx - 1 + currentItems.length) % currentItems.length : 0;
        renderList();
      } else if (e.key === 'Enter' && currentItems[selectedIdx]) {
        e.preventDefault();
        const chosen = currentItems[selectedIdx];
        closeCommandPalette();
        chosen.run();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        closeCommandPalette();
      }
    });

    backdrop.appendChild(palette);
    document.body.appendChild(backdrop);
    renderList();
    setTimeout(() => input.focus(), 10);
  }

  // --- Active Chat Header Controls ---
  let toolbarResizeObserver = null;

  function closePopovers() {
    document.querySelectorAll('.smartwa-popover').forEach((el) => el.remove());
    openPopover = null;
  }

  function mountAnchoredPopover(anchorBtn, pop) {
    document.body.appendChild(pop);
    const rect = anchorBtn.getBoundingClientRect();
    const popRect = pop.getBoundingClientRect();
    const maxLeft = Math.max(10, window.innerWidth - popRect.width - 10);
    const left = Math.max(10, Math.min(rect.left, maxLeft));
    let top = rect.bottom + 6;
    if (top + popRect.height > window.innerHeight - 10 && rect.top - popRect.height - 6 > 10) {
      top = rect.top - popRect.height - 6;
    }
    pop.style.left = `${left}px`;
    pop.style.top = `${top}px`;
  }

  function updateToolbarScrollButtons(wrap) {
    if (!wrap) return;
    const track = wrap.querySelector('.smartwa-tb-track');
    const leftBtn = wrap.querySelector('.smartwa-scroll-btn.left');
    const rightBtn = wrap.querySelector('.smartwa-scroll-btn.right');
    if (!track) return;
    const maxScroll = Math.max(0, track.scrollWidth - track.clientWidth);
    const hasLeft = track.scrollLeft > 4;
    const hasRight = maxScroll > 4 && track.scrollLeft < maxScroll - 4;
    wrap.classList.toggle('has-left', hasLeft);
    wrap.classList.toggle('has-right', hasRight);
    if (leftBtn) leftBtn.classList.toggle('is-visible', hasLeft);
    if (rightBtn) rightBtn.classList.toggle('is-visible', hasRight);
  }

  function getSoundButtonLabel(soundId) {
    if (!soundId || soundId === 'default') return '🔔 Auto';
    if (soundId === 'silent') return '🔇 Silent';
    if (Constants.isCustomSound(soundId)) {
      const tid = Constants.getCustomSoundId(soundId);
      const track = (state.customSounds || []).find((t) => t.id === tid);
      return track ? `🎵 ${track.name}` : '🎵 Custom';
    }
    const found = Constants.SOUNDS[soundId];
    return `🔔 ${found ? found.label : soundId}`;
  }

  function renderNoteBanner(chatName) {
    const main = document.getElementById('main');
    const existing = document.getElementById('smartwa-note-banner');
    if (!main || !chatName) {
      if (existing) existing.remove();
      return;
    }
    const key = Constants.normalizeKey(chatName);
    const contact = state.contacts[key];
    const note = contact && contact.note ? contact.note.trim() : '';
    const role = contact && contact.role ? contact.role.trim() : '';
    const company = contact && contact.company ? contact.company.trim() : '';
    if (!note && !role && !company) {
      if (existing) existing.remove();
      return;
    }
    const toolbar = document.getElementById('smartwa-chat-actions');
    const anchor = toolbar && main.contains(toolbar) ? toolbar : main.querySelector('header');
    if (!anchor || !anchor.parentElement) return;

    let banner = existing;
    if (!banner) {
      banner = document.createElement('div');
      banner.id = 'smartwa-note-banner';
    }
    if (anchor.nextElementSibling !== banner) {
      anchor.insertAdjacentElement('afterend', banner);
    }
    banner.textContent = '';
    if (role || company) {
      const crm = document.createElement('span');
      crm.className = 'smartwa-crm-pill';
      crm.textContent = `💼 ${[role, company].filter(Boolean).join(' · ')}`;
      banner.appendChild(crm);
    }
    if (note) {
      const tag = document.createElement('span');
      tag.className = 'smartwa-note-tag';
      tag.textContent = 'Note';
      const text = document.createElement('span');
      text.textContent = note;
      banner.appendChild(tag);
      banner.appendChild(text);
    }
  }

  function ensureChatHeaderActions() {
    const header = document.querySelector('#main header');
    if (!header || !header.parentElement) {
      activeChatTitle = '';
      renderNoteBanner('');
      return;
    }
    const chatName = getActiveChatTitle();
    if (!chatName) return;

    const existing = document.getElementById('smartwa-chat-actions');
    if (existing && activeChatTitle === chatName) {
      if (header.nextElementSibling !== existing) {
        header.insertAdjacentElement('afterend', existing);
      }
      syncHeaderActionValues(existing, chatName);
      renderNoteBanner(chatName);
      return;
    }

    closePopovers();
    if (existing) existing.remove();
    activeChatTitle = chatName;

    const wrap = document.createElement('div');
    wrap.id = 'smartwa-chat-actions';

    const leftBtn = document.createElement('button');
    leftBtn.type = 'button';
    leftBtn.className = 'smartwa-scroll-btn left';
    leftBtn.setAttribute('aria-label', 'Scroll chat tools left');
    leftBtn.textContent = '‹';

    const track = document.createElement('div');
    track.className = 'smartwa-tb-track';

    const rightBtn = document.createElement('button');
    rightBtn.type = 'button';
    rightBtn.className = 'smartwa-scroll-btn right';
    rightBtn.setAttribute('aria-label', 'Scroll chat tools right');
    rightBtn.textContent = '›';

    leftBtn.addEventListener('click', () => track.scrollBy({ left: -160, behavior: 'smooth' }));
    rightBtn.addEventListener('click', () => track.scrollBy({ left: 160, behavior: 'smooth' }));
    track.addEventListener('wheel', (e) => {
      if (track.scrollWidth > track.clientWidth + 1 && Math.abs(e.deltaY) >= Math.abs(e.deltaX)) {
        e.preventDefault();
        track.scrollLeft += e.deltaY;
      }
    }, { passive: false });
    track.addEventListener('scroll', () => {
      closePopovers();
      updateToolbarScrollButtons(wrap);
    }, { passive: true });

    // VIP toggle button
    const vipBtn = document.createElement('button');
    vipBtn.type = 'button';
    vipBtn.className = 'smartwa-hdr-btn';
    vipBtn.setAttribute('data-role', 'vip');
    vipBtn.title = 'Toggle VIP priority for this chat';
    vipBtn.addEventListener('click', async () => {
      const key = Constants.normalizeKey(activeChatTitle);
      const curr = state.contacts[key];
      const nextTier = curr && curr.tier === 'vip' ? 'normal' : 'vip';
      await Storage.setContact(activeChatTitle, { tier: nextTier });
      showToast({
        category: nextTier === 'vip' ? 'vip' : 'normal',
        title: nextTier === 'vip' ? `★ ${activeChatTitle} marked VIP` : `${activeChatTitle} set to Normal`,
        message: nextTier === 'vip' ? 'Breaks through Focus Mode with your VIP chime.' : ''
      });
    });
    track.appendChild(vipBtn);

    // Compact Sound popover button (replaces wide native <select>)
    const soundBtn = document.createElement('button');
    soundBtn.type = 'button';
    soundBtn.className = 'smartwa-hdr-btn smartwa-sound-btn';
    soundBtn.setAttribute('data-role', 'sound');
    soundBtn.title = 'Custom notification sound or music for this chat';
    soundBtn.textContent = '🔔 Auto';
    soundBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (openPopover === 'sound') {
        closePopovers();
        return;
      }
      closePopovers();
      openPopover = 'sound';

      const key = Constants.normalizeKey(activeChatTitle);
      const currentSound = (state.contacts[key] && state.contacts[key].sound) || 'default';

      const pop = document.createElement('div');
      pop.className = 'smartwa-popover smartwa-sound-pop';
      const title = document.createElement('div');
      title.className = 'smartwa-popover-title';
      title.textContent = 'Notification Sound';
      pop.appendChild(title);

      const addSoundOption = (value, label) => {
        const item = document.createElement('button');
        item.type = 'button';
        item.className = `smartwa-menu-item${currentSound === value ? ' is-active' : ''}`;
        const lbl = document.createElement('span');
        lbl.textContent = label;
        item.appendChild(lbl);
        if (currentSound === value) {
          const chk = document.createElement('span');
          chk.textContent = '✓';
          item.appendChild(chk);
        }
        item.addEventListener('click', async () => {
          await Storage.setContact(activeChatTitle, { sound: value });
          if (value !== 'default' && value !== 'silent') {
            chrome.runtime.sendMessage({ type: 'PLAY_TEST_SOUND', sound: value });
          }
          closePopovers();
        });
        pop.appendChild(item);
      };

      addSoundOption('default', 'Auto (by tier)');

      const builtInHdr = document.createElement('div');
      builtInHdr.className = 'smartwa-popover-sec';
      builtInHdr.textContent = 'Built-in Tones';
      pop.appendChild(builtInHdr);
      for (const s of Constants.SOUND_LIST) {
        addSoundOption(s.id, s.label);
      }

      const customTracks = Array.isArray(state.customSounds) ? state.customSounds : [];
      if (customTracks.length > 0) {
        const customHdr = document.createElement('div');
        customHdr.className = 'smartwa-popover-sec';
        customHdr.textContent = 'Custom Music';
        pop.appendChild(customHdr);
        for (const t of customTracks) {
          addSoundOption(`custom:${t.id}`, `🎵 ${t.name}`);
        }
      }

      mountAnchoredPopover(soundBtn, pop);
    });
    track.appendChild(soundBtn);

    // Live Contact Clock & Timezone popover button
    const tzBtn = document.createElement('button');
    tzBtn.type = 'button';
    tzBtn.className = 'smartwa-hdr-btn smartwa-tz-btn';
    tzBtn.setAttribute('data-role', 'tz');
    tzBtn.title = 'Live local time & timezone for this chat';
    tzBtn.textContent = '🌐 TZ';
    tzBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (openPopover === 'tz') {
        closePopovers();
        return;
      }
      closePopovers();
      openPopover = 'tz';

      const key = Constants.normalizeKey(activeChatTitle);
      const currContact = state.contacts[key] || {};
      const info = getChatTimezoneInfo(activeChatTitle);

      const pop = document.createElement('div');
      pop.className = 'smartwa-popover smartwa-tz-pop';
      const title = document.createElement('div');
      title.className = 'smartwa-popover-title';
      title.textContent = `Timezone: ${activeChatTitle}`;
      pop.appendChild(title);

      if (Timezone && info.timeZone) {
        const theirClock = Timezone.getClockStatus(info.timeZone);
        const myClock = Timezone.getClockStatus(info.localTimeZone);
        const diff = Timezone.getOffsetDiffLabel(info.timeZone, info.localTimeZone);

        const summary = document.createElement('div');
        summary.className = 'smartwa-tz-summary';
        const line1 = document.createElement('div');
        line1.textContent = `Their time: ${theirClock.icon} ${theirClock.timeText} ${theirClock.shortZone}`;
        const line2 = document.createElement('div');
        line2.className = 'smartwa-tz-sub';
        line2.textContent = `Your time: ${myClock.timeText} ${myClock.shortZone} · ${diff} (${info.source})`;
        summary.appendChild(line1);
        summary.appendChild(line2);
        pop.appendChild(summary);
      }

      const sel = document.createElement('select');
      sel.className = 'smartwa-tz-select';
      const autoOpt = document.createElement('option');
      autoOpt.value = '';
      autoOpt.textContent = 'Auto (Folder / Local)';
      sel.appendChild(autoOpt);
      for (const z of (Timezone ? Timezone.COMMON_TIMEZONES : [])) {
        const opt = document.createElement('option');
        opt.value = z.id;
        opt.textContent = z.label;
        sel.appendChild(opt);
      }
      sel.value = currContact.timezone || '';
      sel.addEventListener('change', async () => {
        await Storage.setContact(activeChatTitle, { timezone: sel.value });
        closePopovers();
      });
      pop.appendChild(sel);

      if (Timezone && info.timeZone && info.timeZone !== info.localTimeZone) {
        const next9 = Timezone.getNextMorningMs(info.timeZone, 9);
        const label9 = Timezone.formatTimeInZone(next9, info.localTimeZone, { includeZone: true, referenceMs: Date.now() });

        const draftInput = document.createElement('input');
        draftInput.type = 'text';
        draftInput.className = 'smartwa-wait-input';
        draftInput.placeholder = 'Optional message for their 9 AM...';
        pop.appendChild(draftInput);

        const btn9 = document.createElement('button');
        btn9.type = 'button';
        btn9.className = 'smartwa-btn-primary';
        btn9.style.width = '100%';
        btn9.style.marginTop = '6px';
        btn9.textContent = `📨 Schedule for their 9 AM (${label9})`;
        btn9.addEventListener('click', () => {
          const text = draftInput.value.trim() || `Hi ${activeChatTitle.split(/\s+/)[0] || 'there'}, following up on our thread!`;
          chrome.runtime.sendMessage({
            type: 'CREATE_SCHEDULED_MESSAGE',
            chatName: activeChatTitle,
            text,
            sendAt: next9
          });
          showToast({
            category: 'work',
            title: `Draft scheduled for their 9 AM`,
            message: `Alert at ${label9} with prefilled message.`
          });
          closePopovers();
        });
        pop.appendChild(btn9);
      }

      mountAnchoredPopover(tzBtn, pop);
    });
    track.appendChild(tzBtn);

    // Subtle divider between priority/context and workflow tools
    const sep = document.createElement('span');
    sep.className = 'smartwa-tb-sep';
    sep.setAttribute('aria-hidden', 'true');
    track.appendChild(sep);

    // 1-Click Add to Calendar button
    const calBtn = document.createElement('button');
    calBtn.type = 'button';
    calBtn.className = 'smartwa-hdr-btn';
    calBtn.title = '1-click Add Meeting to Calendar';
    calBtn.textContent = '📅 Cal';
    calBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      closePopovers();
      const key = Constants.normalizeKey(activeChatTitle);
      const match = (state.meetings || []).find((m) => !m.dismissed && m.senderKey === key);
      openOneClickCalendar(
        match
          ? { title: match.title, details: match.snippet || '', url: match.url || null, scheduledAt: match.scheduledAt }
          : { title: `Meeting with ${activeChatTitle}`, details: '', url: null, scheduledAt: getNextHalfHourMs() }
      );
    });
    track.appendChild(calBtn);

    // 1-Click Catch-Up Digest button
    const digestBtn = document.createElement('button');
    digestBtn.type = 'button';
    digestBtn.className = 'smartwa-hdr-btn';
    digestBtn.title = 'Summarize recent messages in this chat or group';
    digestBtn.textContent = 'Digest';
    digestBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      closePopovers();
      openDigestOverlay();
    });
    track.appendChild(digestBtn);

    // Custom Folders popover button
    const folderBtn = document.createElement('button');
    folderBtn.type = 'button';
    folderBtn.className = 'smartwa-hdr-btn';
    folderBtn.title = 'Assign this chat to custom folders';
    folderBtn.textContent = 'Folders';
    folderBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (openPopover === 'folders') {
        closePopovers();
        return;
      }
      closePopovers();
      openPopover = 'folders';
      const key = Constants.normalizeKey(activeChatTitle);
      const assigned = new Set((state.contacts[key] && state.contacts[key].folders) || []);

      const pop = document.createElement('div');
      pop.className = 'smartwa-popover';
      const title = document.createElement('div');
      title.className = 'smartwa-popover-title';
      title.textContent = 'Assign to folders';
      pop.appendChild(title);

      const folders = Array.isArray(state.folders) ? state.folders : [];
      if (folders.length === 0) {
        const empty = document.createElement('div');
        empty.style.fontSize = '11.5px';
        empty.style.color = 'var(--smartwa-muted)';
        empty.textContent = 'No folders yet. Add one in Side Panel → Sounds.';
        pop.appendChild(empty);
      } else {
        for (const f of folders) {
          const lbl = document.createElement('label');
          lbl.className = 'smartwa-folder-check';
          const chk = document.createElement('input');
          chk.type = 'checkbox';
          chk.checked = assigned.has(f.id);
          chk.addEventListener('change', () => {
            Storage.toggleContactFolder(activeChatTitle, f.id);
          });
          lbl.appendChild(chk);
          lbl.appendChild(document.createTextNode(`${f.icon || '📁'} ${f.name}`));
          pop.appendChild(lbl);
        }
      }
      mountAnchoredPopover(folderBtn, pop);
    });
    track.appendChild(folderBtn);

    // Waiting-on-Them follow-up nudge button
    const waitBtn = document.createElement('button');
    waitBtn.type = 'button';
    waitBtn.className = 'smartwa-hdr-btn';
    waitBtn.setAttribute('data-role', 'wait');
    waitBtn.title = 'Set an auto-canceling follow-up nudge if they don\'t reply';
    waitBtn.textContent = '⏳ Wait';
    waitBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (openPopover === 'wait') {
        closePopovers();
        return;
      }
      closePopovers();
      openPopover = 'wait';

      const pop = document.createElement('div');
      pop.className = 'smartwa-popover';
      const title = document.createElement('div');
      title.className = 'smartwa-popover-title';
      title.textContent = 'Nudge if no reply';
      pop.appendChild(title);

      const noteInput = document.createElement('input');
      noteInput.type = 'text';
      noteInput.className = 'smartwa-wait-input';
      noteInput.placeholder = 'Note (e.g. Sent proposal)';
      pop.appendChild(noteInput);

      const info = getChatTimezoneInfo(activeChatTitle);
      const presets = [
        { label: 'In 4 hours', getAt: () => Date.now() + 4 * 60 * 60 * 1000 },
        { label: 'In 24 hours', getAt: () => Date.now() + 24 * 60 * 60 * 1000 },
        { label: 'In 48 hours', getAt: () => Date.now() + 48 * 60 * 60 * 1000 }
      ];
      if (Timezone && info.timeZone && info.timeZone !== info.localTimeZone) {
        presets.push({
          label: 'Their 9:00 AM',
          getAt: () => Timezone.getNextMorningMs(info.timeZone, 9)
        });
      }

      for (const p of presets) {
        const item = document.createElement('button');
        item.type = 'button';
        item.className = 'smartwa-menu-item';
        item.textContent = p.label;
        item.addEventListener('click', () => {
          chrome.runtime.sendMessage({
            type: 'CREATE_WAITING_ON',
            chatName: activeChatTitle,
            note: noteInput.value.trim() || `Follow up with ${activeChatTitle}`,
            dueAt: p.getAt()
          });
          showToast({
            category: 'work',
            title: `⏳ Waiting on ${activeChatTitle}`,
            message: `Nudge scheduled (${p.label.toLowerCase()}). Auto-cancels if they reply.`
          });
          closePopovers();
        });
        pop.appendChild(item);
      }

      mountAnchoredPopover(waitBtn, pop);
      setTimeout(() => noteInput.focus(), 20);
    });
    track.appendChild(waitBtn);

    // Snooze button + popover
    const snoozeBtn = document.createElement('button');
    snoozeBtn.type = 'button';
    snoozeBtn.className = 'smartwa-hdr-btn';
    snoozeBtn.textContent = 'Snooze';
    snoozeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (openPopover === 'snooze') {
        closePopovers();
        return;
      }
      closePopovers();
      openPopover = 'snooze';
      const pop = document.createElement('div');
      pop.className = 'smartwa-popover';
      const title = document.createElement('div');
      title.className = 'smartwa-popover-title';
      title.textContent = 'Remind me about this chat';
      pop.appendChild(title);

      const tomorrow9 = () => {
        const d = new Date();
        d.setDate(d.getDate() + 1);
        d.setHours(9, 0, 0, 0);
        return d.getTime();
      };

      const presets = [
        { label: 'In 15 minutes', getAt: () => Date.now() + 15 * 60 * 1000 },
        { label: 'In 30 minutes', getAt: () => Date.now() + 30 * 60 * 1000 },
        { label: 'In 1 hour', getAt: () => Date.now() + 60 * 60 * 1000 },
        { label: 'In 3 hours', getAt: () => Date.now() + 3 * 60 * 60 * 1000 },
        { label: 'Tomorrow 9:00 AM', getAt: tomorrow9 }
      ];

      for (const p of presets) {
        const item = document.createElement('button');
        item.type = 'button';
        item.className = 'smartwa-menu-item';
        item.textContent = p.label;
        item.addEventListener('click', () => {
          chrome.runtime.sendMessage({
            type: 'CREATE_SNOOZE',
            chatName: activeChatTitle,
            note: `Check back on ${activeChatTitle}`,
            wakeAt: p.getAt()
          });
          showToast({
            category: 'work',
            title: `Snoozed: ${activeChatTitle}`,
            message: `We'll remind you ${p.label.toLowerCase()}.`
          });
          closePopovers();
        });
        pop.appendChild(item);
      }

      mountAnchoredPopover(snoozeBtn, pop);
    });
    track.appendChild(snoozeBtn);

    // Voice Note Speed Booster button
    const speedBtn = document.createElement('button');
    speedBtn.type = 'button';
    speedBtn.className = 'smartwa-hdr-btn';
    speedBtn.setAttribute('data-role', 'speed');
    speedBtn.title = 'Cycle voice note playback speed (1× / 1.5× / 2× / 2.5× / 3×)';
    speedBtn.textContent = `⚡ ${Number(state.settings.voiceNoteSpeed) || 1}×`;
    speedBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      cycleVoiceSpeed();
    });
    track.appendChild(speedBtn);

    // Note & Mini CRM button + popover
    const noteBtn = document.createElement('button');
    noteBtn.type = 'button';
    noteBtn.className = 'smartwa-hdr-btn';
    noteBtn.setAttribute('data-role', 'note');
    noteBtn.textContent = 'Note';
    noteBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (openPopover === 'note') {
        closePopovers();
        return;
      }
      closePopovers();
      openPopover = 'note';
      const key = Constants.normalizeKey(activeChatTitle);
      const currContact = state.contacts[key] || {};
      const currentNote = currContact.note || '';

      const pop = document.createElement('div');
      pop.className = 'smartwa-popover';
      const title = document.createElement('div');
      title.className = 'smartwa-popover-title';
      title.textContent = `CRM & Note: ${activeChatTitle}`;
      pop.appendChild(title);

      const crmRow = document.createElement('div');
      crmRow.className = 'smartwa-crm-row';
      const roleInp = document.createElement('input');
      roleInp.type = 'text';
      roleInp.className = 'smartwa-wait-input';
      roleInp.placeholder = 'Role (e.g. CTO)';
      roleInp.value = currContact.role || '';
      const compInp = document.createElement('input');
      compInp.type = 'text';
      compInp.className = 'smartwa-wait-input';
      compInp.placeholder = 'Company (e.g. Acme)';
      compInp.value = currContact.company || '';
      crmRow.appendChild(roleInp);
      crmRow.appendChild(compInp);
      pop.appendChild(crmRow);

      const ta = document.createElement('textarea');
      ta.className = 'smartwa-note-textarea';
      ta.placeholder = 'Context, client preferences, follow-up info...';
      ta.value = currentNote;
      pop.appendChild(ta);

      const row = document.createElement('div');
      row.className = 'smartwa-popover-actions';

      const cancel = document.createElement('button');
      cancel.type = 'button';
      cancel.className = 'smartwa-btn-ghost';
      cancel.textContent = 'Cancel';
      cancel.addEventListener('click', closePopovers);

      const save = document.createElement('button');
      save.type = 'button';
      save.className = 'smartwa-btn-primary';
      save.textContent = 'Save';
      save.addEventListener('click', async () => {
        await Storage.setContact(activeChatTitle, {
          role: roleInp.value.trim(),
          company: compInp.value.trim(),
          note: ta.value.trim()
        });
        closePopovers();
      });

      row.appendChild(cancel);
      row.appendChild(save);
      pop.appendChild(row);
      mountAnchoredPopover(noteBtn, pop);
      setTimeout(() => ta.focus(), 20);
    });
    track.appendChild(noteBtn);

    wrap.appendChild(leftBtn);
    wrap.appendChild(track);
    wrap.appendChild(rightBtn);

    // Mount cleanly BELOW #main header so WhatsApp's chat title & avatar stay untouched
    header.insertAdjacentElement('afterend', wrap);

    if (typeof ResizeObserver !== 'undefined') {
      if (toolbarResizeObserver) toolbarResizeObserver.disconnect();
      toolbarResizeObserver = new ResizeObserver(() => updateToolbarScrollButtons(wrap));
      toolbarResizeObserver.observe(track);
    }

    syncHeaderActionValues(wrap, chatName);
    renderNoteBanner(chatName);
    requestAnimationFrame(() => updateToolbarScrollButtons(wrap));
  }

  function syncHeaderActionValues(wrap, chatName) {
    const key = Constants.normalizeKey(chatName);
    const contact = state.contacts[key] || {};
    const vipBtn = wrap.querySelector('[data-role="vip"]');
    if (vipBtn) {
      const isVip = contact.tier === 'vip';
      vipBtn.classList.toggle('is-vip', isVip);
      vipBtn.textContent = isVip ? '★ VIP' : '☆ VIP';
    }
    const soundBtn = wrap.querySelector('[data-role="sound"]');
    if (soundBtn) {
      const desired = contact.sound || 'default';
      soundBtn.textContent = getSoundButtonLabel(desired);
      soundBtn.classList.toggle('has-sound', desired !== 'default');
    }
    const noteBtn = wrap.querySelector('[data-role="note"]');
    if (noteBtn) {
      const hasMeta = Boolean((contact.note && contact.note.trim()) || contact.role || contact.company);
      noteBtn.classList.toggle('has-note', hasMeta);
      noteBtn.textContent = hasMeta ? 'CRM ✓' : 'Note';
    }
    const speedBtn = wrap.querySelector('[data-role="speed"]');
    if (speedBtn) {
      const spd = Number(state.settings.voiceNoteSpeed) || 1;
      speedBtn.textContent = `⚡ ${spd}×`;
      speedBtn.classList.toggle('is-speed-boost', spd > 1);
    }
    const tzBtn = wrap.querySelector('[data-role="tz"]');
    if (tzBtn && Timezone) {
      const tzInfo = getChatTimezoneInfo(chatName);
      if (tzInfo.timeZone && tzInfo.timeZone !== tzInfo.localTimeZone) {
        const clk = Timezone.getClockStatus(tzInfo.timeZone);
        tzBtn.textContent = `${clk.icon} ${clk.timeText} ${clk.shortZone}`;
        tzBtn.classList.toggle('is-night', clk.isNight);
        tzBtn.classList.add('has-tz');
      } else {
        tzBtn.textContent = '🌐 TZ';
        tzBtn.classList.remove('is-night', 'has-tz');
      }
    }
    const waitBtn = wrap.querySelector('[data-role="wait"]');
    if (waitBtn) {
      const activeWait = (state.waitingOn || []).some((w) => !w.resolved && w.senderKey === key);
      waitBtn.classList.toggle('has-note', activeWait);
      waitBtn.textContent = activeWait ? '⏳ Waiting' : '⏳ Wait';
    }
  }

  // --- Quick-Reply Slash Snippets ---
  function getComposeBox() {
    return document.querySelector('#main footer [contenteditable="true"]');
  }

  function hideSnippetPopup() {
    const el = document.getElementById('smartwa-snippet-popup');
    if (el) el.remove();
    snippetState = { visible: false, items: [], selectedIndex: 0, query: '' };
  }

  function insertSnippet(snippet) {
    const box = getComposeBox();
    if (!box || !snippet) return;
    box.focus();

    const text = box.textContent || '';
    const match = text.match(/(?:^|\s)(\/[a-zA-Z0-9_-]*)$/);
    const tokenLen = match ? match[1].length : 0;

    // Delete the typed /trigger token using selection or execCommand
    const expandedText = resolveSnippetText(snippet.text);
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && tokenLen > 0) {
      for (let i = 0; i < tokenLen; i++) {
        try {
          document.execCommand('delete', false, null);
        } catch (_) {}
      }
    }
    try {
      document.execCommand('insertText', false, expandedText);
    } catch (_) {
      box.textContent = text.slice(0, text.length - tokenLen) + expandedText;
    }
    box.dispatchEvent(new Event('input', { bubbles: true }));
    hideSnippetPopup();
  }

  function renderSnippetPopup(box, items) {
    let pop = document.getElementById('smartwa-snippet-popup');
    if (!pop) {
      pop = document.createElement('div');
      pop.id = 'smartwa-snippet-popup';
      document.body.appendChild(pop);
    }
    const rect = box.getBoundingClientRect();
    pop.style.left = `${Math.max(12, rect.left)}px`;
    pop.style.bottom = `${Math.max(12, window.innerHeight - rect.top + 8)}px`;
    pop.textContent = '';

    items.forEach((snippet, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `smartwa-snippet-item${idx === snippetState.selectedIndex ? ' is-selected' : ''}`;

      const trig = document.createElement('div');
      trig.className = 'smartwa-snippet-trigger';
      trig.textContent = snippet.trigger;

      const txt = document.createElement('div');
      txt.className = 'smartwa-snippet-text';
      txt.textContent = resolveSnippetText(snippet.text);

      btn.appendChild(trig);
      btn.appendChild(txt);
      btn.addEventListener('mousedown', (e) => {
        e.preventDefault();
        insertSnippet(snippet);
      });
      pop.appendChild(btn);
    });
  }

  function handleComposeInput(e) {
    const box = getComposeBox();
    if (!box || (e && e.target !== box && !box.contains(e.target))) {
      hideSnippetPopup();
      return;
    }
    const val = (box.textContent || '').replace(/\u00a0/g, ' ');
    const match = val.match(/(?:^|\s)(\/[a-zA-Z0-9_-]*)$/);
    if (!match) {
      hideSnippetPopup();
      return;
    }
    const query = match[1].toLowerCase();
    const snippets = Array.isArray(state.settings.snippets) ? state.settings.snippets : [];
    const matched = snippets.filter((s) => s.trigger && s.trigger.toLowerCase().startsWith(query));
    if (matched.length === 0) {
      hideSnippetPopup();
      return;
    }
    snippetState = { visible: true, items: matched, selectedIndex: 0, query };
    renderSnippetPopup(box, matched);
  }

  function handleComposeKeydown(e) {
    if (!snippetState.visible || snippetState.items.length === 0) return;
    const box = getComposeBox();
    if (!box) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      e.stopPropagation();
      snippetState.selectedIndex = (snippetState.selectedIndex + 1) % snippetState.items.length;
      renderSnippetPopup(box, snippetState.items);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      e.stopPropagation();
      snippetState.selectedIndex = (snippetState.selectedIndex - 1 + snippetState.items.length) % snippetState.items.length;
      renderSnippetPopup(box, snippetState.items);
    } else if (e.key === 'Tab' || e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      insertSnippet(snippetState.items[snippetState.selectedIndex]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      hideSnippetPopup();
    }
  }

  // --- Observation & Warm-up ---
  function snapshotPaneSide(isWarmup) {
    const rows = getChatRows();
    for (const row of rows) {
      const info = extractRowInfo(row);
      if (!info) continue;
      const prev = seenPreviews.get(info.key);
      if (!isWarmup && warmupDone && prev !== undefined && prev !== info.preview && info.preview) {
        if (info.hasUnread) {
          reportIncoming(info.title, info.preview);
        }
      }
      seenPreviews.set(info.key, info.preview);
    }
  }

  function extractMessageText(msgEl) {
    const copy = msgEl.querySelector('.copyable-text [dir], .selectable-text, span[dir="ltr"], span[dir="auto"]');
    return copy ? (copy.textContent || '').trim() : '';
  }

  function getMessageId(msgEl) {
    return (
      msgEl.getAttribute('data-id') ||
      (msgEl.closest('[data-id]') && msgEl.closest('[data-id]').getAttribute('data-id')) ||
      ''
    );
  }

  function decorateMeetingMessage(msgEl, chatName) {
    if (!msgEl || msgEl.dataset.smartwaCalChecked === '1') return;
    msgEl.dataset.smartwaCalChecked = '1';
    if (msgEl.querySelector('.smartwa-msg-cal-bar')) return;

    const text = extractMessageText(msgEl);
    if (!text) return;

    const tzInfo = getChatTimezoneInfo(chatName);
    const parsed = Parser.parseMessage(text, {
      keywords: state.settings.keywords,
      defaultTimeZone: tzInfo.timeZone,
      localTimeZone: tzInfo.localTimeZone
    });
    if (!parsed.isMeeting) return;

    const target =
      msgEl.querySelector('[data-testid="msg-container"]') ||
      (msgEl.querySelector('.copyable-text') && msgEl.querySelector('.copyable-text').parentElement) ||
      msgEl;

    const scheduledAt = parsed.timeInfo ? parsed.timeInfo.scheduledAt : getNextHalfHourMs();
    const title = `${parsed.platform || 'Meeting'} with ${chatName}`;
    const timeText = parsed.timeInfo ? (parsed.timeInfo.dualLabel || parsed.timeInfo.label) : '';

    const bar = document.createElement('div');
    bar.className = 'smartwa-msg-cal-bar';

    const calBtn = document.createElement('button');
    calBtn.type = 'button';
    calBtn.className = 'smartwa-msg-cal-btn';
    calBtn.title = 'Add this meeting to your calendar in 1 click';
    calBtn.textContent = timeText
      ? `📅 Add to Calendar (${timeText})`
      : '📅 Add to Calendar';
    calBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      openOneClickCalendar({
        title,
        details: text.slice(0, 300),
        url: parsed.meetingUrl || null,
        scheduledAt
      });
    });
    bar.appendChild(calBtn);

    const remindBtn = document.createElement('button');
    remindBtn.type = 'button';
    remindBtn.className = 'smartwa-msg-cal-btn secondary';
    remindBtn.title = 'Save to Refined WhatsApp Radar with pre-meeting alert';
    remindBtn.textContent = '⏰ Remind';
    remindBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      chrome.runtime.sendMessage({
        type: 'CREATE_MANUAL_MEETING',
        title,
        sender: chatName,
        url: parsed.meetingUrl || null,
        snippet: text.slice(0, 180),
        scheduledAt,
        sourceTz: (parsed.timeInfo && parsed.timeInfo.sourceTz) || '',
        dualLabel: (parsed.timeInfo && parsed.timeInfo.dualLabel) || ''
      }, () => {
        remindBtn.textContent = '✓ Reminded';
        remindBtn.disabled = true;
      });
    });
    bar.appendChild(remindBtn);

    target.appendChild(bar);
  }

  function scanMainMessages(isInitial) {
    const main = document.getElementById('main');
    if (!main) return;
    const chatName = getActiveChatTitle();
    if (!chatName) return;

    const nodes = main.querySelectorAll('.message-in, .message-out');
    for (const el of nodes) {
      // Decorate visible meeting messages immediately (including historical ones)
      decorateMeetingMessage(el, chatName);

      const id = getMessageId(el) || `${chatName}::${el.classList.contains('message-out') ? 'out' : 'in'}::${extractMessageText(el).slice(0, 60)}`;
      if (seenMainMsgIds.has(id)) continue;
      seenMainMsgIds.add(id);

      if (isInitial || !warmupDone) continue;

      if (el.classList.contains('message-out')) {
        chrome.runtime.sendMessage({ type: 'CHAT_REPLIED', chatName });
      } else if (el.classList.contains('message-in')) {
        const text = extractMessageText(el);
        if (text) reportIncoming(chatName, text);
      }
    }
    if (seenMainMsgIds.size > 1200) {
      const arr = Array.from(seenMainMsgIds);
      seenMainMsgIds.clear();
      arr.slice(arr.length - 600).forEach((x) => seenMainMsgIds.add(x));
    }
  }

  function attachObservers() {
    const pane = document.getElementById('pane-side');
    if (pane && !paneObserver) {
      snapshotPaneSide(true);
      if (!warmupStarted) {
        warmupStarted = true;
        setTimeout(() => {
          snapshotPaneSide(true);
          scanMainMessages(true);
          warmupDone = true;
        }, WARMUP_MS);
      }
      paneObserver = new MutationObserver(() => {
        clearTimeout(paneDebounce);
        paneDebounce = setTimeout(() => {
          ensureFilterBar();
          snapshotPaneSide(!warmupDone);
          applyChatFilter();
        }, 250);
      });
      paneObserver.observe(pane, { childList: true, subtree: true, characterData: true });
    }

    const main = document.getElementById('main');
    if (main && !mainObserver) {
      scanMainMessages(true);
      mainObserver = new MutationObserver(() => {
        clearTimeout(mainDebounce);
        mainDebounce = setTimeout(() => {
          ensureChatHeaderActions();
          scanMainMessages(!warmupDone);
        }, 220);
      });
      mainObserver.observe(main, { childList: true, subtree: true });
    } else if (!main && mainObserver) {
      mainObserver.disconnect();
      mainObserver = null;
    }
  }

  // --- Chrome Storage & Runtime sync ---
  async function loadState() {
    const all = await Storage.getAll();
    state = all;
    syncAudioSuppressorFlag();
    syncPrivacyBlur();
    updateFilterBarUI();
    applyChatFilter();
    const wrap = document.getElementById('smartwa-chat-actions');
    if (wrap && activeChatTitle) syncHeaderActionValues(wrap, activeChatTitle, true);
    renderNoteBanner(activeChatTitle);
    renderMeetingHud();
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    let customSoundsChanged = false;
    if (changes.settings) {
      state.settings = { ...Constants.DEFAULT_SETTINGS, ...(changes.settings.newValue || {}) };
      syncAudioSuppressorFlag();
      syncPrivacyBlur();
    }
    if (changes.contacts) state.contacts = changes.contacts.newValue || {};
    if (changes.meetings) state.meetings = changes.meetings.newValue || [];
    if (changes.snoozes) state.snoozes = changes.snoozes.newValue || [];
    if (changes.needsReply) state.needsReply = changes.needsReply.newValue || [];
    if (changes.focusHeld) state.focusHeld = changes.focusHeld.newValue || [];
    if (changes.tasks) state.tasks = changes.tasks.newValue || [];
    if (changes.scheduledMessages) state.scheduledMessages = changes.scheduledMessages.newValue || [];
    if (changes.focusTimerEnd) state.focusTimerEnd = changes.focusTimerEnd.newValue || null;
    if (changes.folders) state.folders = changes.folders.newValue || [];
    if (changes.bookmarks) state.bookmarks = changes.bookmarks.newValue || [];
    if (changes.waitingOn) state.waitingOn = changes.waitingOn.newValue || [];
    if (changes.recurringMeetings) state.recurringMeetings = changes.recurringMeetings.newValue || [];
    if (changes.customSounds) {
      state.customSounds = changes.customSounds.newValue || [];
      customSoundsChanged = true;
    }

    updateFilterBarUI();
    applyChatFilter();
    renderMeetingHud();
    renderBusyQuickReplyBar();
    syncStealthTab();
    const wrap = document.getElementById('smartwa-chat-actions');
    if (wrap && activeChatTitle) syncHeaderActionValues(wrap, activeChatTitle, customSoundsChanged);
    renderNoteBanner(activeChatTitle);
  });

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || !msg.type) return false;
    if (msg.type === 'SETTINGS_UPDATED' && msg.settings) {
      state.settings = { ...Constants.DEFAULT_SETTINGS, ...msg.settings };
      syncAudioSuppressorFlag();
      syncVoiceSpeed();
      syncPrivacyBlur();
      updateFilterBarUI();
      renderBusyQuickReplyBar();
      sendResponse({ ok: true });
      return false;
    }
    if (msg.type === 'IN_PAGE_ALERT') {
      showToast({
        category: msg.category || 'normal',
        title: msg.title,
        message: msg.message,
        meetingUrl: msg.meetingUrl,
        chatName: msg.chatName,
        scheduledAt: msg.scheduledAt
      });
      sendResponse({ ok: true });
      return false;
    }
    if (msg.type === 'OPEN_CHAT' && msg.chatName) {
      const ok = openChatByName(msg.chatName);
      sendResponse({ ok });
      return false;
    }
    if (msg.type === 'GET_ACTIVE_CHAT') {
      sendResponse({ chatName: activeChatTitle || getActiveChatTitle() || '' });
      return false;
    }
    if (msg.type === 'PREFILL_CHAT_DRAFT' && msg.chatName && msg.text) {
      openChatByName(msg.chatName);
      let tries = 0;
      const poll = setInterval(() => {
        tries += 1;
        const curr = getActiveChatTitle();
        const box = getComposeBox();
        if (box && (Constants.normalizeKey(curr).includes(Constants.normalizeKey(msg.chatName)) || tries >= 5)) {
          clearInterval(poll);
          insertTextIntoCompose(msg.text);
          showToast({
            category: 'work',
            title: `📨 Draft ready for ${msg.chatName}`,
            message: 'Review the prefilled message and press Enter to send.'
          });
        } else if (tries >= 8) {
          clearInterval(poll);
        }
      }, 200);
      sendResponse({ ok: true });
      return false;
    }
    return false;
  });

  // Global listeners for snippets, command palette & closing popovers
  document.addEventListener('click', (e) => {
    if (!openPopover) return;
    const actionsWrap = document.getElementById('smartwa-chat-actions');
    const inToolbar = actionsWrap && actionsWrap.contains(e.target);
    const inPopover = e.target && e.target.closest && e.target.closest('.smartwa-popover');
    if (!inToolbar && !inPopover) {
      closePopovers();
    }
  });
  window.addEventListener('resize', () => {
    if (openPopover) closePopovers();
    const wrap = document.getElementById('smartwa-chat-actions');
    if (wrap) updateToolbarScrollButtons(wrap);
  }, { passive: true });
  document.addEventListener('input', handleComposeInput, true);
  document.addEventListener('keydown', (e) => {
    if (e.altKey && !e.ctrlKey && !e.metaKey && e.key && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      e.stopPropagation();
      openCommandPalette();
      return;
    }
    handleComposeKeydown(e);
  }, true);

  // Boot & self-healing mount loop
  loadState();
  const bootInterval = setInterval(() => {
    ensureFilterBar();
    ensureChatHeaderActions();
    renderBusyQuickReplyBar();
    attachObservers();
    ensureTitleObserver();
    syncPrivacyBlur();
  }, 1200);
  const hudInterval = setInterval(() => {
    renderMeetingHud();
    renderBusyQuickReplyBar();
    updateFilterBarUI();
    syncStealthTab();
    const wrap = document.getElementById('smartwa-chat-actions');
    if (wrap && activeChatTitle) syncHeaderActionValues(wrap, activeChatTitle);
  }, 15000);

  window.addEventListener('beforeunload', () => {
    clearInterval(bootInterval);
    clearInterval(hudInterval);
    if (paneObserver) paneObserver.disconnect();
    if (mainObserver) mainObserver.disconnect();
    if (titleObserver) titleObserver.disconnect();
    if (filterResizeObserver) filterResizeObserver.disconnect();
    if (toolbarResizeObserver) toolbarResizeObserver.disconnect();
  });
})();
