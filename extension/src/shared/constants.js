(function (root) {
  'use strict';

  const SOUNDS = {
    chime: {
      id: 'chime',
      label: 'Chime (VIP)',
      description: 'Warm ascending bell triad'
    },
    urgent: {
      id: 'urgent',
      label: 'Urgent Pulse',
      description: 'Crisp triple attention pulse'
    },
    meeting: {
      id: 'meeting',
      label: 'Meeting Arpeggio',
      description: 'Bright 4-note calendar chime'
    },
    soft: {
      id: 'soft',
      label: 'Soft Tap',
      description: 'Subtle low-key marimba tap'
    },
    radar: {
      id: 'radar',
      label: 'Radar Ping',
      description: 'Double sonar reminder ping'
    },
    silent: {
      id: 'silent',
      label: 'Silent',
      description: 'No sound played'
    }
  };

  const SOUND_LIST = Object.values(SOUNDS);

  const TIERS = {
    vip: { id: 'vip', label: 'VIP', color: '#f59e0b' },
    work: { id: 'work', label: 'Work', color: '#38bdf8' },
    normal: { id: 'normal', label: 'Normal', color: '#94a3b8' },
    muted: { id: 'muted', label: 'Muted', color: '#64748b' }
  };

  const TIER_LIST = Object.values(TIERS);

  const DEFAULT_KEYWORDS = [
    'urgent',
    'asap',
    'emergency',
    'call me',
    'deadline',
    'joining',
    'waiting for you',
    'live now',
    'important',
    'server down',
    'meeting',
    'zoom',
    'google meet'
  ];

  const DEFAULT_SNIPPETS = [
    { trigger: '/busy', text: "In a meeting right now — I'll get back to you shortly." },
    { trigger: '/call', text: 'Can we jump on a quick call in 10 mins?' },
    { trigger: '/join', text: 'Joining the call in 2 minutes!' },
    { trigger: '/noted', text: 'Got it, noted — will follow up soon.' },
    { trigger: '/later', text: "I'm deep in a task right now; will review and reply in an hour." },
    { trigger: '/sync', text: "Hi {{name}}, let's sync at {{their_time}} ({{my_time}} my time)." }
  ];

  const DEFAULT_WORK_SCHEDULE = {
    enabled: false,
    days: [1, 2, 3, 4, 5],
    startTime: '09:00',
    endTime: '17:00',
    lastWindowKey: null,
    manualOverrideKey: null
  };

  const DEFAULT_FOLDERS = [
    { id: 'fld_work', name: 'Work', icon: '💼', color: '#38bdf8', allowInFocus: false },
    { id: 'fld_clients', name: 'Clients', icon: '🤝', color: '#fbbf24', allowInFocus: true }
  ];

  const VOICE_SPEEDS = [1, 1.5, 2, 2.5, 3];

  const DEFAULT_SETTINGS = {
    focusMode: false,
    muteDefaultSound: true,
    hardMuteTab: false,
    privacyBlur: false,
    desktopNotifications: true,
    inPageToasts: true,
    onboardingDismissed: false,
    volume: 0.75,
    meetingLeadMinutes: 5,
    calendarProvider: 'google',
    theme: 'emerald',
    soundPack: 'studio',
    customSynthRecipes: {},
    defaultSound: 'soft',
    vipSound: 'chime',
    urgentSound: 'urgent',
    meetingSound: 'meeting',
    snoozeSound: 'radar',
    customSoundMaxSec: 6,
    myName: '',
    homeTimezone: '',
    worldClocks: ['America/Chicago', 'Europe/London', 'Asia/Dubai'],
    stealthTabMode: false,
    stealthTabTitle: 'Workspace Notes',
    vipTabUnreadCount: true,
    voiceNoteSpeed: 1,
    busyQuickReplyBar: true,
    geminiApiKey: '',
    geminiModel: 'gemini-2.5-flash',
    workSchedule: { ...DEFAULT_WORK_SCHEDULE, days: DEFAULT_WORK_SCHEDULE.days.slice() },
    keywords: DEFAULT_KEYWORDS.slice(),
    snippets: DEFAULT_SNIPPETS.map((s) => ({ ...s }))
  };

  const CATEGORY_META = {
    meeting: { label: 'Meeting', color: '#38bdf8', icon: '📅' },
    urgent: { label: 'Urgent', color: '#ef4444', icon: '⚡' },
    vip: { label: 'VIP', color: '#f59e0b', icon: '★' },
    work: { label: 'Work', color: '#00a884', icon: '💼' },
    normal: { label: 'Message', color: '#94a3b8', icon: '💬' },
    muted: { label: 'Muted', color: '#64748b', icon: '🔇' }
  };

  function normalizeKey(name) {
    return String(name || '')
      .trim()
      .replace(/\s+/g, ' ')
      .toLowerCase();
  }

  function makeId(prefix = 'id') {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  }

  function isCustomSound(soundId) {
    return typeof soundId === 'string' && soundId.startsWith('custom:');
  }

  function getCustomSoundId(soundId) {
    return isCustomSound(soundId) ? soundId.slice('custom:'.length) : '';
  }

  const Constants = {
    SOUNDS,
    SOUND_LIST,
    TIERS,
    TIER_LIST,
    VOICE_SPEEDS,
    DEFAULT_KEYWORDS,
    DEFAULT_SNIPPETS,
    DEFAULT_WORK_SCHEDULE,
    DEFAULT_FOLDERS,
    DEFAULT_SETTINGS,
    CATEGORY_META,
    normalizeKey,
    makeId,
    isCustomSound,
    getCustomSoundId
  };

  root.SmartWA = root.SmartWA || {};
  root.SmartWA.Constants = Constants;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Constants;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
