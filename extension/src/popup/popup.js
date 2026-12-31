(function () {
  'use strict';

  const { Parser, Agenda, Storage } = globalThis.SmartWA;

  const els = {
    statusText: document.getElementById('status-text'),
    statusDot: document.getElementById('status-dot'),
    btnFocus: document.getElementById('btn-focus'),
    btnMute: document.getElementById('btn-mute'),
    btnBlur: document.getElementById('btn-blur'),
    meetingCard: document.getElementById('next-meeting-card'),
    statTasks: document.getElementById('stat-tasks'),
    statReply: document.getElementById('stat-reply'),
    statSnoozes: document.getElementById('stat-snoozes'),
    statVips: document.getElementById('stat-vips'),
    sprintLabel: document.getElementById('sprint-label'),
    sprintBtns: document.getElementById('sprint-btns'),
    btnStopSprint: document.getElementById('btn-stop-sprint'),
    btnSidepanel: document.getElementById('btn-sidepanel'),
    btnWhatsapp: document.getElementById('btn-whatsapp')
  };

  let currentSettings = {};

  function formatCountdown(targetMs) {
    const diff = targetMs - Date.now();
    if (diff <= -60 * 1000) return 'Started';
    if (diff <= 60 * 1000) return 'Now';
    const mins = Math.round(diff / 60000);
    if (mins < 60) return `in ${mins}m`;
    const hrs = Math.floor(mins / 60);
    const rem = mins % 60;
    return rem > 0 ? `in ${hrs}h ${rem}m` : `in ${hrs}h`;
  }

  function renderMeeting(meetings, recurringMeetings = []) {
    const now = Date.now();
    const upcoming = meetings
      .filter((m) => !m.dismissed && m.scheduledAt >= now - 15 * 60 * 1000)
      .slice();

    if (Agenda && Array.isArray(recurringMeetings)) {
      const homeTz = currentSettings && currentSettings.homeTimezone ? currentSettings.homeTimezone : null;
      for (const r of recurringMeetings) {
        if (!r || r.enabled === false) continue;
        const next = Agenda.computeNextOccurrence(r, now, homeTz);
        if (next) {
          upcoming.push({
            title: `🔁 ${r.title}`,
            sender: r.chatName || 'Recurring Standup',
            url: r.url || null,
            snippet: '',
            scheduledAt: next.scheduledAt,
            dualLabel: next.dualLabel
          });
        }
      }
    }
    upcoming.sort((a, b) => a.scheduledAt - b.scheduledAt);

    els.meetingCard.textContent = '';
    if (upcoming.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-meeting';
      empty.textContent = 'No upcoming meetings detected.';
      els.meetingCard.appendChild(empty);
      return;
    }

    const m = upcoming[0];
    const top = document.createElement('div');
    top.className = 'mtg-top';

    const title = document.createElement('div');
    title.className = 'mtg-title';
    title.textContent = m.title;

    const cd = document.createElement('div');
    cd.className = 'mtg-countdown';
    cd.textContent = formatCountdown(m.scheduledAt);

    top.appendChild(title);
    top.appendChild(cd);
    els.meetingCard.appendChild(top);

    const sub = document.createElement('div');
    sub.className = 'mtg-sub';
    sub.textContent = `${m.dualLabel || Parser.formatTimeLabel(m.scheduledAt)} · from ${m.sender}`;
    els.meetingCard.appendChild(sub);

    const acts = document.createElement('div');
    acts.className = 'mtg-actions';

    if (m.url) {
      const join = document.createElement('a');
      join.className = 'chip-btn join';
      join.href = m.url;
      join.target = '_blank';
      join.rel = 'noopener noreferrer';
      join.textContent = 'Join';
      acts.appendChild(join);
    }

    const evt = {
      title: m.title,
      details: m.snippet,
      url: m.url,
      scheduledAt: m.scheduledAt
    };
    const provider = currentSettings.calendarProvider || 'google';
    if (provider === 'ics') {
      const cal = document.createElement('button');
      cal.type = 'button';
      cal.className = 'chip-btn';
      cal.textContent = '📅 .ics';
      cal.addEventListener('click', () => {
        const ics = Parser.buildIcsContent(evt);
        const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
        const blobUrl = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = blobUrl;
        a.download = `${String(m.title || 'meeting').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || 'meeting'}.ics`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
      });
      acts.appendChild(cal);
    } else {
      const cal = document.createElement('a');
      cal.className = 'chip-btn';
      cal.href = Parser.buildCalendarUrl(provider, evt);
      cal.target = '_blank';
      cal.rel = 'noopener noreferrer';
      cal.textContent = provider === 'outlook' ? 'Outlook' : 'Calendar';
      acts.appendChild(cal);
    }

    els.meetingCard.appendChild(acts);
  }

  async function render() {
    const all = await Storage.getAll();
    currentSettings = all.settings;
    if (document.documentElement) {
      document.documentElement.dataset.smartwaTheme = all.settings.theme || 'emerald';
    }

    els.btnFocus.classList.toggle('is-on', Boolean(all.settings.focusMode));
    els.btnMute.classList.toggle('is-on', Boolean(all.settings.muteDefaultSound));
    els.btnBlur.classList.toggle('is-on', Boolean(all.settings.privacyBlur));

    els.statusDot.classList.toggle('focus', Boolean(all.settings.focusMode));
    els.statusText.textContent = all.settings.focusMode
      ? 'Focus Mode active'
      : 'Monitoring WhatsApp Web';

    renderMeeting(all.meetings, all.recurringMeetings || []);

    const sprintRemMs = all.focusTimerEnd ? all.focusTimerEnd - Date.now() : 0;
    if (all.settings.focusMode && sprintRemMs > 0) {
      els.sprintLabel.textContent = `🎯 ${Math.max(1, Math.ceil(sprintRemMs / 60000))}m left`;
      els.sprintBtns.classList.add('hidden');
      els.btnStopSprint.classList.remove('hidden');
    } else {
      els.sprintLabel.textContent = 'Focus Sprint:';
      els.sprintBtns.classList.remove('hidden');
      els.btnStopSprint.classList.add('hidden');
    }

    els.statTasks.textContent = String((all.tasks || []).filter((t) => !t.done).length);
    els.statReply.textContent = String(all.needsReply.filter((x) => !x.done).length);
    els.statSnoozes.textContent = String(all.snoozes.filter((x) => !x.done).length);
    els.statVips.textContent = String(
      Object.values(all.contacts).filter((c) => c && c.tier === 'vip').length
    );
  }

  function toggleSetting(key) {
    chrome.runtime.sendMessage(
      { type: 'UPDATE_SETTINGS', patch: { [key]: !currentSettings[key] } },
      () => render()
    );
  }

  els.btnFocus.addEventListener('click', () => toggleSetting('focusMode'));
  els.btnMute.addEventListener('click', () => toggleSetting('muteDefaultSound'));
  els.btnBlur.addEventListener('click', () => toggleSetting('privacyBlur'));

  document.querySelectorAll('.sprint-btn[data-mins]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const minutes = parseInt(btn.getAttribute('data-mins'), 10) || 25;
      chrome.runtime.sendMessage({ type: 'START_FOCUS_TIMER', minutes }, () => render());
    });
  });

  els.btnStopSprint.addEventListener('click', () => {
    chrome.runtime.sendMessage({ type: 'STOP_FOCUS_TIMER' }, () => render());
  });

  els.btnSidepanel.addEventListener('click', async () => {
    try {
      const win = await chrome.windows.getCurrent();
      if (chrome.sidePanel && chrome.sidePanel.open) {
        await chrome.sidePanel.open({ windowId: win.id });
        window.close();
      }
    } catch (err) {
      console.warn('Could not open side panel:', err);
    }
  });

  els.btnWhatsapp.addEventListener('click', () => {
    chrome.runtime.sendMessage({ type: 'FOCUS_WHATSAPP_TAB' }, () => window.close());
  });

  document.getElementById('form-quick-chat').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = document.getElementById('quick-phone');
    const phone = input.value.trim();
    if (!phone) return;
    chrome.runtime.sendMessage({ type: 'OPEN_DIRECT_CHAT', phone }, (res) => {
      if (res && res.ok) {
        input.value = '';
        window.close();
      } else {
        input.style.borderColor = '#f87171';
        setTimeout(() => { input.style.borderColor = ''; }, 1600);
      }
    });
  });

  chrome.storage.onChanged.addListener((_changes, area) => {
    if (area === 'local') render();
  });

  render();
})();
