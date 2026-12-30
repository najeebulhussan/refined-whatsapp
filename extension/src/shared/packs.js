(function (root) {
  'use strict';

  const THEMES = {
    emerald: {
      id: 'emerald',
      label: 'Emerald',
      accent: '#00d2a0',
      accentDeep: '#00a884',
      glowRgb: '0, 210, 160'
    },
    ocean: {
      id: 'ocean',
      label: 'Ocean',
      accent: '#38bdf8',
      accentDeep: '#0284c7',
      glowRgb: '56, 189, 248'
    },
    amethyst: {
      id: 'amethyst',
      label: 'Amethyst',
      accent: '#a78bfa',
      accentDeep: '#7c3aed',
      glowRgb: '167, 139, 250'
    },
    sunset: {
      id: 'sunset',
      label: 'Sunset',
      accent: '#fb923c',
      accentDeep: '#ea580c',
      glowRgb: '251, 146, 60'
    },
    rose: {
      id: 'rose',
      label: 'Rose',
      accent: '#fb7185',
      accentDeep: '#e11d48',
      glowRgb: '251, 113, 133'
    }
  };

  const THEME_LIST = Object.values(THEMES);

  const SYNTH_RECIPES = {
    // Zen Minimal (gentle pentatonic bells & wood taps)
    zen_chime: {
      label: 'Zen Bell',
      tones: [
        { freq: 392.0, startOffset: 0.0, duration: 0.65, type: 'sine', peak: 0.22, overtone: true },
        { freq: 587.33, startOffset: 0.16, duration: 0.85, type: 'sine', peak: 0.18, overtone: false }
      ]
    },
    zen_urgent: {
      label: 'Zen Pulse',
      tones: [
        { freq: 523.25, startOffset: 0.0, duration: 0.24, type: 'triangle', peak: 0.2, overtone: false },
        { freq: 659.25, startOffset: 0.18, duration: 0.34, type: 'triangle', peak: 0.22, overtone: false }
      ]
    },
    zen_meeting: {
      label: 'Zen Gong',
      tones: [
        { freq: 329.63, startOffset: 0.0, duration: 0.9, type: 'sine', peak: 0.24, overtone: true },
        { freq: 493.88, startOffset: 0.18, duration: 0.95, type: 'sine', peak: 0.18, overtone: true },
        { freq: 659.25, startOffset: 0.36, duration: 1.0, type: 'sine', peak: 0.14, overtone: false }
      ]
    },
    zen_soft: {
      label: 'Zen Tap',
      tones: [
        { freq: 440.0, startOffset: 0.0, duration: 0.18, type: 'sine', peak: 0.14, overtone: false }
      ]
    },
    zen_radar: {
      label: 'Zen Echo',
      tones: [
        { freq: 523.25, startOffset: 0.0, duration: 0.35, type: 'sine', peak: 0.18, overtone: false },
        { freq: 392.0, startOffset: 0.24, duration: 0.48, type: 'sine', peak: 0.14, overtone: false }
      ]
    },

    // Retro Synth (crisp arcade arpeggios)
    retro_chime: {
      label: 'Retro Level',
      tones: [
        { freq: 523.25, startOffset: 0.0, duration: 0.1, type: 'square', peak: 0.09, overtone: false },
        { freq: 659.25, startOffset: 0.09, duration: 0.1, type: 'square', peak: 0.09, overtone: false },
        { freq: 783.99, startOffset: 0.18, duration: 0.1, type: 'square', peak: 0.09, overtone: false },
        { freq: 1046.5, startOffset: 0.27, duration: 0.24, type: 'triangle', peak: 0.18, overtone: false }
      ]
    },
    retro_urgent: {
      label: 'Retro Alert',
      tones: [
        { freq: 987.77, startOffset: 0.0, duration: 0.09, type: 'square', peak: 0.1, overtone: false },
        { freq: 740.0, startOffset: 0.1, duration: 0.09, type: 'square', peak: 0.1, overtone: false },
        { freq: 987.77, startOffset: 0.2, duration: 0.14, type: 'square', peak: 0.11, overtone: false }
      ]
    },
    retro_meeting: {
      label: 'Retro Fanfare',
      tones: [
        { freq: 587.33, startOffset: 0.0, duration: 0.1, type: 'square', peak: 0.08, overtone: false },
        { freq: 587.33, startOffset: 0.11, duration: 0.1, type: 'square', peak: 0.08, overtone: false },
        { freq: 880.0, startOffset: 0.22, duration: 0.3, type: 'triangle', peak: 0.2, overtone: false }
      ]
    },
    retro_soft: {
      label: 'Retro Blip',
      tones: [
        { freq: 660.0, startOffset: 0.0, duration: 0.08, type: 'triangle', peak: 0.14, overtone: false }
      ]
    },
    retro_radar: {
      label: 'Retro Ping',
      tones: [
        { freq: 783.99, startOffset: 0.0, duration: 0.1, type: 'square', peak: 0.08, overtone: false },
        { freq: 1174.66, startOffset: 0.12, duration: 0.18, type: 'triangle', peak: 0.16, overtone: false }
      ]
    },

    // Executive Bell (warm refined acoustic chords)
    exec_chime: {
      label: 'Exec Chime',
      tones: [
        { freq: 440.0, startOffset: 0.0, duration: 0.55, type: 'triangle', peak: 0.22, overtone: true },
        { freq: 554.37, startOffset: 0.06, duration: 0.6, type: 'sine', peak: 0.18, overtone: true },
        { freq: 659.25, startOffset: 0.12, duration: 0.72, type: 'sine', peak: 0.2, overtone: true }
      ]
    },
    exec_urgent: {
      label: 'Exec Priority',
      tones: [
        { freq: 659.25, startOffset: 0.0, duration: 0.18, type: 'triangle', peak: 0.22, overtone: true },
        { freq: 880.0, startOffset: 0.15, duration: 0.28, type: 'triangle', peak: 0.24, overtone: true }
      ]
    },
    exec_meeting: {
      label: 'Exec Boardroom',
      tones: [
        { freq: 392.0, startOffset: 0.0, duration: 0.45, type: 'triangle', peak: 0.22, overtone: true },
        { freq: 493.88, startOffset: 0.15, duration: 0.48, type: 'triangle', peak: 0.22, overtone: true },
        { freq: 587.33, startOffset: 0.3, duration: 0.52, type: 'triangle', peak: 0.2, overtone: true },
        { freq: 783.99, startOffset: 0.45, duration: 0.8, type: 'sine', peak: 0.24, overtone: true }
      ]
    },
    exec_soft: {
      label: 'Exec Tick',
      tones: [
        { freq: 587.33, startOffset: 0.0, duration: 0.12, type: 'sine', peak: 0.14, overtone: false }
      ]
    },
    exec_radar: {
      label: 'Exec Remind',
      tones: [
        { freq: 493.88, startOffset: 0.0, duration: 0.32, type: 'triangle', peak: 0.2, overtone: true },
        { freq: 659.25, startOffset: 0.22, duration: 0.48, type: 'sine', peak: 0.2, overtone: false }
      ]
    }
  };

  const SOUND_PACKS = {
    studio: {
      id: 'studio',
      label: 'Studio Default',
      description: 'Balanced modern chimes',
      mapping: {
        vipSound: 'chime',
        urgentSound: 'urgent',
        meetingSound: 'meeting',
        snoozeSound: 'radar',
        defaultSound: 'soft'
      }
    },
    zen: {
      id: 'zen',
      label: 'Zen Minimal',
      description: 'Calm pentatonic bells',
      mapping: {
        vipSound: 'zen_chime',
        urgentSound: 'zen_urgent',
        meetingSound: 'zen_meeting',
        snoozeSound: 'zen_radar',
        defaultSound: 'zen_soft'
      }
    },
    retro: {
      id: 'retro',
      label: 'Retro Synth',
      description: 'Crisp arcade arpeggios',
      mapping: {
        vipSound: 'retro_chime',
        urgentSound: 'retro_urgent',
        meetingSound: 'retro_meeting',
        snoozeSound: 'retro_radar',
        defaultSound: 'retro_soft'
      }
    },
    executive: {
      id: 'executive',
      label: 'Executive Bell',
      description: 'Warm acoustic chords',
      mapping: {
        vipSound: 'exec_chime',
        urgentSound: 'exec_urgent',
        meetingSound: 'exec_meeting',
        snoozeSound: 'exec_radar',
        defaultSound: 'exec_soft'
      }
    }
  };

  const SOUND_PACK_LIST = Object.values(SOUND_PACKS);
  const VALID_WAVEFORMS = new Set(['sine', 'triangle', 'square', 'sawtooth']);
  const MAPPING_KEYS = ['vipSound', 'urgentSound', 'meetingSound', 'snoozeSound', 'defaultSound'];
  const BUILTIN_TONES = new Set(['chime', 'urgent', 'meeting', 'soft', 'radar', 'silent']);

  function getTheme(themeId) {
    return THEMES[themeId] || THEMES.emerald;
  }

  function getSoundPack(packId) {
    return SOUND_PACKS[packId] || SOUND_PACKS.studio;
  }

  function getSoundLabel(soundId, customRecipes) {
    if (SYNTH_RECIPES[soundId]) return SYNTH_RECIPES[soundId].label;
    if (customRecipes && customRecipes[soundId] && customRecipes[soundId].label) {
      return customRecipes[soundId].label;
    }
    return null;
  }

  function buildShareableSoundPack({ name, author = 'Community', settings = {}, customRecipes = {} }) {
    const packName = String(name || 'My Refined WhatsApp Pack').trim().slice(0, 60);
    const mapping = {};
    const recipes = {};

    for (const key of MAPPING_KEYS) {
      const val = String(settings[key] || '');
      // Avoid exporting machine-local IndexedDB custom:<id> refs
      if (!val || val.startsWith('custom:')) {
        mapping[key] = SOUND_PACKS.studio.mapping[key];
      } else {
        mapping[key] = val;
        if (customRecipes && customRecipes[val]) {
          recipes[val] = customRecipes[val];
        } else if (SYNTH_RECIPES[val]) {
          recipes[val] = SYNTH_RECIPES[val];
        }
      }
    }

    return {
      format: 'refined-whatsapp-sound-pack',
      version: 1,
      name: packName,
      author: String(author || 'Community').trim().slice(0, 40),
      exportedAt: new Date().toISOString(),
      mapping,
      recipes
    };
  }

  function validateSoundPack(raw) {
    let data = raw;
    if (typeof raw === 'string') {
      try {
        data = JSON.parse(raw);
      } catch (_) {
        return { ok: false, error: 'Sound pack file is not valid JSON.' };
      }
    }
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return { ok: false, error: 'Invalid sound pack format.' };
    }
    if (data.format !== 'refined-whatsapp-sound-pack') {
      return { ok: false, error: 'Unrecognized format (expected refined-whatsapp-sound-pack).' };
    }
    if (!data.name || typeof data.name !== 'string') {
      return { ok: false, error: 'Sound pack is missing a valid name.' };
    }
    if (!data.mapping || typeof data.mapping !== 'object') {
      return { ok: false, error: 'Sound pack is missing mapping object.' };
    }

    const cleanRecipes = {};
    if (data.recipes && typeof data.recipes === 'object') {
      const entries = Object.entries(data.recipes);
      if (entries.length > 12) {
        return { ok: false, error: 'Sound pack has too many custom recipes (max 12).' };
      }
      for (const [id, rec] of entries) {
        if (!/^[a-zA-Z0-9_-]{2,40}$/.test(id)) {
          return { ok: false, error: `Invalid recipe ID: "${id}".` };
        }
        if (!rec || typeof rec !== 'object' || !Array.isArray(rec.tones) || rec.tones.length === 0 || rec.tones.length > 10) {
          return { ok: false, error: `Recipe "${id}" must have 1-10 tones.` };
        }
        const cleanTones = [];
        for (const t of rec.tones) {
          if (!t || typeof t !== 'object') return { ok: false, error: `Invalid tone in "${id}".` };
          const freq = Number(t.freq);
          const startOffset = Number(t.startOffset || 0);
          const duration = Number(t.duration);
          const peak = Number(t.peak);
          const type = VALID_WAVEFORMS.has(t.type) ? t.type : 'sine';

          if (!Number.isFinite(freq) || freq < 100 || freq > 4000) {
            return { ok: false, error: `Tone frequency out of range (100-4000 Hz) in "${id}".` };
          }
          if (!Number.isFinite(startOffset) || startOffset < 0 || startOffset > 5) {
            return { ok: false, error: `Tone startOffset out of range (0-5s) in "${id}".` };
          }
          if (!Number.isFinite(duration) || duration < 0.03 || duration > 2.5) {
            return { ok: false, error: `Tone duration out of range (0.03-2.5s) in "${id}".` };
          }
          if (!Number.isFinite(peak) || peak < 0.01 || peak > 0.5) {
            return { ok: false, error: `Tone peak out of range (0.01-0.5) in "${id}".` };
          }
          cleanTones.push({
            freq,
            startOffset,
            duration,
            type,
            peak,
            overtone: Boolean(t.overtone)
          });
        }
        cleanRecipes[id] = {
          label: String(rec.label || id).trim().slice(0, 32),
          tones: cleanTones
        };
      }
    }

    const cleanMapping = {};
    for (const key of MAPPING_KEYS) {
      const val = String(data.mapping[key] || '');
      if (BUILTIN_TONES.has(val) || SYNTH_RECIPES[val] || cleanRecipes[val]) {
        cleanMapping[key] = val;
      } else {
        cleanMapping[key] = SOUND_PACKS.studio.mapping[key];
      }
    }

    return {
      ok: true,
      pack: {
        format: 'refined-whatsapp-sound-pack',
        version: 1,
        name: data.name.trim().slice(0, 60),
        author: String(data.author || 'Community').trim().slice(0, 40),
        mapping: cleanMapping,
        recipes: cleanRecipes
      }
    };
  }

  const Packs = {
    THEMES,
    THEME_LIST,
    SYNTH_RECIPES,
    SOUND_PACKS,
    SOUND_PACK_LIST,
    getTheme,
    getSoundPack,
    getSoundLabel,
    buildShareableSoundPack,
    validateSoundPack
  };

  root.SmartWA = root.SmartWA || {};
  root.SmartWA.Packs = Packs;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Packs;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
