'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Parser = require('../extension/src/shared/parser.js');
const Constants = require('../extension/src/shared/constants.js');

const FIXED_NOW = new Date('2026-12-29T10:00:00').getTime();

test('extractMeetingUrl detects Google Meet with trailing punctuation', () => {
  const res = Parser.extractMeetingUrl('Join here https://meet.google.com/abc-defg-hij).');
  assert.ok(res);
  assert.equal(res.platform, 'Google Meet');
  assert.equal(res.url, 'https://meet.google.com/abc-defg-hij');
});

test('extractMeetingUrl detects protocol-less Google Meet URL', () => {
  const res = Parser.extractMeetingUrl('Link: meet.google.com/xyz-mnop-qrs!');
  assert.ok(res);
  assert.equal(res.platform, 'Google Meet');
  assert.equal(res.url, 'https://meet.google.com/xyz-mnop-qrs');
});

test('extractMeetingUrl detects Zoom, Teams, Webex, Jitsi, and Calendly', () => {
  assert.equal(Parser.extractMeetingUrl('https://us02web.zoom.us/j/1234567890?pwd=abc,').platform, 'Zoom');
  assert.equal(Parser.extractMeetingUrl('https://teams.microsoft.com/l/meetup-join/19%3ameeting').platform, 'Microsoft Teams');
  assert.equal(Parser.extractMeetingUrl('https://acme.webex.com/meet/john.doe').platform, 'Webex');
  assert.equal(Parser.extractMeetingUrl('https://meet.jit.si/SmartWATeamSync').platform, 'Jitsi');
  assert.equal(Parser.extractMeetingUrl('Book time at https://calendly.com/najeeb/30min.').platform, 'Calendly');
});

test('extractMeetingUrl returns null for regular text or unrelated URLs', () => {
  assert.equal(Parser.extractMeetingUrl('Check out https://example.com/docs'), null);
  assert.equal(Parser.extractMeetingUrl('See you later'), null);
});

test('extractScheduledTime parses relative minutes and hours', () => {
  const m10 = Parser.extractScheduledTime('Call starting in 10 mins', FIXED_NOW);
  assert.equal(m10.isRelative, true);
  assert.equal(m10.scheduledAt, FIXED_NOW + 10 * 60 * 1000);
  assert.equal(m10.label, 'in 10 mins');

  const half = Parser.extractScheduledTime('Let us sync in half an hour', FIXED_NOW);
  assert.equal(half.scheduledAt, FIXED_NOW + 30 * 60 * 1000);

  const twoHr = Parser.extractScheduledTime('Demo in 2 hrs', FIXED_NOW);
  assert.equal(twoHr.scheduledAt, FIXED_NOW + 120 * 60 * 1000);
  assert.equal(twoHr.label, 'in 2 hrs');
});

test('extractScheduledTime parses 12-hour and 24-hour clock times with rollover', () => {
  const sameDay = Parser.extractScheduledTime('Standup at 4:30pm', FIXED_NOW);
  const d1 = new Date(sameDay.scheduledAt);
  assert.equal(d1.getDate(), 29);
  assert.equal(d1.getHours(), 16);
  assert.equal(d1.getMinutes(), 30);

  const tomorrow = Parser.extractScheduledTime('Meeting tomorrow at 9am', FIXED_NOW);
  const d2 = new Date(tomorrow.scheduledAt);
  assert.equal(d2.getDate(), 30);
  assert.equal(d2.getHours(), 9);
  assert.equal(d2.getMinutes(), 0);
  assert.ok(tomorrow.label.startsWith('Tomorrow '));

  const pastRollover = Parser.extractScheduledTime('Sync at 8:00 am', FIXED_NOW);
  const d3 = new Date(pastRollover.scheduledAt);
  assert.equal(d3.getDate(), 30);
  assert.equal(d3.getHours(), 8);

  const h24 = Parser.extractScheduledTime('Review @ 16:00', FIXED_NOW);
  const d4 = new Date(h24.scheduledAt);
  assert.equal(d4.getDate(), 29);
  assert.equal(d4.getHours(), 16);
  assert.equal(d4.getMinutes(), 0);
});

test('extractScheduledTime handles immediate meeting cues and ignores plain text', () => {
  const nowInfo = Parser.extractScheduledTime('We are joining now on the call', FIXED_NOW);
  assert.ok(nowInfo);
  assert.equal(nowInfo.label, 'Now');
  assert.equal(nowInfo.scheduledAt, FIXED_NOW + 60 * 1000);

  assert.equal(Parser.extractScheduledTime('Thanks for sending the PDF!', FIXED_NOW), null);
});

