'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Rules = require('../extension/src/shared/rules.js');
const Constants = require('../extension/src/shared/constants.js');

const FIXED_NOW = new Date('2026-12-29T10:00:00').getTime();

const BASE_CONTACTS = {
  'alex boss': { name: 'Alex Boss', tier: 'vip', sound: 'default' },
  'design lead': { name: 'Design Lead', tier: 'work', sound: 'radar' },
  'noisy memes': { name: 'Noisy Memes', tier: 'muted', sound: 'default' }
};

test('normal message uses default sound and suppresses desktop notif', () => {
  const res = Rules.evaluateIncomingMessage({
    sender: 'Random Friend',
    text: 'Hey how is it going?',
    nowMs: FIXED_NOW,
    settings: Constants.DEFAULT_SETTINGS,
    contacts: BASE_CONTACTS
  });
  assert.equal(res.category, 'normal');
  assert.equal(res.sound, 'soft');
  assert.equal(res.shouldPlaySound, true);
  assert.equal(res.shouldNotify, false);
  assert.equal(res.shouldToast, false);
  assert.equal(res.suppressedByFocus, false);
});

test('VIP contact plays VIP chime and shows notification', () => {
  const res = Rules.evaluateIncomingMessage({
    sender: 'Alex Boss',
    text: 'Good morning',
    nowMs: FIXED_NOW,
    settings: Constants.DEFAULT_SETTINGS,
    contacts: BASE_CONTACTS
  });
  assert.equal(res.category, 'vip');
  assert.equal(res.sound, 'chime');
  assert.equal(res.shouldPlaySound, true);
  assert.equal(res.shouldNotify, true);
  assert.equal(res.shouldToast, true);
});

test('custom contact sound overrides work tier default', () => {
  const res = Rules.evaluateIncomingMessage({
    sender: 'Design Lead',
    text: 'Uploaded the Figma link',
    nowMs: FIXED_NOW,
    settings: Constants.DEFAULT_SETTINGS,
    contacts: BASE_CONTACTS
  });
  assert.equal(res.category, 'work');
  assert.equal(res.sound, 'radar');
  assert.equal(res.shouldPlaySound, true);
  assert.equal(res.shouldNotify, true);
});

test('Focus Mode suppresses normal/work messages but lets VIP, urgent, and meetings through', () => {
  const focusSettings = { ...Constants.DEFAULT_SETTINGS, focusMode: true };

  const normal = Rules.evaluateIncomingMessage({
    sender: 'Random Friend',
    text: 'Lunch?',
    nowMs: FIXED_NOW,
    settings: focusSettings,
    contacts: BASE_CONTACTS
  });
  assert.equal(normal.shouldPlaySound, false);
  assert.equal(normal.shouldNotify, false);
  assert.equal(normal.suppressedByFocus, true);

  const work = Rules.evaluateIncomingMessage({
    sender: 'Design Lead',
    text: 'Minor spacing tweak',
    nowMs: FIXED_NOW,
    settings: focusSettings,
    contacts: BASE_CONTACTS
  });
  assert.equal(work.shouldPlaySound, false);
  assert.equal(work.suppressedByFocus, true);

  const vip = Rules.evaluateIncomingMessage({
    sender: 'Alex Boss',
    text: 'Need a quick update',
    nowMs: FIXED_NOW,
    settings: focusSettings,
    contacts: BASE_CONTACTS
  });
  assert.equal(vip.shouldPlaySound, true);
  assert.equal(vip.shouldNotify, true);
  assert.equal(vip.suppressedByFocus, false);

  const urgent = Rules.evaluateIncomingMessage({
    sender: 'Random Friend',
    text: 'URGENT server down right now',
    nowMs: FIXED_NOW,
    settings: focusSettings,
    contacts: BASE_CONTACTS
  });
  assert.equal(urgent.category, 'urgent');
  assert.equal(urgent.sound, 'urgent');
  assert.equal(urgent.shouldPlaySound, true);
  assert.equal(urgent.suppressedByFocus, false);

  const meeting = Rules.evaluateIncomingMessage({
    sender: 'Noisy Memes',
    text: 'Actually team call at 11am https://meet.google.com/aaa-bbbb-ccc',
    nowMs: FIXED_NOW,
    settings: focusSettings,
    contacts: BASE_CONTACTS
  });
  assert.equal(meeting.category, 'meeting');
  assert.equal(meeting.sound, 'meeting');
  assert.equal(meeting.shouldPlaySound, true);
  assert.equal(meeting.shouldNotify, true);
  assert.equal(meeting.suppressedByFocus, false);
});

