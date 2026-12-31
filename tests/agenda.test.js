'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Agenda = require('../extension/src/shared/agenda.js');

test('computeNextOccurrence rolls Friday afternoon Texas standup to Monday 10:00 AM CDT', () => {
  // Friday 2026-06-12 11:00 CDT = 16:00 UTC (after 10:00 AM standup)
  const nowMs = Date.parse('2026-06-12T16:00:00Z');
  const rec = {
    id: 'rec_tx',
    title: 'Daily TX Standup',
    days: [1, 2, 3, 4, 5],
    timeHHMM: '10:00',
    timezone: 'America/Chicago',
    enabled: true
  };
  const next = Agenda.computeNextOccurrence(rec, nowMs, 'Asia/Karachi');
  assert.ok(next);
  // Monday 2026-06-15 10:00 CDT = 15:00 UTC = 8:00 PM PKT
  assert.equal(new Date(next.scheduledAt).toISOString(), '2026-06-15T15:00:00.000Z');
  assert.equal(next.occurrenceKey, '2026-06-15_10:00');
  assert.match(next.dualLabel, /10:00 AM CDT/);
  assert.match(next.dualLabel, /8:00 PM PKT/);
});

test('computeNextOccurrence respects 5-minute in-progress grace window and paused state', () => {
  // Monday 2026-06-15 10:03 CDT = 15:03 UTC (3 mins into standup)
  const nowMs = Date.parse('2026-06-15T15:03:00Z');
  const rec = {
    id: 'rec_tx',
    title: 'Daily TX Standup',
    days: [1, 2, 3, 4, 5],
    timeHHMM: '10:00',
    timezone: 'America/Chicago',
    enabled: true
  };
  const next = Agenda.computeNextOccurrence(rec, nowMs, 'Asia/Karachi');
  assert.equal(new Date(next.scheduledAt).toISOString(), '2026-06-15T15:00:00.000Z');

  assert.equal(Agenda.computeNextOccurrence({ ...rec, enabled: false }, nowMs, 'Asia/Karachi'), null);
});

test('buildTodayAgenda merges all 6 sources and sorts due items first then chronologically', () => {
  const nowMs = Date.parse('2026-06-15T12:00:00Z');
  const agenda = Agenda.buildTodayAgenda({
    nowMs,
    settings: { homeTimezone: 'Asia/Karachi' },
    meetings: [
      { id: 'm1', title: 'Client Demo', sender: 'Acme', scheduledAt: nowMs + 2 * 3600 * 1000, dismissed: false }
    ],
    recurringMeetings: [
      { id: 'r1', title: 'Daily TX Standup', days: [1, 2, 3, 4, 5], timeHHMM: '10:00', timezone: 'America/Chicago', enabled: true }
    ],
    tasks: [
      { id: 't1', title: 'Send invoice', dueAt: nowMs + 60 * 60 * 1000, done: false }
    ],
    waitingOn: [
      { id: 'w1', chatName: 'Sarah', note: 'Contract', dueAt: nowMs - 60000, triggered: true, resolved: false }
    ],
    scheduledMessages: [
      { id: 'd1', chatName: 'Ali', text: 'Checking in', sendAt: nowMs + 30 * 60 * 1000, triggered: false, sent: false }
    ],
    snoozes: [
      { id: 's1', chatName: 'Design Team', note: 'Review mockups', wakeAt: nowMs + 90 * 60 * 1000, triggered: false, done: false }
    ]
  });

  assert.equal(agenda.length, 6);
  // First item must be the due Waiting-on-Them nudge
  assert.equal(agenda[0].kind, 'waiting');
  assert.equal(agenda[0].isDue, true);
  // Remaining non-due items are ascending by time: draft (+30m), task (+60m), snooze (+90m), meeting (+120m), recurring (+180m)
  assert.deepEqual(
    agenda.slice(1).map((x) => x.kind),
    ['draft', 'task', 'snooze', 'meeting', 'recurring']
  );
});
