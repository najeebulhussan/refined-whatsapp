'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Schedule = require('../extension/src/shared/schedule.js');

test('parseHHMM parses valid 24-hour times and rejects invalid values', () => {
  assert.equal(Schedule.parseHHMM('00:00'), 0);
  assert.equal(Schedule.parseHHMM('09:30'), 570);
  assert.equal(Schedule.parseHHMM('23:59'), 1439);
  assert.equal(Schedule.parseHHMM('24:00'), null);
  assert.equal(Schedule.parseHHMM('12:60'), null);
  assert.equal(Schedule.parseHHMM('abc'), null);
  assert.equal(Schedule.parseHHMM(null), null);
});

test('isWithinScheduleWindow handles daytime weekday windows', () => {
  const sched = { enabled: true, days: [1, 2, 3, 4, 5], startTime: '09:00', endTime: '17:00' };

  // Tuesday 2026-12-29 10:30
  const active = Schedule.isWithinScheduleWindow(sched, new Date(2026, 11, 29, 10, 30));
  assert.equal(active.active, true);
  assert.equal(active.windowKey, '2026-12-29_09:00-17:00');

  // Tuesday 2026-12-29 17:00 (end is exclusive)
  const ended = Schedule.isWithinScheduleWindow(sched, new Date(2026, 11, 29, 17, 0));
  assert.equal(ended.active, false);

  // Sunday 2026-12-27 10:30
  const weekend = Schedule.isWithinScheduleWindow(sched, new Date(2026, 11, 27, 10, 30));
  assert.equal(weekend.active, false);

  // Disabled
  const off = Schedule.isWithinScheduleWindow({ ...sched, enabled: false }, new Date(2026, 11, 29, 10, 30));
  assert.equal(off.active, false);
});

test('isWithinScheduleWindow handles overnight windows anchored to start day', () => {
  // Active only Monday nights (dow 1) from 22:00 to 08:00 Tuesday morning
  const sched = { enabled: true, days: [1], startTime: '22:00', endTime: '08:00' };

  // Monday 2026-12-28 23:15 -> active under Monday's windowKey
  const evening = Schedule.isWithinScheduleWindow(sched, new Date(2026, 11, 28, 23, 15));
  assert.equal(evening.active, true);
  assert.equal(evening.windowKey, '2026-12-28_22:00-08:00');

  // Tuesday 2026-12-29 02:30 -> still active under Monday's windowKey
  const morning = Schedule.isWithinScheduleWindow(sched, new Date(2026, 11, 29, 2, 30));
  assert.equal(morning.active, true);
  assert.equal(morning.windowKey, '2026-12-28_22:00-08:00');

  // Tuesday 2026-12-29 23:15 -> inactive because Tuesday (dow 2) is not enabled
  const tuesNight = Schedule.isWithinScheduleWindow(sched, new Date(2026, 11, 29, 23, 15));
  assert.equal(tuesNight.active, false);

  // Monday 2026-12-28 02:30 -> inactive because Sunday (dow 0) is not enabled
  const monEarly = Schedule.isWithinScheduleWindow(sched, new Date(2026, 11, 28, 2, 30));
  assert.equal(monEarly.active, false);
});

test('computeScheduleTransition enters, exits, and respects manual override', () => {
  const base = {
    enabled: true,
    days: [1, 2, 3, 4, 5],
    startTime: '09:00',
    endTime: '17:00',
    lastWindowKey: null,
    manualOverrideKey: null
  };

  // Enter window -> turns Focus ON
  const enter = Schedule.computeScheduleTransition({
    schedule: base,
    nowDate: new Date(2026, 11, 29, 9, 5),
    currentFocusMode: false
  });
  assert.equal(enter.shouldChange, true);
  assert.equal(enter.nextFocusMode, true);
  assert.equal(enter.patchSchedule.lastWindowKey, '2026-12-29_09:00-17:00');

  // Manual override in same window -> stays OFF
  const overridden = Schedule.computeScheduleTransition({
    schedule: { ...base, manualOverrideKey: '2026-12-29_09:00-17:00' },
    nowDate: new Date(2026, 11, 29, 10, 0),
    currentFocusMode: false
  });
  assert.equal(overridden.shouldChange, false);

  // Exit window -> turns Focus OFF and clears keys
  const exit = Schedule.computeScheduleTransition({
    schedule: { ...base, lastWindowKey: '2026-12-29_09:00-17:00', manualOverrideKey: '2026-12-29_09:00-17:00' },
    nowDate: new Date(2026, 11, 29, 17, 5),
    currentFocusMode: true
  });
  assert.equal(exit.shouldChange, true);
  assert.equal(exit.nextFocusMode, false);
  assert.equal(exit.patchSchedule.lastWindowKey, null);
  assert.equal(exit.patchSchedule.manualOverrideKey, null);
});
