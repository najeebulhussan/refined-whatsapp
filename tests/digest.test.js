'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Digest = require('../extension/src/shared/digest.js');
const Constants = require('../extension/src/shared/constants.js');

const FIXED_NOW = new Date('2026-12-29T12:00:00').getTime();

test('parseWhatsAppPrePlainText parses 24h and 12h WhatsApp headers', () => {
  const a = Digest.parseWhatsAppPrePlainText('[14:05, 29/12/2026] Alex Boss: ');
  assert.equal(a.timestamp, '14:05, 29/12/2026');
  assert.equal(a.sender, 'Alex Boss');

  const b = Digest.parseWhatsAppPrePlainText('[2:05 PM, 12/29/2026] Product Team: ');
  assert.equal(b.timestamp, '2:05 PM, 12/29/2026');
  assert.equal(b.sender, 'Product Team');

  const c = Digest.parseWhatsAppPrePlainText('');
  assert.equal(c.timestamp, null);
  assert.equal(c.sender, '');
});

test('extractGeneralLinks returns non-meeting links and deduplicates', () => {
  const text = 'Docs https://example.com/spec, duplicate https://example.com/spec. Call https://meet.google.com/abc-defg-hij';
  const links = Digest.extractGeneralLinks(text);
  assert.deepEqual(links, ['https://example.com/spec']);
});

test('buildLocalDigest handles empty message array gracefully', () => {
  const d = Digest.buildLocalDigest([], { keywords: Constants.DEFAULT_KEYWORDS, nowMs: FIXED_NOW });
  assert.equal(d.stats.total, 0);
  assert.equal(d.meetings.length, 0);
  assert.equal(d.urgent.length, 0);
  assert.equal(d.questions.length, 0);
  assert.equal(d.headline, 'No messages to summarize');
});

test('buildLocalDigest categorizes meetings, urgent, mentions, links, unanswered questions, and top senders', () => {
  const messages = [
    { isOutgoing: false, sender: 'Alex', text: 'Can you send the deck before lunch?' },
    { isOutgoing: true, sender: 'You', text: 'Sent just now!' },
    { isOutgoing: false, sender: 'Sarah', text: 'URGENT server down on staging!' },
    { isOutgoing: false, sender: 'Sarah', text: 'Join sync in 10 mins https://meet.google.com/abc-defg-hij' },
    { isOutgoing: false, sender: 'Mike', text: 'Hey Najeeb check https://github.com/org/repo/pull/42' },
    { isOutgoing: false, sender: 'Alex', text: 'Are we shipping today?' },
    { isOutgoing: false, sender: 'Sarah', text: '@mike please confirm QA status' }
  ];

  const d = Digest.buildLocalDigest(messages, {
    keywords: Constants.DEFAULT_KEYWORDS,
    myName: 'Najeeb',
    nowMs: FIXED_NOW
  });

  assert.equal(d.stats.total, 7);
  assert.equal(d.stats.incoming, 6);
  assert.equal(d.stats.outgoing, 1);
  assert.equal(d.stats.uniqueSenders, 3);

  assert.equal(d.meetings.length, 1);
  assert.equal(d.meetings[0].platform, 'Google Meet');
  assert.equal(d.meetings[0].url, 'https://meet.google.com/abc-defg-hij');

  assert.equal(d.urgent.length, 1);
  assert.equal(d.urgent[0].sender, 'Sarah');

  // First question by Alex was answered by outgoing reply; only later question remains
  assert.equal(d.questions.length, 1);
  assert.equal(d.questions[0].sender, 'Alex');
  assert.equal(d.questions[0].text, 'Are we shipping today?');

  // Mentions include name match ("Najeeb") and "@mike"
  assert.equal(d.mentions.length, 2);

  // Meeting link is excluded from general links
  assert.deepEqual(d.links, [{ sender: 'Mike', url: 'https://github.com/org/repo/pull/42' }]);

  // Top senders sorted descending
  assert.equal(d.topSenders[0].sender, 'Sarah');
  assert.equal(d.topSenders[0].count, 3);
  assert.ok(d.headline.includes('7 messages'));
  assert.ok(d.headline.includes('1 meeting'));
});

test('formatTranscriptMarkdown outputs clean readable Markdown transcript', () => {
  const md = Digest.formatTranscriptMarkdown('Product Team', [
    { isOutgoing: false, sender: 'Alex', timestamp: '10:05 AM', text: 'Ready for review?' },
    { isOutgoing: true, sender: 'You', timestamp: '10:06 AM', text: 'Yes, sharing now.' }
  ]);
  assert.ok(md.startsWith('# Chat Transcript: Product Team\n'));
  assert.ok(md.includes('- **Alex** _(10:05 AM)_: Ready for review?'));
  assert.ok(md.includes('- **You** _(10:06 AM)_: Yes, sharing now.'));
});