test('muted contact stays silent for chatter but breaks through for urgent or meeting', () => {
  const chatter = Rules.evaluateIncomingMessage({
    sender: 'Noisy Memes',
    text: 'lol check this out',
    nowMs: FIXED_NOW,
    settings: Constants.DEFAULT_SETTINGS,
    contacts: BASE_CONTACTS
  });
  assert.equal(chatter.category, 'muted');
  assert.equal(chatter.sound, 'silent');
  assert.equal(chatter.shouldPlaySound, false);
  assert.equal(chatter.shouldNotify, false);

  const urgent = Rules.evaluateIncomingMessage({
    sender: 'Noisy Memes',
    text: 'Emergency call me asap',
    nowMs: FIXED_NOW,
    settings: Constants.DEFAULT_SETTINGS,
    contacts: BASE_CONTACTS
  });
  assert.equal(urgent.category, 'urgent');
  assert.equal(urgent.sound, 'urgent');
  assert.equal(urgent.shouldPlaySound, true);
});

test('custom uploaded music tracks route properly for contacts and categories', () => {
  const contacts = {
    'vip client': { name: 'VIP Client', tier: 'vip', sound: 'custom:trk_song1' },
    'noisy group': { name: 'Noisy Group', tier: 'muted', sound: 'custom:trk_song2' }
  };
  const settings = {
    ...Constants.DEFAULT_SETTINGS,
    focusMode: true,
    meetingSound: 'custom:trk_mtg'
  };

  const vipRes = Rules.evaluateIncomingMessage({
    sender: 'VIP Client',
    text: 'Hello there',
    nowMs: FIXED_NOW,
    settings,
    contacts
  });
  assert.equal(vipRes.sound, 'custom:trk_song1');
  assert.equal(vipRes.shouldPlaySound, true);
  assert.equal(vipRes.suppressedByFocus, false);

  const mutedRes = Rules.evaluateIncomingMessage({
    sender: 'Noisy Group',
    text: 'haha meme',
    nowMs: FIXED_NOW,
    settings,
    contacts
  });
  assert.equal(mutedRes.sound, 'silent');
  assert.equal(mutedRes.shouldPlaySound, false);
  assert.equal(mutedRes.suppressedByFocus, true);

  const mtgRes = Rules.evaluateIncomingMessage({
    sender: 'Noisy Group',
    text: 'Join https://meet.google.com/aaa-bbbb-ccc now',
    nowMs: FIXED_NOW,
    settings,
    contacts
  });
  assert.equal(mtgRes.sound, 'custom:trk_mtg');
  assert.equal(mtgRes.shouldPlaySound, true);
  assert.equal(mtgRes.suppressedByFocus, false);
});

test('custom folders with allowInFocus break through Focus Mode while normal folders stay suppressed', () => {
  const folders = [
    { id: 'fld_clients', name: 'Clients', allowInFocus: true },
    { id: 'fld_social', name: 'Social', allowInFocus: false }
  ];
  const contacts = {
    'acme corp': { name: 'Acme Corp', tier: 'normal', sound: 'default', folders: ['fld_clients'] },
    'bowling club': { name: 'Bowling Club', tier: 'normal', sound: 'default', folders: ['fld_social'] }
  };
  const focusSettings = { ...Constants.DEFAULT_SETTINGS, focusMode: true };

  const clientRes = Rules.evaluateIncomingMessage({
    sender: 'Acme Corp',
    text: 'Quick question on the invoice',
    nowMs: FIXED_NOW,
    settings: focusSettings,
    contacts,
    folders
  });
  assert.equal(clientRes.folderBreakthrough, true);
  assert.equal(clientRes.suppressedByFocus, false);
  assert.equal(clientRes.shouldPlaySound, true);

  const socialRes = Rules.evaluateIncomingMessage({
    sender: 'Bowling Club',
    text: 'Friday night!',
    nowMs: FIXED_NOW,
    settings: focusSettings,
    contacts,
    folders
  });
  assert.equal(socialRes.folderBreakthrough, false);
  assert.equal(socialRes.suppressedByFocus, true);
  assert.equal(socialRes.shouldPlaySound, false);
});
