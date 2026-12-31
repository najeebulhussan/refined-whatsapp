(function (root) {
  'use strict';

  const Timezone =
    (root.SmartWA && root.SmartWA.Timezone) ||
    (typeof require !== 'undefined' ? require('./timezone.js') : null);

  const MEETING_PATTERNS = [
    {
      platform: 'Google Meet',
      regex: /(?:https?:\/\/)?meet\.google\.com\/[a-z0-9]{3,}(?:-[a-z0-9]{3,})+(?:\?[^\s"'<>]*)?/i
    },
    {
      platform: 'Zoom',
      regex: /https?:\/\/(?:[a-z0-9-]+\.)?zoom\.(?:us|gov)\/(?:j|my|wc|s)\/[^\s"'<>]+/i
    },
    {
      platform: 'Zoom Gov',
      regex: /https?:\/\/(?:[a-z0-9-]+\.)?zoomgov\.com\/(?:j|my|wc|s)\/[^\s"'<>]+/i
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
    },
    {
      platform: 'Cal.com',
      regex: /(?:https?:\/\/)?(?:app\.)?cal\.com\/[^\s"'<>]+/i
    },
    {
      platform: 'Discord',
      regex: /(?:https?:\/\/)?(?:discord\.gg\/[^\s"'<>]+|discord\.com\/(?:events|channels)\/[^\s"'<>]+)/i
    },
    {
      platform: 'Around',
      regex: /(?:https?:\/\/)?(?:meet\.)?around\.co\/[^\s"'<>]+/i
    },
    {
      platform: 'Google Calendar',
      regex: /(?:https?:\/\/)?calendar\.app\.google\/[^\s"'<>]+/i
    },
    {
      platform: 'Slack Huddle',
      regex: /(?:https?:\/\/)?app\.slack\.com\/huddle\/[^\s"'<>]+/i
    },
    {
      platform: 'Gather',
      regex: /(?:https?:\/\/)?(?:app\.)?gather\.town\/app\/[^\s"'<>]+/i
    }
  ];

  const MEETING_CUE_REGEX = /\b(meet|meeting|call|sync|standup|stand-up|huddle|zoom|teams|demo|interview|webinar|join|joining|catch\s?up|google\s+meet|reuni[oó]n|llamada|videollamada|charla|r[eé]union|appel|visio|besprechung|termin|anruf|videokonferenz|reuni[aã]o|liga[cç][aã]o|chamada)\b|میٹنگ|کال|ملاقات|رابطہ|اجتماع|مكالمة|اتصال|لقاء/i;
  const IMMEDIATE_CUE_REGEX = /\b(joining\s+now|starting\s+now|live\s+now|hop\s+on\s+now|join\s+now|call\s+now|meeting\s+now|right\s+now|ahora|maintenant|jetzt|agora|abhi)\b|ابھی|الآن/i;
  const QUESTION_CUE_REGEX = /^(can\s+you|could\s+you|would\s+you|will\s+you|did\s+you|have\s+you|do\s+you|are\s+you|is\s+it|should\s+we|please\s+send|please\s+share|please\s+check|when\s+(?:is|can|will|are)|where\s+(?:is|are)|what\s+time)\b/i;

  const TOMORROW_REGEX = /\b(tomorrow|ma[nñ]ana|demain|morgen|amanh[aã]|kal)\b|کل|غد[ااً]|بكر[ةه]/i;
  const TODAY_REGEX = /\b(today|hoy|aujourd['’]?hui|heute|hoje|aaj)\b|آج|اليوم/i;

  function normalizeDigits(text) {
    return String(text || '')
      .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
      .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
  }

  function makeRelativeResult(minutes, nowMs, sourceTz = null, localTz = null) {
    if (!Number.isFinite(minutes) || minutes <= 0 || minutes > 1440) return null;
    const scheduledAt = nowMs + minutes * 60 * 1000;
    const label = minutes >= 60
      ? `in ${minutes % 60 === 0 ? `${minutes / 60} hr${minutes === 60 ? '' : 's'}` : `${minutes} mins`}`
      : `in ${minutes} min${minutes === 1 ? '' : 's'}`;
    const res = { scheduledAt, label, isRelative: true };
    if (Timezone && sourceTz && Timezone.isValidTimeZone(sourceTz)) {
      const safeLocal = (localTz && Timezone.isValidTimeZone(localTz)) ? localTz : Timezone.getLocalTimeZone();
      res.sourceTz = sourceTz;
      res.localTz = safeLocal;
      if (sourceTz !== safeLocal) {
        res.dualLabel = Timezone.formatDualTimeLabel(scheduledAt, sourceTz, safeLocal, nowMs);
      }
    }
    return res;
  }

  function makeClockResult(hour, minute, dayWord, nowMs, sourceTz = null, localTz = null) {
    if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;

    if (Timezone && sourceTz && Timezone.isValidTimeZone(sourceTz)) {
      const resolved = Timezone.resolveClockInTimeZone({
        hour,
        minute,
        dayHint: dayWord,
        sourceTz,
        nowMs
      });
      const safeLocal = (localTz && Timezone.isValidTimeZone(localTz)) ? localTz : Timezone.getLocalTimeZone();
      const label = Timezone.formatTimeInZone(resolved.scheduledAt, safeLocal, {
        includeZone: false,
        referenceMs: nowMs
      });
      const dualLabel = Timezone.formatDualTimeLabel(resolved.scheduledAt, resolved.sourceTz, safeLocal, nowMs);
      return {
        scheduledAt: resolved.scheduledAt,
        label,
        dualLabel,
        sourceTz: resolved.sourceTz,
        localTz: safeLocal,
        isRelative: false
      };
    }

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

  function detectDayHint(input) {
    if (TOMORROW_REGEX.test(input)) return 'tomorrow';
    if (TODAY_REGEX.test(input)) return 'today';
    return null;
  }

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

  function extractScheduledTime(text, nowMs = Date.now(), options = {}) {
    if (!text) return null;
    const input = normalizeDigits(String(text));
    const dayHint = detectDayHint(input);
    const inlineTz = Timezone ? Timezone.detectInlineTimeZone(input) : null;
    const sourceTz = inlineTz || (options && options.defaultTimeZone) || null;
    const localTz = (options && options.localTimeZone) || (Timezone ? Timezone.getLocalTimeZone() : null);

    // 1. Relative phrases (EN / ES / FR / DE / PT)
    const relEn = input.match(/\bin\s+(\d+|half\s+an?|an?)\s*(min|mins|minute|minutes|hr|hrs|hour|hours)\b/i);
    if (relEn) {
      const q = relEn[1].toLowerCase();
      const isHour = relEn[2].toLowerCase().startsWith('h');
      const mins = q.startsWith('half') ? (isHour ? 30 : 1) : (q === 'a' || q === 'an' ? (isHour ? 60 : 1) : parseInt(q, 10) * (isHour ? 60 : 1));
      return makeRelativeResult(mins, nowMs, sourceTz, localTz);
    }

    const relEs = input.match(/\ben\s+(\d+|media|una?)\s*(min|mins|minuto|minutos|hr|hrs|hora|horas)\b/i);
    if (relEs) {
      const q = relEs[1].toLowerCase();
      const isHour = relEs[2].toLowerCase().startsWith('h');
      const mins = q === 'media' ? (isHour ? 30 : 1) : (q.startsWith('un') ? (isHour ? 60 : 1) : parseInt(q, 10) * (isHour ? 60 : 1));
      return makeRelativeResult(mins, nowMs, sourceTz, localTz);
    }

    const relFr = input.match(/\bdans\s+(\d+|une\s+demi-?|une?)\s*(min|mins|minute|minutes|h|heure|heures)\b/i);
    if (relFr) {
      const q = relFr[1].toLowerCase();
      const isHour = relFr[2].toLowerCase().startsWith('h');
      const mins = q.includes('demi') ? (isHour ? 30 : 1) : (q.startsWith('un') ? (isHour ? 60 : 1) : parseInt(q, 10) * (isHour ? 60 : 1));
      return makeRelativeResult(mins, nowMs, sourceTz, localTz);
    }

    const relDe = input.match(/\bin\s+(\d+|einer?\s+halben|einer?)\s*(min|minute|minuten|std|stunde|stunden)\b/i);
    if (relDe) {
      const q = relDe[1].toLowerCase();
      const isHour = /^st/i.test(relDe[2]);
      const mins = q.includes('halb') ? (isHour ? 30 : 1) : (q.startsWith('ein') ? (isHour ? 60 : 1) : parseInt(q, 10) * (isHour ? 60 : 1));
      return makeRelativeResult(mins, nowMs, sourceTz, localTz);
    }

    const relPt = input.match(/\bem\s+(\d+|meia|uma?)\s*(min|mins|minuto|minutos|h|hora|horas)\b/i);
    if (relPt) {
      const q = relPt[1].toLowerCase();
      const isHour = relPt[2].toLowerCase().startsWith('h');
      const mins = q === 'meia' ? (isHour ? 30 : 1) : (q.startsWith('um') ? (isHour ? 60 : 1) : parseInt(q, 10) * (isHour ? 60 : 1));
      return makeRelativeResult(mins, nowMs, sourceTz, localTz);
    }

    // Urdu script relative: "10 منٹ میں", "آدھے گھنٹے میں", "2 گھنٹے بعد"
    const relUrHalf = input.match(/(آدھے|ادھے)\s*گھنٹے\s*(?:میں|بعد)/);
    if (relUrHalf) return makeRelativeResult(30, nowMs, sourceTz, localTz);

    const relUr = input.match(/(\d+|ایک)\s*(منٹ|منٹس|گھنٹہ|گھنٹے)\s*(?:میں|بعد)/);
    if (relUr) {
      const qty = relUr[1] === 'ایک' ? 1 : parseInt(relUr[1], 10);
      const isHour = relUr[2].startsWith('گھنٹ');
      return makeRelativeResult(qty * (isHour ? 60 : 1), nowMs, sourceTz, localTz);
    }

    // Roman Urdu relative: "10 min mein", "aadhe ghante baad", "1 ghante mein"
    const relRomanUr = input.match(/\b(\d+|aadhe?|ek)\s*(min|mins|minute|minutes|ghante?|ghanta)\s*(mein|me|baad)\b/i);
    if (relRomanUr) {
      const q = relRomanUr[1].toLowerCase();
      const isHour = relRomanUr[2].toLowerCase().startsWith('g');
      const mins = q.startsWith('aadh') ? (isHour ? 30 : 1) : (q === 'ek' ? (isHour ? 60 : 1) : parseInt(q, 10) * (isHour ? 60 : 1));
      return makeRelativeResult(mins, nowMs, sourceTz, localTz);
    }

    // Arabic relative: "بعد 10 دقائق", "خلال نصف ساعة", "بعد ساعتين", "بعد ساعة"
    const relArTwo = input.match(/(?:بعد|خلال|في)\s*(ساعتين|دقيقتين)/);
    if (relArTwo) return makeRelativeResult(relArTwo[1] === 'ساعتين' ? 120 : 2, nowMs, sourceTz, localTz);

    const relAr = input.match(/(?:بعد|خلال|في)\s*(\d+|نصف|نص)?\s*(دقيقة|دقائق|دقايق|ساعة|ساعات)/);
    if (relAr) {
      const q = relAr[1] || '1';
      const isHour = relAr[2].startsWith('ساع');
      const mins = (q === 'نصف' || q === 'نص') ? (isHour ? 30 : 1) : parseInt(q, 10) * (isHour ? 60 : 1);
      return makeRelativeResult(mins, nowMs, sourceTz, localTz);
    }

    // 2. Immediate meeting phrase ("joining now", "live now", "abhi", "ahora", etc.)
    if (IMMEDIATE_CUE_REGEX.test(input) && MEETING_CUE_REGEX.test(input)) {
      return { scheduledAt: nowMs + 60 * 1000, label: 'Now', isRelative: true };
    }

    // 3. Multi-language clock formats
    // French / Portuguese "à 16h30", "às 14h"
    const clockH = input.match(/(?:à|às|\ba\b)?\s*([01]?\d|2[0-3])\s*h(?:\s*([0-5]\d))?(?!\p{L})/iu);
    if (clockH && (/(?:à|às)/i.test(clockH[0]) || clockH[2] || /\b(r[eé]union|appel|visio|reuni[aã]o|chamada|liga[cç][aã]o)\b/i.test(input))) {
      const res = makeClockResult(parseInt(clockH[1], 10), clockH[2] ? parseInt(clockH[2], 10) : 0, dayHint, nowMs, sourceTz, localTz);
      if (res) return res;
    }

    // German "um 15 Uhr", "14:30 Uhr", "14.30 Uhr"
    const clockDe = input.match(/(?:\bum\s*)?([01]?\d|2[0-3])(?:[:.]([0-5]\d))?\s*Uhr\b/i);
    if (clockDe) {
      const res = makeClockResult(parseInt(clockDe[1], 10), clockDe[2] ? parseInt(clockDe[2], 10) : 0, dayHint, nowMs, sourceTz, localTz);
      if (res) return res;
    }

    // Spanish "a las 16:30", "a las 4pm", "a la 1:30"
    const clockEs = input.match(/\ba\s+las?\s+([01]?\d|2[0-3])(?::([0-5]\d))?(?:\s*(am|pm))?\b/i);
    if (clockEs) {
      let hour = parseInt(clockEs[1], 10);
      const minute = clockEs[2] ? parseInt(clockEs[2], 10) : 0;
      const mer = clockEs[3] ? clockEs[3].toLowerCase() : null;
      if (mer === 'pm' && hour < 12) hour += 12;
      if (mer === 'am' && hour === 12) hour = 0;
      const res = makeClockResult(hour, minute, dayHint, nowMs, sourceTz, localTz);
      if (res) return res;
    }

    // Urdu / Roman Urdu "4 baje shaam", "5:30 بجے", "کل 5 بجے"
    const clockUr = input.match(/(\d{1,2})(?::([0-5]\d))?\s*(?:baje|بجے)(?:\s*(am|pm|subah|shaam|sham|raat|صبح|شام|رات))?/i);
    if (clockUr) {
      let hour = parseInt(clockUr[1], 10);
      const minute = clockUr[2] ? parseInt(clockUr[2], 10) : 0;
      const mer = (clockUr[3] || '').toLowerCase();
      if ((mer === 'pm' || mer === 'shaam' || mer === 'sham' || mer === 'raat' || mer === 'شام' || mer === 'رات') && hour < 12) {
        hour += 12;
      } else if ((mer === 'am' || mer === 'subah' || mer === 'صبح') && hour === 12) {
        hour = 0;
      }
      const res = makeClockResult(hour, minute, dayHint, nowMs, sourceTz, localTz);
      if (res) return res;
    }

    // Arabic "الساعة 4 مساءً", "الساعة 16:30"
    const clockAr = input.match(/الساعة\s*([01]?\d|2[0-3])(?::([0-5]\d))?(?:\s*(صباحا|صباحاً|مساء|مساءً|ص|م))?/);
    if (clockAr) {
      let hour = parseInt(clockAr[1], 10);
      const minute = clockAr[2] ? parseInt(clockAr[2], 10) : 0;
      const mer = clockAr[3] || '';
      if ((mer.startsWith('مساء') || mer === 'م') && hour < 12) hour += 12;
      else if ((mer.startsWith('صباح') || mer === 'ص') && hour === 12) hour = 0;
      const res = makeClockResult(hour, minute, dayHint, nowMs, sourceTz, localTz);
      if (res) return res;
    }

    // 4. Standard 12-hour clock time: "tomorrow at 9am", "at 4:30 pm", "today @ 5pm"
    const clock12Match = input.match(/(?:\b(today|tomorrow)\b\s*)?(?:\b(?:at|by|around|for)\b\s*|@\s*)?(\d{1,2})(?::([0-5]\d))?\s*(am|pm)\b/i);
    if (clock12Match) {
      const localDay = clock12Match[1] ? clock12Match[1].toLowerCase() : dayHint;
      let hour = parseInt(clock12Match[2], 10);
      const minute = clock12Match[3] ? parseInt(clock12Match[3], 10) : 0;
      const meridiem = clock12Match[4].toLowerCase();

      if (hour >= 1 && hour <= 12) {
        if (meridiem === 'pm' && hour !== 12) hour += 12;
        if (meridiem === 'am' && hour === 12) hour = 0;
        const res = makeClockResult(hour, minute, localDay, nowMs, sourceTz, localTz);
        if (res) return res;
      }
    }

    // 5. Standard 24-hour clock time: "at 16:30", "@ 09:00"
    const clock24Match = input.match(/(?:\b(today|tomorrow)\b\s*)?(?:\b(?:at|by|around|for)\b\s*|@\s*)([01]?\d|2[0-3]):([0-5]\d)\b/i);
    if (clock24Match) {
      const localDay = clock24Match[1] ? clock24Match[1].toLowerCase() : dayHint;
      const res = makeClockResult(parseInt(clock24Match[2], 10), parseInt(clock24Match[3], 10), localDay, nowMs, sourceTz, localTz);
      if (res) return res;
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
    const timeInfo = extractScheduledTime(input, nowMs, {
      defaultTimeZone: options.defaultTimeZone || null,
      localTimeZone: options.localTimeZone || null
    });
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

  function normalizePhoneNumber(input) {
    if (!input) return null;
    const raw = String(input).trim();
    // Reject obvious sentences / text containing letters
    if (/[a-zA-Z]/.test(raw)) return null;
    let digits = raw.replace(/\D/g, '');
    if (raw.startsWith('00') && digits.startsWith('00')) {
      digits = digits.slice(2);
    }
    if (digits.length < 7 || digits.length > 15) return null;
    return digits;
  }

  function buildDirectChatUrl(phone, text = '') {
    const digits = normalizePhoneNumber(phone);
    if (!digits) return null;
    const params = new URLSearchParams();
    params.set('phone', digits);
    const trimmed = String(text || '').trim();
    if (trimmed) params.set('text', trimmed);
    return `https://web.whatsapp.com/send?${params.toString()}`;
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
    normalizePhoneNumber,
    buildDirectChatUrl,
    formatTimeLabel
  };

  root.SmartWA = root.SmartWA || {};
  root.SmartWA.Parser = Parser;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Parser;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
