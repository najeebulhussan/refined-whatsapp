(function (root) {
  'use strict';

  function parseHHMM(str) {
    if (typeof str !== 'string') return null;
    const match = str.trim().match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
    if (!match) return null;
    const hours = parseInt(match[1], 10);
    const minutes = parseInt(match[2], 10);
    return hours * 60 + minutes;
  }

  function getLocalDateKey(date = new Date()) {
    const d = date instanceof Date ? date : new Date(date);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function isWithinScheduleWindow(schedule, date = new Date()) {
    if (!schedule || !schedule.enabled) {
      return { active: false, windowKey: null };
    }
    const startMin = parseHHMM(schedule.startTime);
    const endMin = parseHHMM(schedule.endTime);
    if (startMin === null || endMin === null || startMin === endMin) {
      return { active: false, windowKey: null };
    }

    const days = Array.isArray(schedule.days) ? schedule.days : [1, 2, 3, 4, 5];
    const now = date instanceof Date ? date : new Date(date);
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const todayDow = now.getDay();
    const todayKey = getLocalDateKey(now);

    if (startMin < endMin) {
      // Daytime window (e.g., 09:00 -> 17:00)
      if (days.includes(todayDow) && nowMin >= startMin && nowMin < endMin) {
        return {
          active: true,
          windowKey: `${todayKey}_${schedule.startTime}-${schedule.endTime}`
        };
      }
      return { active: false, windowKey: null };
    }

    // Overnight window (e.g., 22:00 -> 08:00)
    if (nowMin >= startMin) {
      // Evening leg belongs to today
      if (days.includes(todayDow)) {
        return {
          active: true,
          windowKey: `${todayKey}_${schedule.startTime}-${schedule.endTime}`
        };
      }
      return { active: false, windowKey: null };
    }

    if (nowMin < endMin) {
      // Early morning leg belongs to yesterday's schedule day
      const yesterday = new Date(now);
      yesterday.setDate(yesterday.getDate() - 1);
      const yesterdayDow = yesterday.getDay();
      if (days.includes(yesterdayDow)) {
        const yesterdayKey = getLocalDateKey(yesterday);
        return {
          active: true,
          windowKey: `${yesterdayKey}_${schedule.startTime}-${schedule.endTime}`
        };
      }
    }

    return { active: false, windowKey: null };
  }

  function computeScheduleTransition({ schedule, nowDate = new Date(), currentFocusMode = false }) {
    if (!schedule || !schedule.enabled) {
      return { shouldChange: false, nextFocusMode: Boolean(currentFocusMode), patchSchedule: null };
    }

    const { active, windowKey } = isWithinScheduleWindow(schedule, nowDate);
    const lastWindowKey = schedule.lastWindowKey || null;
    const manualOverrideKey = schedule.manualOverrideKey || null;

    if (active) {
      if (lastWindowKey !== windowKey) {
        if (manualOverrideKey === windowKey) {
          return { shouldChange: false, nextFocusMode: Boolean(currentFocusMode), patchSchedule: null };
        }
        return {
          shouldChange: !currentFocusMode,
          nextFocusMode: true,
          patchSchedule: { lastWindowKey: windowKey }
        };
      }
      return { shouldChange: false, nextFocusMode: Boolean(currentFocusMode), patchSchedule: null };
    }

    // Outside any active window
    if (lastWindowKey !== null || manualOverrideKey !== null) {
      return {
        shouldChange: Boolean(currentFocusMode),
        nextFocusMode: false,
        patchSchedule: { lastWindowKey: null, manualOverrideKey: null }
      };
    }

    return { shouldChange: false, nextFocusMode: Boolean(currentFocusMode), patchSchedule: null };
  }

  const Schedule = {
    parseHHMM,
    getLocalDateKey,
    isWithinScheduleWindow,
    computeScheduleTransition
  };

  root.SmartWA = root.SmartWA || {};
  root.SmartWA.Schedule = Schedule;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Schedule;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
