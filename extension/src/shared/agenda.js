(function (root) {
  'use strict';

  const Timezone =
    (root.SmartWA && root.SmartWA.Timezone) ||
    (typeof require !== 'undefined' ? require('./timezone.js') : null);
  const Schedule =
    (root.SmartWA && root.SmartWA.Schedule) ||
    (typeof require !== 'undefined' ? require('./schedule.js') : null);

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function getDayOfWeekInZone(year, month, day) {
    return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  }

  function computeNextOccurrence(recurring, nowMs = Date.now(), localTz = null) {
    if (!recurring || recurring.enabled === false) return null;
    if (!Timezone || !Schedule) return null;

    const days = Array.isArray(recurring.days) ? recurring.days : [];
    if (days.length === 0) return null;

    const mins = Schedule.parseHHMM(recurring.timeHHMM);
    if (mins === null) return null;
    const hour = Math.floor(mins / 60);
    const minute = mins % 60;

    const resolvedLocal = Timezone.isValidTimeZone(localTz) ? localTz : Timezone.getLocalTimeZone();
    const tz = Timezone.isValidTimeZone(recurring.timezone) ? recurring.timezone : resolvedLocal;

    const base = Timezone.getZonedParts(nowMs, tz);
    for (let offset = 0; offset <= 7; offset += 1) {
      const cand = Timezone.addCalendarDays({ year: base.year, month: base.month, day: base.day }, offset);
      const dow = getDayOfWeekInZone(cand.year, cand.month, cand.day);
      if (!days.includes(dow)) continue;

      const scheduledAt = Timezone.zonedWallTimeToUtcMs(
        { year: cand.year, month: cand.month, day: cand.day, hour, minute },
        tz
      );
      if (scheduledAt >= nowMs - 5 * 60 * 1000) {
        const occurrenceKey = `${cand.year}-${pad2(cand.month)}-${pad2(cand.day)}_${recurring.timeHHMM}`;
        const dualLabel = Timezone.formatDualTimeLabel(scheduledAt, tz, resolvedLocal, nowMs);
        return {
          scheduledAt,
          occurrenceKey,
          sourceTz: tz,
          dualLabel
        };
      }
    }

    return null;
  }

  function formatTimeLabelSafe(dateMs, localTz, nowMs) {
    if (Timezone && Timezone.formatTimeInZone) {
      return Timezone.formatTimeInZone(dateMs, localTz, { includeZone: true, referenceMs: nowMs });
    }
    return new Date(dateMs).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }

  function buildTodayAgenda({
    meetings = [],
    recurringMeetings = [],
    tasks = [],
    waitingOn = [],
    scheduledMessages = [],
    snoozes = [],
    settings = {},
    nowMs = Date.now(),
    horizonHours = 24
  } = {}) {
    const localTz =
      Timezone && settings && Timezone.isValidTimeZone(settings.homeTimezone)
        ? settings.homeTimezone
        : (Timezone ? Timezone.getLocalTimeZone() : 'UTC');
    const cutoffMs = nowMs + horizonHours * 60 * 60 * 1000;
    const items = [];

    // 1. One-off meetings
    for (const m of Array.isArray(meetings) ? meetings : []) {
      if (!m || m.dismissed) continue;
      if (!Number.isFinite(m.scheduledAt)) continue;
      if (m.scheduledAt < nowMs - 15 * 60 * 1000 || m.scheduledAt > cutoffMs) continue;
      items.push({
        id: `mtg:${m.id}`,
        kind: 'meeting',
        icon: '📅',
        title: m.title || 'Meeting',
        subtitle: m.sender || '',
        timeMs: m.scheduledAt,
        timeLabel: m.dualLabel || formatTimeLabelSafe(m.scheduledAt, localTz, nowMs),
        isDue: m.scheduledAt <= nowMs + 5 * 60 * 1000,
        url: m.url || null,
        chatName: m.sender || ''
      });
    }

    // 2. Recurring standups
    for (const r of Array.isArray(recurringMeetings) ? recurringMeetings : []) {
      if (!r || r.enabled === false) continue;
      const next = computeNextOccurrence(r, nowMs, localTz);
      if (!next || next.scheduledAt > cutoffMs) continue;
      items.push({
        id: `rec:${r.id}`,
        kind: 'recurring',
        icon: '🔁',
        title: r.title || 'Recurring Call',
        subtitle: r.chatName || 'Recurring Standup',
        timeMs: next.scheduledAt,
        timeLabel: next.dualLabel,
        isDue: next.scheduledAt <= nowMs + 5 * 60 * 1000,
        url: r.url || null,
        chatName: r.chatName || '',
        occurrenceKey: next.occurrenceKey
      });
    }

    // 3. Open tasks with dueAt
    for (const t of Array.isArray(tasks) ? tasks : []) {
      if (!t || t.done || !Number.isFinite(t.dueAt) || t.dueAt > cutoffMs) continue;
      items.push({
        id: `task:${t.id}`,
        kind: 'task',
        icon: '✓',
        title: t.title || 'Task',
        subtitle: t.chatName ? `Chat: ${t.chatName}` : (t.priority === 'high' ? 'High priority' : 'Task due'),
        timeMs: t.dueAt,
        timeLabel: formatTimeLabelSafe(t.dueAt, localTz, nowMs),
        isDue: t.dueAt <= nowMs,
        url: null,
        chatName: t.chatName || ''
      });
    }

    // 4. Active Waiting-on-Them nudges
    for (const w of Array.isArray(waitingOn) ? waitingOn : []) {
      if (!w || w.resolved) continue;
      if (!w.triggered && (!Number.isFinite(w.dueAt) || w.dueAt > cutoffMs)) continue;
      const timeMs = Number.isFinite(w.dueAt) ? w.dueAt : nowMs;
      items.push({
        id: `wait:${w.id}`,
        kind: 'waiting',
        icon: '⏳',
        title: `Waiting on ${w.chatName || 'reply'}`,
        subtitle: w.note || 'Follow-up nudge',
        timeMs,
        timeLabel: w.triggered ? 'NO REPLY YET' : formatTimeLabelSafe(timeMs, localTz, nowMs),
        isDue: Boolean(w.triggered || timeMs <= nowMs),
        url: null,
        chatName: w.chatName || ''
      });
    }

    // 5. Pending Scheduled Drafts
    for (const d of Array.isArray(scheduledMessages) ? scheduledMessages : []) {
      if (!d || d.sent) continue;
      if (!d.triggered && (!Number.isFinite(d.sendAt) || d.sendAt > cutoffMs)) continue;
      const timeMs = Number.isFinite(d.sendAt) ? d.sendAt : nowMs;
      items.push({
        id: `draft:${d.id}`,
        kind: 'draft',
        icon: '📨',
        title: `Draft to ${d.chatName || 'Chat'}`,
        subtitle: String(d.text || '').slice(0, 80),
        timeMs,
        timeLabel: d.triggered ? 'READY NOW' : formatTimeLabelSafe(timeMs, localTz, nowMs),
        isDue: Boolean(d.triggered || timeMs <= nowMs),
        url: null,
        chatName: d.chatName || ''
      });
    }

    // 6. Active Snoozes
    for (const s of Array.isArray(snoozes) ? snoozes : []) {
      if (!s || s.done) continue;
      if (!s.triggered && (!Number.isFinite(s.wakeAt) || s.wakeAt > cutoffMs)) continue;
      const timeMs = Number.isFinite(s.wakeAt) ? s.wakeAt : nowMs;
      items.push({
        id: `snz:${s.id}`,
        kind: 'snooze',
        icon: '⏰',
        title: `Snooze: ${s.chatName || 'Chat'}`,
        subtitle: s.note || 'Check back on chat',
        timeMs,
        timeLabel: s.triggered ? 'DUE NOW' : formatTimeLabelSafe(timeMs, localTz, nowMs),
        isDue: Boolean(s.triggered || timeMs <= nowMs),
        url: null,
        chatName: s.chatName || ''
      });
    }

    items.sort((a, b) => {
      if (Boolean(a.isDue) !== Boolean(b.isDue)) return a.isDue ? -1 : 1;
      return a.timeMs - b.timeMs;
    });

    return items;
  }

  const Agenda = {
    getDayOfWeekInZone,
    computeNextOccurrence,
    buildTodayAgenda
  };

  root.SmartWA = root.SmartWA || {};
  root.SmartWA.Agenda = Agenda;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Agenda;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
