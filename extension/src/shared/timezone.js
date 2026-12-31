(function (root) {
  'use strict';

  const COMMON_TIMEZONES = [
    { id: 'Asia/Karachi', label: 'Pakistan (PKT)', short: 'PKT', region: 'South Asia' },
    { id: 'America/Chicago', label: 'Texas / Central (CT)', short: 'CT', region: 'North America' },
    { id: 'America/New_York', label: 'US Eastern (ET)', short: 'ET', region: 'North America' },
    { id: 'America/Denver', label: 'US Mountain (MT)', short: 'MT', region: 'North America' },
    { id: 'America/Los_Angeles', label: 'US Pacific (PT)', short: 'PT', region: 'North America' },
    { id: 'Europe/London', label: 'UK / London', short: 'UK', region: 'Europe' },
    { id: 'Europe/Berlin', label: 'Central Europe (CET)', short: 'CET', region: 'Europe' },
    { id: 'Asia/Dubai', label: 'UAE / Dubai (GST)', short: 'GST', region: 'Middle East' },
    { id: 'Asia/Riyadh', label: 'Saudi Arabia (AST)', short: 'AST', region: 'Middle East' },
    { id: 'Asia/Kolkata', label: 'India (IST)', short: 'IST', region: 'South Asia' },
    { id: 'Asia/Singapore', label: 'Singapore (SGT)', short: 'SGT', region: 'Asia-Pacific' },
    { id: 'Asia/Tokyo', label: 'Japan (JST)', short: 'JST', region: 'Asia-Pacific' },
    { id: 'Australia/Sydney', label: 'Sydney (AET)', short: 'AET', region: 'Asia-Pacific' },
    { id: 'UTC', label: 'UTC / GMT', short: 'UTC', region: 'Universal' }
  ];

  const validCache = new Map();

  function getLocalTimeZone() {
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (tz && isValidTimeZone(tz)) return tz;
    } catch (_) {}
    return 'UTC';
  }

  function isValidTimeZone(tz) {
    if (!tz || typeof tz !== 'string') return false;
    const trimmed = tz.trim();
    if (!trimmed) return false;
    if (validCache.has(trimmed)) return validCache.get(trimmed);
    let ok = false;
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: trimmed });
      ok = true;
    } catch (_) {
      ok = false;
    }
    validCache.set(trimmed, ok);
    return ok;
  }

  function getZonedParts(dateMs, tz) {
    const safeTz = isValidTimeZone(tz) ? tz : 'UTC';
    const d = new Date(dateMs);
    const fmt = new Intl.DateTimeFormat('en-US', {
      timeZone: safeTz,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    });
    const parts = fmt.formatToParts(d);
    const map = {};
    for (const p of parts) {
      if (p.type !== 'literal') map[p.type] = parseInt(p.value, 10);
    }
    const hour = map.hour === 24 ? 0 : (Number.isFinite(map.hour) ? map.hour : 0);
    return {
      year: map.year,
      month: map.month,
      day: map.day,
      hour,
      minute: Number.isFinite(map.minute) ? map.minute : 0,
      second: Number.isFinite(map.second) ? map.second : 0
    };
  }

  function getTimeZoneOffsetMs(tz, dateMs = Date.now()) {
    const safeTz = isValidTimeZone(tz) ? tz : 'UTC';
    const alignedMs = Math.floor(dateMs / 1000) * 1000;
    const p = getZonedParts(alignedMs, safeTz);
    const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    return asUtc - alignedMs;
  }

  function getShortZoneName(tz, dateMs = Date.now()) {
    const safeTz = isValidTimeZone(tz) ? tz : 'UTC';
    if (safeTz === 'UTC') return 'UTC';
    try {
      const fmt = new Intl.DateTimeFormat('en-US', {
        timeZone: safeTz,
        timeZoneName: 'short'
      });
      const part = fmt.formatToParts(new Date(dateMs)).find((p) => p.type === 'timeZoneName');
      if (part && part.value) {
        if (safeTz === 'Asia/Karachi' && /^GMT\+5$/i.test(part.value)) return 'PKT';
        if (safeTz === 'Asia/Dubai' && /^GMT\+4$/i.test(part.value)) return 'GST';
        if (safeTz === 'Asia/Riyadh' && /^GMT\+3$/i.test(part.value)) return 'AST';
        if (safeTz === 'Asia/Kolkata' && /^GMT\+5:30$/i.test(part.value)) return 'IST';
        if (safeTz === 'Asia/Singapore' && /^GMT\+8$/i.test(part.value)) return 'SGT';
        if (safeTz === 'Asia/Tokyo' && /^GMT\+9$/i.test(part.value)) return 'JST';
        return part.value;
      }
    } catch (_) {}
    const found = COMMON_TIMEZONES.find((z) => z.id === safeTz);
    return found ? found.short : safeTz.split('/').pop().replace(/_/g, ' ');
  }

  function getFriendlyZoneLabel(tz) {
    const found = COMMON_TIMEZONES.find((z) => z.id === tz);
    if (found) return found.label;
    if (!tz) return 'Local';
    return String(tz).split('/').pop().replace(/_/g, ' ');
  }

  function zonedWallTimeToUtcMs({ year, month, day, hour, minute = 0 }, tz) {
    const safeTz = isValidTimeZone(tz) ? tz : 'UTC';
    const utcBase = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
    const off1 = getTimeZoneOffsetMs(safeTz, utcBase);
    const guess1 = utcBase - off1;
    const off2 = getTimeZoneOffsetMs(safeTz, guess1);
    return utcBase - off2;
  }

  function addCalendarDays({ year, month, day }, deltaDays) {
    const d = new Date(Date.UTC(year, month - 1, day + deltaDays));
    return {
      year: d.getUTCFullYear(),
      month: d.getUTCMonth() + 1,
      day: d.getUTCDate()
    };
  }

  function resolveClockInTimeZone({ hour, minute = 0, dayHint = null, sourceTz, nowMs = Date.now() }) {
    const safeTz = isValidTimeZone(sourceTz) ? sourceTz : getLocalTimeZone();
    let cal = getZonedParts(nowMs, safeTz);
    let targetDate = { year: cal.year, month: cal.month, day: cal.day };

    if (dayHint === 'tomorrow') {
      targetDate = addCalendarDays(targetDate, 1);
    }

    let scheduledAt = zonedWallTimeToUtcMs(
      { year: targetDate.year, month: targetDate.month, day: targetDate.day, hour, minute },
      safeTz
    );

    if (!dayHint && scheduledAt < nowMs - 2 * 60 * 1000) {
      targetDate = addCalendarDays(targetDate, 1);
      scheduledAt = zonedWallTimeToUtcMs(
        { year: targetDate.year, month: targetDate.month, day: targetDate.day, hour, minute },
        safeTz
      );
    }

    return { scheduledAt, sourceTz: safeTz };
  }

  const INLINE_ABBR_PATTERNS = [
    { regex: /\b(CST|CDT)\b/i, tz: 'America/Chicago' },
    { regex: /\b(EST|EDT)\b/i, tz: 'America/New_York' },
    { regex: /\b(MST|MDT)\b/i, tz: 'America/Denver' },
    { regex: /\b(PST|PDT)\b/i, tz: 'America/Los_Angeles' },
    { regex: /\bPKT\b/i, tz: 'Asia/Karachi' },
    { regex: /\bGST\b/i, tz: 'Asia/Dubai' },
    { regex: /\bBST\b/i, tz: 'Europe/London' },
    { regex: /\b(CET|CEST)\b/i, tz: 'Europe/Berlin' },
    { regex: /\bSGT\b/i, tz: 'Asia/Singapore' },
    { regex: /\bJST\b/i, tz: 'Asia/Tokyo' },
    { regex: /\b(AEST|AEDT)\b/i, tz: 'Australia/Sydney' },
    { regex: /\b(UTC|GMT)\b(?![+-]\d)/i, tz: 'UTC' },
    // Case-sensitive IST so German "ist" never triggers Asia/Kolkata
    { regex: /\bIST\b/, tz: 'Asia/Kolkata' }
  ];

  const TWO_LETTER_TZ_MAP = {
    CT: 'America/Chicago',
    ET: 'America/New_York',
    MT: 'America/Denver',
    PT: 'America/Los_Angeles'
  };

  const CITY_CUE_PATTERNS = [
    { regex: /\b(texas|austin|dallas|houston|chicago|central\s+time)\b/i, tz: 'America/Chicago' },
    { regex: /\b(pakistan|karachi|lahore|islamabad)\b/i, tz: 'Asia/Karachi' },
    { regex: /\b(new\s+york|nyc|eastern\s+time)\b/i, tz: 'America/New_York' },
    { regex: /\b(california|pacific\s+time|san\s+francisco|los\s+angeles)\b/i, tz: 'America/Los_Angeles' },
    { regex: /\b(london|uk\s+time)\b/i, tz: 'Europe/London' },
    { regex: /\b(dubai|uae\s+time)\b/i, tz: 'Asia/Dubai' },
    { regex: /\b(riyadh|ksa|saudi\s+time)\b/i, tz: 'Asia/Riyadh' }
  ];

  function detectInlineTimeZone(text) {
    if (!text) return null;
    const input = String(text);

    for (const entry of INLINE_ABBR_PATTERNS) {
      if (entry.regex.test(input)) return entry.tz;
    }

    const shortMatch = input.match(/(?:\d|am|pm|AM|PM)\s*(CT|ET|MT|PT)\b/);
    if (shortMatch && TWO_LETTER_TZ_MAP[shortMatch[1]]) {
      return TWO_LETTER_TZ_MAP[shortMatch[1]];
    }

    const hasTimeContext = /\btime\b|\d{1,2}(?::[0-5]\d)?\s*(?:am|pm)\b|\b(?:at|@)\s*\d{1,2}(?::[0-5]\d)?\b/i.test(input);
    if (hasTimeContext) {
      for (const entry of CITY_CUE_PATTERNS) {
        if (entry.regex.test(input)) return entry.tz;
      }
    }

    return null;
  }

  function resolveChatTimeZone({ text = '', contact = null, folders = [], settings = null } = {}) {
    const localTimeZone =
      settings && isValidTimeZone(settings.homeTimezone)
        ? settings.homeTimezone.trim()
        : getLocalTimeZone();

    const inline = detectInlineTimeZone(text);
    if (inline && isValidTimeZone(inline)) {
      return { timeZone: inline, source: 'message', localTimeZone };
    }

    if (contact && isValidTimeZone(contact.timezone)) {
      return { timeZone: contact.timezone.trim(), source: 'chat', localTimeZone };
    }

    if (contact && Array.isArray(contact.folders) && Array.isArray(folders)) {
      for (const fid of contact.folders) {
        const fld = folders.find((f) => f && f.id === fid);
        if (fld && isValidTimeZone(fld.timezone)) {
          return { timeZone: fld.timezone.trim(), source: 'folder', localTimeZone };
        }
      }
    }

    return { timeZone: localTimeZone, source: 'local', localTimeZone };
  }

  function daySerialInZone(dateMs, tz) {
    const p = getZonedParts(dateMs, tz);
    return Math.floor(Date.UTC(p.year, p.month - 1, p.day) / (24 * 60 * 60 * 1000));
  }

  function formatTimeInZone(dateMs, tz, { includeZone = true, referenceMs = null } = {}) {
    const safeTz = isValidTimeZone(tz) ? tz : getLocalTimeZone();
    const p = getZonedParts(dateMs, safeTz);
    let h = p.hour;
    const ampm = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12;
    const base = `${h}:${String(p.minute).padStart(2, '0')} ${ampm}`;

    let prefix = '';
    if (typeof referenceMs === 'number' && Number.isFinite(referenceMs)) {
      const diffDays = daySerialInZone(dateMs, safeTz) - daySerialInZone(referenceMs, safeTz);
      if (diffDays === 1) prefix = 'Tomorrow ';
      else if (diffDays === -1) prefix = 'Yesterday ';
    }

    const zone = includeZone ? ` ${getShortZoneName(safeTz, dateMs)}` : '';
    return `${prefix}${base}${zone}`;
  }

  function formatDualTimeLabel(dateMs, sourceTz, localTz, nowMs = Date.now()) {
    const safeLocal = isValidTimeZone(localTz) ? localTz : getLocalTimeZone();
    const safeSource = isValidTimeZone(sourceTz) ? sourceTz : safeLocal;

    if (safeSource === safeLocal) {
      return formatTimeInZone(dateMs, safeLocal, { includeZone: true, referenceMs: nowMs });
    }
    const offSrc = getTimeZoneOffsetMs(safeSource, dateMs);
    const offLoc = getTimeZoneOffsetMs(safeLocal, dateMs);
    if (offSrc === offLoc) {
      return formatTimeInZone(dateMs, safeLocal, { includeZone: true, referenceMs: nowMs });
    }

    const srcStr = formatTimeInZone(dateMs, safeSource, { includeZone: true, referenceMs: nowMs });
    const locStr = formatTimeInZone(dateMs, safeLocal, { includeZone: true, referenceMs: nowMs });
    return `${srcStr} → ${locStr}`;
  }

  function getClockStatus(tz, nowMs = Date.now()) {
    const safeTz = isValidTimeZone(tz) ? tz : getLocalTimeZone();
    const p = getZonedParts(nowMs, safeTz);
    const hour = p.hour;
    const timeText = formatTimeInZone(nowMs, safeTz, { includeZone: false });
    const shortZone = getShortZoneName(safeTz, nowMs);
    const isNight = hour >= 22 || hour < 7;
    const isEvening = hour >= 19 && hour < 22;
    const icon = isNight ? '🌙' : isEvening ? '🌆' : '☀️';
    const label = isNight ? 'Night' : isEvening ? 'Evening' : 'Day';
    return {
      timeZone: safeTz,
      timeText,
      shortZone,
      hour,
      isNight,
      icon,
      label
    };
  }

  function getNextMorningMs(tz, targetHour = 9, nowMs = Date.now()) {
    const safeTz = isValidTimeZone(tz) ? tz : getLocalTimeZone();
    const p = getZonedParts(nowMs, safeTz);
    let targetDate = { year: p.year, month: p.month, day: p.day };
    if (p.hour >= targetHour) {
      targetDate = addCalendarDays(targetDate, 1);
    }
    return zonedWallTimeToUtcMs(
      { year: targetDate.year, month: targetDate.month, day: targetDate.day, hour: targetHour, minute: 0 },
      safeTz
    );
  }

  function getOffsetDiffLabel(targetTz, localTz, nowMs = Date.now()) {
    const safeTarget = isValidTimeZone(targetTz) ? targetTz : getLocalTimeZone();
    const safeLocal = isValidTimeZone(localTz) ? localTz : getLocalTimeZone();
    const diffMinutes = Math.round(
      (getTimeZoneOffsetMs(safeTarget, nowMs) - getTimeZoneOffsetMs(safeLocal, nowMs)) / 60000
    );
    if (diffMinutes === 0) return 'Same time';
    const sign = diffMinutes > 0 ? '+' : '-';
    const abs = Math.abs(diffMinutes);
    const hrs = Math.floor(abs / 60);
    const mins = abs % 60;
    return mins > 0 ? `${sign}${hrs}h ${mins}m` : `${sign}${hrs}h`;
  }

  function getFirstName(chatName) {
    const raw = String(chatName || '').trim();
    if (!raw) return 'there';
    const cleaned = raw.split(/[(\[\-,]/)[0].trim();
    const token = cleaned.split(/\s+/)[0];
    return token || 'there';
  }

  function getNextHalfHourMs(nowMs = Date.now()) {
    const d = new Date(nowMs);
    d.setSeconds(0, 0);
    const m = d.getMinutes();
    d.setMinutes(m < 30 ? 30 : 60);
    return d.getTime();
  }

  function formatDateShort(dateMs, tz) {
    const safeTz = isValidTimeZone(tz) ? tz : getLocalTimeZone();
    try {
      return new Intl.DateTimeFormat('en-US', {
        timeZone: safeTz,
        weekday: 'short',
        month: 'short',
        day: 'numeric'
      }).format(new Date(dateMs));
    } catch (_) {
      return new Date(dateMs).toDateString();
    }
  }

  function expandSnippetTemplate(template, ctx = {}) {
    if (!template || typeof template !== 'string') return '';
    if (!template.includes('{{')) return template;

    const nowMs = typeof ctx.nowMs === 'number' ? ctx.nowMs : Date.now();
    const localTz = isValidTimeZone(ctx.localTz) ? ctx.localTz : getLocalTimeZone();
    const theirTz = isValidTimeZone(ctx.theirTz) ? ctx.theirTz : localTz;
    const proposedMs =
      typeof ctx.proposedMs === 'number' && Number.isFinite(ctx.proposedMs)
        ? ctx.proposedMs
        : getNextHalfHourMs(nowMs);
    const focusEndMs = typeof ctx.focusTimerEnd === 'number' ? ctx.focusTimerEnd : null;

    const values = {
      name: getFirstName(ctx.chatName),
      chat: String(ctx.chatName || 'there').trim() || 'there',
      my_time: formatTimeInZone(proposedMs, localTz, { includeZone: true }),
      their_time: formatTimeInZone(proposedMs, theirTz, { includeZone: true }),
      my_now: formatTimeInZone(nowMs, localTz, { includeZone: true }),
      their_now: formatTimeInZone(nowMs, theirTz, { includeZone: true }),
      date: formatDateShort(nowMs, localTz),
      focus_end:
        focusEndMs && focusEndMs > nowMs
          ? formatTimeInZone(focusEndMs, localTz, { includeZone: true })
          : 'shortly'
    };

    return template.replace(/\{\{\s*([a-z_]+)\s*\}\}/gi, (match, key) => {
      const k = key.toLowerCase();
      return Object.prototype.hasOwnProperty.call(values, k) ? values[k] : match;
    });
  }

  const Timezone = {
    COMMON_TIMEZONES,
    getLocalTimeZone,
    isValidTimeZone,
    getZonedParts,
    getTimeZoneOffsetMs,
    getShortZoneName,
    getFriendlyZoneLabel,
    zonedWallTimeToUtcMs,
    addCalendarDays,
    resolveClockInTimeZone,
    detectInlineTimeZone,
    resolveChatTimeZone,
    formatTimeInZone,
    formatDualTimeLabel,
    getClockStatus,
    getNextMorningMs,
    getOffsetDiffLabel,
    expandSnippetTemplate
  };

  root.SmartWA = root.SmartWA || {};
  root.SmartWA.Timezone = Timezone;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Timezone;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
