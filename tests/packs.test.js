'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Packs = require('../extension/src/shared/packs.js');
const Constants = require('../extension/src/shared/constants.js');

test('THEMES contains 5 valid obsidian-glass accent themes with safe fallback', () => {
  assert.equal(Packs.THEME_LIST.length, 5);
  for (const t of Packs.THEME_LIST) {
    assert.ok(t.id && t.label);
    assert.match(t.accent, /^#[0-9a-f]{6}$/i);
    assert.match(t.accentDeep, /^#[0-9a-f]{6}$/i);
  }
  assert.equal(Packs.getTheme('nonexistent').id, 'emerald');
  assert.equal(Packs.getTheme('ocean').id, 'ocean');
});

test('SOUND_PACKS map every alert role to valid built-in or synth recipe sounds', () => {
  const builtinIds = new Set(Object.keys(Constants.SOUNDS));
  const roles = ['vipSound', 'urgentSound', 'meetingSound', 'snoozeSound', 'defaultSound'];
  assert.equal(Packs.SOUND_PACK_LIST.length, 4);
  for (const pack of Packs.SOUND_PACK_LIST) {
    for (const role of roles) {
      const soundId = pack.mapping[role];
      assert.ok(
        builtinIds.has(soundId) || Boolean(Packs.SYNTH_RECIPES[soundId]),
        `Invalid sound "${soundId}" in pack "${pack.id}" for "${role}"`
      );
    }
  }
  assert.equal(Packs.getSoundPack('missing').id, 'studio');
});

test('buildShareableSoundPack strips machine-local custom:<id> refs and validates cleanly', () => {
  const exported = Packs.buildShareableSoundPack({
    name: 'My Zen Mix',
    author: 'Najeeb',
    settings: {
      vipSound: 'custom:trk_local123',
      urgentSound: 'zen_urgent',
      meetingSound: 'retro_meeting',
      snoozeSound: 'radar',
      defaultSound: 'exec_soft'
    }
  });
  assert.equal(exported.format, 'refined-whatsapp-sound-pack');
  assert.equal(exported.mapping.vipSound, 'chime');
  assert.equal(exported.mapping.urgentSound, 'zen_urgent');
  assert.ok(exported.recipes.zen_urgent);
  assert.ok(exported.recipes.retro_meeting);

  const check = Packs.validateSoundPack(JSON.stringify(exported));
  assert.equal(check.ok, true);
  assert.equal(check.pack.name, 'My Zen Mix');
  assert.equal(check.pack.mapping.meetingSound, 'retro_meeting');
});

test('validateSoundPack rejects invalid JSON, wrong format, and out-of-range tones', () => {
  assert.equal(Packs.validateSoundPack('{bad json').ok, false);
  assert.equal(Packs.validateSoundPack({ format: 'wrong', name: 'x', mapping: {} }).ok, false);
  assert.equal(
    Packs.validateSoundPack({
      format: 'refined-whatsapp-sound-pack',
      name: 'Unsafe',
      mapping: { vipSound: 'bad_tone' },
      recipes: {
        bad_tone: {
          label: 'Loud',
          tones: [{ freq: 20000, startOffset: 0, duration: 0.2, peak: 0.2, type: 'sine' }]
        }
      }
    }).ok,
    false
  );
  assert.equal(
    Packs.validateSoundPack({
      format: 'refined-whatsapp-sound-pack',
      name: 'TooMany',
      mapping: {},
      recipes: {
        spam: {
          label: 'Spam',
          tones: Array.from({ length: 11 }, () => ({ freq: 440, startOffset: 0, duration: 0.1, peak: 0.1 }))
        }
      }
    }).ok,
    false
  );
});