test('parseMessage classifies meeting, urgent, and question accurately', () => {
  const mtg = Parser.parseMessage('Quick call at 3pm? https://meet.google.com/abc-defg-hij', {
    nowMs: FIXED_NOW,
    keywords: Constants.DEFAULT_KEYWORDS
  });
  assert.equal(mtg.isMeeting, true);
  assert.equal(mtg.isUrgent, false);
  assert.equal(mtg.isQuestion, true);

  const urgentMtg = Parser.parseMessage('URGENT: join our zoom in 5 mins', {
    nowMs: FIXED_NOW,
    keywords: Constants.DEFAULT_KEYWORDS
  });
  assert.equal(urgentMtg.isMeeting, true);
  assert.equal(urgentMtg.isUrgent, true);

  const plainQ = Parser.parseMessage('Can you share the updated invoice', {
    nowMs: FIXED_NOW,
    keywords: Constants.DEFAULT_KEYWORDS
  });
  assert.equal(plainQ.isMeeting, false);
  assert.equal(plainQ.isQuestion, true);

  const normal = Parser.parseMessage('Sounds good, thanks!', {
    nowMs: FIXED_NOW,
    keywords: Constants.DEFAULT_KEYWORDS
  });
  assert.equal(normal.isMeeting, false);
  assert.equal(normal.isUrgent, false);
  assert.equal(normal.isQuestion, false);
});

test('buildGoogleCalendarUrl formats UTC timestamps and encodes fields', () => {
  const url = Parser.buildGoogleCalendarUrl({
    title: 'Client & Team Sync',
    details: 'Review roadmap',
    url: 'https://meet.google.com/abc-defg-hij',
    scheduledAt: Date.UTC(2026, 11, 29, 12, 0, 0),
    durationMinutes: 30
  });
  assert.ok(url.startsWith('https://calendar.google.com/calendar/render?'));
  const parsed = new URL(url);
  assert.equal(parsed.searchParams.get('action'), 'TEMPLATE');
  assert.equal(parsed.searchParams.get('text'), 'Client & Team Sync');
  assert.equal(parsed.searchParams.get('dates'), '20261229T120000Z/20261229T123000Z');
  assert.equal(parsed.searchParams.get('location'), 'https://meet.google.com/abc-defg-hij');
});

test('buildOutlookCalendarUrl builds valid Outlook deeplink with ISO UTC timestamps', () => {
  const url = Parser.buildOutlookCalendarUrl({
    title: 'Design Review',
    details: 'Walk through mockups',
    url: 'https://us02web.zoom.us/j/99887766',
    scheduledAt: Date.UTC(2026, 11, 29, 14, 0, 0),
    durationMinutes: 45
  });
  assert.ok(url.startsWith('https://outlook.live.com/calendar/0/deeplink/compose?'));
  const parsed = new URL(url);
  assert.equal(parsed.searchParams.get('subject'), 'Design Review');
  assert.equal(parsed.searchParams.get('startdt'), '2026-12-29T14:00:00.000Z');
  assert.equal(parsed.searchParams.get('enddt'), '2026-12-29T14:45:00.000Z');
  assert.equal(parsed.searchParams.get('location'), 'https://us02web.zoom.us/j/99887766');
});

test('buildIcsContent outputs valid RFC 5545 calendar event with escaping', () => {
  const ics = Parser.buildIcsContent({
    title: 'Sync; Product, Design',
    details: 'Line 1\nLine 2',
    url: 'https://meet.google.com/abc-defg-hij',
    scheduledAt: Date.UTC(2026, 11, 29, 15, 0, 0),
    durationMinutes: 30
  });
  assert.ok(ics.includes('BEGIN:VCALENDAR\r\n'));
  assert.ok(ics.includes('BEGIN:VEVENT\r\n'));
  assert.ok(ics.includes('DTSTART:20261229T150000Z\r\n'));
  assert.ok(ics.includes('DTEND:20261229T153000Z\r\n'));
  assert.ok(ics.includes('SUMMARY:Sync\\; Product\\, Design\r\n'));
  assert.ok(ics.includes('DESCRIPTION:Line 1\\nLine 2\\n\\nJoin link: https://meet.google.com/abc-defg-hij\r\n'));
  assert.ok(ics.includes('LOCATION:https://meet.google.com/abc-defg-hij\r\n'));
  assert.ok(ics.endsWith('END:VEVENT\r\nEND:VCALENDAR\r\n'));
});

test('buildCalendarUrl dispatches Google and Outlook providers', () => {
  const evt = { title: 'Test', scheduledAt: Date.UTC(2026, 11, 29, 16, 0, 0) };
  assert.ok(Parser.buildCalendarUrl('google', evt).startsWith('https://calendar.google.com/'));
  assert.ok(Parser.buildCalendarUrl('outlook', evt).startsWith('https://outlook.live.com/'));
  assert.ok(Parser.buildCalendarUrl(undefined, evt).startsWith('https://calendar.google.com/'));
});
