'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Timezone = require('../extension/src/shared/timezone.js');
const Parser = require('../extension/src/shared/parser.js');
const Rules = require('../extension/src/shared/rules.js');

test('Pakistan <-> Texas summer DST (CDT, UTC-5 vs PKT UTC+5 = 10h diff)', () => {
  // 2026-06-11 15:00 CDT = 2026-06-11 20:00 UTC = 2026-06-12 01:00 PKT
  const nowMs = Date.parse('2026-06-11T20:00:00Z');
  const diff = Timezone.getOffsetDiffLabel('America/Chicago', 'Asia/Karachi', nowMs);
  assert.equal(diff, '-10h');

  const res = Parser.extractScheduledTime('call today at 4pm', nowMs, {
    defaultTimeZone: 'America/Chicago',
    localTimeZone: 'Asia/Karachi'
  });
  assert.ok(res);
  // 4:00 PM CDT on 2026-06-11 = 21:00 UTC = 2:00 AM PKT on 2026-06-12
  assert.equal(new Date(res.scheduledAt).toISOString(), '2026-06-11T21:00:00.000Z');
  assert.equal(res.sourceTz, 'America/Chicago');
  assert.match(res.dualLabel, /4:00 PM CDT/);
  assert.match(res.dualLabel, /2:00 AM PKT/);
});

test('Pakistan <-> Texas winter standard time (CST, UTC-6 vs PKT UTC+5 = 11h diff)', () => {
  // 2026-01-15 15:00 UTC = 9:00 AM CST = 8:00 PM PKT
  const nowMs = Date.parse('2026-01-15T15:00:00Z');
  const diff = Timezone.getOffsetDiffLabel('America/Chicago', 'Asia/Karachi', nowMs);
  assert.equal(diff, '-11h');

  const res = Parser.extractScheduledTime('meeting at 10am', nowMs, {
    defaultTimeZone: 'America/Chicago',
    localTimeZone: 'Asia/Karachi'
  });
  assert.ok(res);
  // 10:00 AM CST = 16:00 UTC = 9:00 PM PKT
  assert.equal(new Date(res.scheduledAt).toISOString(), '2026-01-15T16:00:00.000Z');
  assert.match(res.dualLabel, /10:00 AM CST/);
  assert.match(res.dualLabel, /9:00 PM PKT/);
});

test('Inline timezone overrides chat default timezone', () => {
  const nowMs = Date.parse('2026-06-11T14:00:00Z');
  const res = Parser.extractScheduledTime('Meet at 3pm EST', nowMs, {
    defaultTimeZone: 'America/Chicago',
    localTimeZone: 'Asia/Karachi'
  });
  assert.ok(res);
  assert.equal(res.sourceTz, 'America/New_York');
  // 3:00 PM EDT = 19:00 UTC = 12:00 AM PKT (next day)
  assert.equal(new Date(res.scheduledAt).toISOString(), '2026-06-11T19:00:00.000Z');
  assert.match(res.dualLabel, /3:00 PM EDT/);
  assert.match(res.dualLabel, /PKT/);
});

test('German "ist" does NOT falsely trigger IST (Asia/Kolkata)', () => {
  assert.equal(Timezone.detectInlineTimeZone('Das Meeting ist um 15 Uhr'), null);
  assert.equal(Timezone.detectInlineTimeZone('Call at 6pm IST'), 'Asia/Kolkata');
  assert.equal(Timezone.detectInlineTimeZone('Standup 10am CT'), 'America/Chicago');
});

test('Folder timezone inheritance works in Rules.evaluateIncomingMessage', () => {
  const nowMs = Date.parse('2026-06-11T20:00:00Z');
  const folders = [
    { id: 'fld_tx', name: 'Texas Team', allowInFocus: true, timezone: 'America/Chicago' }
  ];
  const contacts = {
    'austin client': { name: 'Austin Client', tier: 'work', sound: 'default', folders: ['fld_tx'] }
  };
  const decision = Rules.evaluateIncomingMessage({
    sender: 'Austin Client',
    text: 'Can we jump on a call today at 4pm?',
    nowMs,
    settings: { homeTimezone: 'Asia/Karachi' },
    contacts,
    folders
  });

  assert.equal(decision.resolvedTimezone.timeZone, 'America/Chicago');
  assert.equal(decision.resolvedTimezone.source, 'folder');
  assert.equal(decision.parsed.isMeeting, true);
  assert.equal(new Date(decision.parsed.timeInfo.scheduledAt).toISOString(), '2026-06-11T21:00:00.000Z');
  assert.match(decision.parsed.timeInfo.dualLabel, /CDT/);
  assert.match(decision.parsed.timeInfo.dualLabel, /PKT/);
});

test('getNextMorningMs returns next 9:00 AM in target timezone', () => {
  // At 2026-06-11 20:00 UTC, it is 15:00 CDT in Texas -> next 9 AM is 2026-06-12 09:00 CDT = 14:00 UTC
  const nowMs = Date.parse('2026-06-11T20:00:00Z');
  const next9 = Timezone.getNextMorningMs('America/Chicago', 9, nowMs);
  assert.equal(new Date(next9).toISOString(), '2026-06-12T14:00:00.000Z');

  // At 2026-06-11 12:00 UTC, it is 07:00 CDT in Texas -> next 9 AM is same day 2026-06-11 09:00 CDT = 14:00 UTC
  const earlyMs = Date.parse('2026-06-11T12:00:00Z');
  const sameDay9 = Timezone.getNextMorningMs('America/Chicago', 9, earlyMs);
  assert.equal(new Date(sameDay9).toISOString(), '2026-06-11T14:00:00.000Z');
});

test('expandSnippetTemplate replaces name, times, now, and focus_end', () => {
  const nowMs = Date.parse('2026-06-11T20:10:00Z');
  const proposedMs = Date.parse('2026-06-11T21:00:00Z');
  const focusTimerEnd = Date.parse('2026-06-11T20:45:00Z');
  const out = Timezone.expandSnippetTemplate(
    'Hi {{name}}, sync at {{their_time}} ({{my_time}}). Back by {{focus_end}}.',
    {
      chatName: 'Alex (Texas Lead)',
      theirTz: 'America/Chicago',
      localTz: 'Asia/Karachi',
      nowMs,
      proposedMs,
      focusTimerEnd
    }
  );
  assert.equal(out, 'Hi Alex, sync at 4:00 PM CDT (2:00 AM PKT). Back by 1:45 AM PKT.');
});
