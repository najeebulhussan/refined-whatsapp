(function (root) {
  'use strict';

  const MEETING_PATTERNS = [
    {
      platform: 'Google Meet',
      regex: /(?:https?:\/\/)?meet\.google\.com\/[a-z0-9]{3,}(?:-[a-z0-9]{3,})+(?:\?[^\s"'<>]*)?/i
    },
    {
      platform: 'Zoom',
      regex: /https?:\/\/(?:[a-z0-9-]+\.)?zoom\.us\/(?:j|my|wc)\/[^\s"'<>]+/i
    },
    {
      platform: 'Microsoft Teams',
      regex: /(?:https?:\/\/)?teams\.microsoft\.com\/l\/meetup-join\/[^\s"'<>]+/i
    },
    {
      platform: 'Microsoft Teams',
      regex: /(?:https?:\/\/)?teams\.live\.com\/meet\/[^\s"'<>]+/i
    },
    {
      platform: 'Webex',
      regex: /https?:\/\/(?:[a-z0-9-]+\.)?webex\.com\/(?:meet|join|wbxmjs)\/[^\s"'<>]+/i
    },
    {
      platform: 'Jitsi',
      regex: /(?:https?:\/\/)?meet\.jit\.si\/[^\s"'<>]+/i
    },
    {
      platform: 'Whereby',
      regex: /(?:https?:\/\/)?whereby\.com\/[^\s"'<>]+/i
    },
    {
      platform: 'Calendly',
      regex: /(?:https?:\/\/)?calendly\.com\/[^\s"'<>]+/i
    }
  ];

  const MEETING_CUE_REGEX = /\b(meet|meeting|call|sync|standup|stand-up|huddle|zoom|teams|demo|interview|webinar|join|joining|catch\s?up|google\s+meet)\b/i;
  const IMMEDIATE_CUE_REGEX = /\b(joining\s+now|starting\s+now|live\s+now|hop\s+on\s+now|join\s+now|call\s+now|meeting\s+now|right\s+now)\b/i;
  const QUESTION_CUE_REGEX = /^(can\s+you|could\s+you|would\s+you|will\s+you|did\s+you|have\s+you|do\s+you|are\s+you|is\s+it|should\s+we|please\s+send|please\s+share|please\s+check|when\s+(?:is|can|will|are)|where\s+(?:is|are)|what\s+time)\b/i;

  const PURE_MEETING_KEYWORDS = new Set(['meeting', 'zoom', 'google meet', 'teams', 'call', 'webex', 'joining']);

  function stripTrailingPunctuation(url) {
    return url.replace(/[.,;:!?)\]}>'"]+$/, '');
  }

  function escapeRegex(str) {
    return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function extractMeetingUrl(text) {
    if (!text) return null;
    const input = String(text);
    for (const entry of MEETING_PATTERNS) {
      const match = input.match(entry.regex);
      if (match) {
        let url = stripTrailingPunctuation(match[0]);
        if (!/^https?:\/\//i.test(url)) {
          url = `https://${url}`;
        }
        return { url, platform: entry.platform };
      }
    }
    return null;
  }

  function formatTimeLabel(dateMs) {
    const d = new Date(dateMs);
    let h = d.getHours();
    const m = d.getMinutes();
    const ampm = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12;
    return `${h}:${String(m).padStart(2, '0')} ${ampm}`;
  }

  function extractScheduledTime(text, nowMs = Date.now()) {
    if (!text) return null;
    const input = String(text);

    // 1. Relative phrases: "in 10 mins", "in half an hour", "in 2 hrs", "in an hour"
    const relMatch = input.match(/\bin\s+(\d+|half\s+an?|an?)\s*(min|mins|minute|minutes|hr|hrs|hour|hours)\b/i);
    if (relMatch) {
      const rawQty = relMatch[1].toLowerCase();
      const unit = relMatch[2].toLowerCase();
      const isHour = unit.startsWith('h');
      let minutes;
      if (rawQty.startsWith('half')) {
        minutes = isHour ? 30 : 1;
      } else if (rawQty === 'a' || rawQty === 'an') {
        minutes = isHour ? 60 : 1;
      } else {
        const n = parseInt(rawQty, 10);
        if (!Number.isFinite(n) || n <= 0 || n > 1440) return null;
        minutes = isHour ? n * 60 : n;
      }
      const scheduledAt = nowMs + minutes * 60 * 1000;
      const label = minutes >= 60
        ? `in ${minutes % 60 === 0 ? `${minutes / 60} hr${minutes === 60 ? '' : 's'}` : `${minutes} mins`}`
        : `in ${minutes} min${minutes === 1 ? '' : 's'}`;
      return { scheduledAt, label, isRelative: true };
    }

    // 2. Immediate meeting phrase ("joining now", "live now", "starting now")
    if (IMMEDIATE_CUE_REGEX.test(input) && MEETING_CUE_REGEX.test(input)) {
      return { scheduledAt: nowMs + 60 * 1000, label: 'Now', isRelative: true };
    }

    // 3. 12-hour clock time: "tomorrow at 9am", "at 4:30 pm", "today @ 5pm"
    const clock12Match = input.match(/(?:\b(today|tomorrow)\b\s*)?(?:\b(?:at|by|around|for)\b\s*|@\s*)?(\d{1,2})(?::([0-5]\d))?\s*(am|pm)\b/i);
    if (clock12Match) {
      const dayWord = clock12Match[1] ? clock12Match[1].toLowerCase() : null;
      let hour = parseInt(clock12Match[2], 10);
      const minute = clock12Match[3] ? parseInt(clock12Match[3], 10) : 0;
      const meridiem = clock12Match[4].toLowerCase();

      if (hour >= 1 && hour <= 12) {
        if (meridiem === 'pm' && hour !== 12) hour += 12;
        if (meridiem === 'am' && hour === 12) hour = 0;

        const target = new Date(nowMs);
        target.setSeconds(0, 0);
        target.setHours(hour, minute, 0, 0);

        if (dayWord === 'tomorrow') {
          target.setDate(target.getDate() + 1);
        } else if (!dayWord && target.getTime() < nowMs - 2 * 60 * 1000) {
          target.setDate(target.getDate() + 1);
        }

        const labelPrefix = dayWord === 'tomorrow' || target.getDate() !== new Date(nowMs).getDate()
          ? 'Tomorrow '
          : '';
        return {
          scheduledAt: target.getTime(),
          label: `${labelPrefix}${formatTimeLabel(target.getTime())}`,
          isRelative: false
        };
      }
    }

    // 4. 24-hour clock time: "at 16:30", "@ 09:00"
    const clock24Match = input.match(/(?:\b(today|tomorrow)\b\s*)?(?:\b(?:at|by|around|for)\b\s*|@\s*)([01]?\d|2[0-3]):([0-5]\d)\b/i);
    if (clock24Match) {
      const dayWord = clock24Match[1] ? clock24Match[1].toLowerCase() : null;
      const hour = parseInt(clock24Match[2], 10);
      const minute = parseInt(clock24Match[3], 10);

      const target = new Date(nowMs);
      target.setSeconds(0, 0);
      target.setHours(hour, minute, 0, 0);

      if (dayWord === 'tomorrow') {
        target.setDate(target.getDate() + 1);
      } else if (!dayWord && target.getTime() < nowMs - 2 * 60 * 1000) {
        target.setDate(target.getDate() + 1);
      }

      const labelPrefix = dayWord === 'tomorrow' || target.getDate() !== new Date(nowMs).getDate()
        ? 'Tomorrow '
        : '';
      return {
        scheduledAt: target.getTime(),
        label: `${labelPrefix}${formatTimeLabel(target.getTime())}`,
        isRelative: false
      };
    }

    return null;
  }

  function findMatchedKeywords(text, keywords) {
    if (!text || !Array.isArray(keywords) || keywords.length === 0) return [];
    const input = String(text);
    const matched = [];
    const seen = new Set();

    for (const rawKw of keywords) {
      const kw = String(rawKw || '').trim();
      if (!kw) continue;
      const norm = kw.toLowerCase();
      if (seen.has(norm)) continue;

      const pattern = new RegExp(`(^|[^a-z0-9])${escapeRegex(kw)}($|[^a-z0-9])`, 'i');
      if (pattern.test(input)) {
        seen.add(norm);
        matched.push(kw);
      }
    }
    return matched;
  }

  function parseMessage(text, options = {}) {
    const nowMs = typeof options.nowMs === 'number' ? options.nowMs : Date.now();
    const keywords = Array.isArray(options.keywords) ? options.keywords : [];
    const input = String(text || '').trim();

    const meetingLink = extractMeetingUrl(input);
    const timeInfo = extractScheduledTime(input, nowMs);
    const matchedKeywords = findMatchedKeywords(input, keywords);

    const hasMeetingCue = MEETING_CUE_REGEX.test(input);
    const isMeeting = Boolean(meetingLink || (timeInfo && hasMeetingCue));

    const nonMeetingKeywords = matchedKeywords.filter((kw) => !PURE_MEETING_KEYWORDS.has(kw.toLowerCase()));
    const hasHighUrgencySignal = /!{3,}|\bASAP\b|\bURGENT\b/.test(input);
    const isUrgent = isMeeting
      ? nonMeetingKeywords.length > 0 || hasHighUrgencySignal
      : matchedKeywords.length > 0 || hasHighUrgencySignal;

    const isQuestion = input.includes('?') || QUESTION_CUE_REGEX.test(input);

    return {
      meetingUrl: meetingLink ? meetingLink.url : null,
      platform: meetingLink ? meetingLink.platform : null,
      timeInfo,
      matchedKeywords,
      isMeeting,
      isUrgent,
      isQuestion
    };
  }

  function toGoogleCalendarStamp(ms) {
    const d = new Date(ms);
    const pad = (n) => String(n).padStart(2, '0');
    return (
      d.getUTCFullYear() +
      pad(d.getUTCMonth() + 1) +
      pad(d.getUTCDate()) +
      'T' +
      pad(d.getUTCHours()) +
      pad(d.getUTCMinutes()) +
      pad(d.getUTCSeconds()) +
      'Z'
    );
  }

  function buildGoogleCalendarUrl({ title, details, url, scheduledAt, durationMinutes = 30 }) {
    const startMs = Number.isFinite(scheduledAt) ? scheduledAt : Date.now() + 5 * 60 * 1000;
    const endMs = startMs + durationMinutes * 60 * 1000;
    const dates = `${toGoogleCalendarStamp(startMs)}/${toGoogleCalendarStamp(endMs)}`;

    const params = new URLSearchParams();
    params.set('action', 'TEMPLATE');
    params.set('text', title || 'WhatsApp Meeting');
    params.set('dates', dates);
    const fullDetails = [details || '', url ? `Join link: ${url}` : ''].filter(Boolean).join('\n\n');
    if (fullDetails) params.set('details', fullDetails);
    if (url) params.set('location', url);

    return `https://calendar.google.com/calendar/render?${params.toString()}`;
  }

  function buildOutlookCalendarUrl({ title, details, url, scheduledAt, durationMinutes = 30 }) {
    const startMs = Number.isFinite(scheduledAt) ? scheduledAt : Date.now() + 5 * 60 * 1000;
    const endMs = startMs + durationMinutes * 60 * 1000;

    const params = new URLSearchParams();
    params.set('path', '/calendar/action/compose');
    params.set('rru', 'addevent');
    params.set('subject', title || 'WhatsApp Meeting');
    params.set('startdt', new Date(startMs).toISOString());
    params.set('enddt', new Date(endMs).toISOString());
    const fullDetails = [details || '', url ? `Join link: ${url}` : ''].filter(Boolean).join('\n\n');
    if (fullDetails) params.set('body', fullDetails);
    if (url) params.set('location', url);

    return `https://outlook.live.com/calendar/0/deeplink/compose?${params.toString()}`;
  }

  function escapeIcsText(str) {
    return String(str || '')
      .replace(/\\/g, '\\\\')
      .replace(/\r?\n/g, '\\n')
      .replace(/;/g, '\\;')
      .replace(/,/g, '\\,');
  }

  function buildIcsContent({ title, details, url, scheduledAt, durationMinutes = 30 }) {
    const startMs = Number.isFinite(scheduledAt) ? scheduledAt : Date.now() + 5 * 60 * 1000;
    const endMs = startMs + durationMinutes * 60 * 1000;
    const nowStamp = toGoogleCalendarStamp(Date.now());
    const uid = `smartwa-${startMs}-${Math.random().toString(36).slice(2, 10)}@refined-whatsapp.local`;
    const fullDetails = [details || '', url ? `Join link: ${url}` : ''].filter(Boolean).join('\n\n');

    const lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Refined WhatsApp//EN',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      'BEGIN:VEVENT',
      `UID:${uid}`,
      `DTSTAMP:${nowStamp}`,
      `DTSTART:${toGoogleCalendarStamp(startMs)}`,
      `DTEND:${toGoogleCalendarStamp(endMs)}`,
      `SUMMARY:${escapeIcsText(title || 'WhatsApp Meeting')}`
    ];
    if (fullDetails) lines.push(`DESCRIPTION:${escapeIcsText(fullDetails)}`);
    if (url) lines.push(`LOCATION:${escapeIcsText(url)}`);
    lines.push('END:VEVENT', 'END:VCALENDAR');
    return `${lines.join('\r\n')}\r\n`;
  }

  function buildCalendarUrl(provider, event) {
    if (provider === 'outlook') return buildOutlookCalendarUrl(event);
    return buildGoogleCalendarUrl(event);
  }

  const Parser = {
    extractMeetingUrl,
    extractScheduledTime,
    findMatchedKeywords,
    parseMessage,
    buildGoogleCalendarUrl,
    buildOutlookCalendarUrl,
    buildIcsContent,
    buildCalendarUrl,
    formatTimeLabel
  };

  root.SmartWA = root.SmartWA || {};
  root.SmartWA.Parser = Parser;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Parser;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
