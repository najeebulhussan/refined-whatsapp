'use strict';

let audioCtx = null;
let activeAudio = null; // { audio, url, stopTimer, fadeTimer }

function stopCustomAudio() {
  if (!activeAudio) return;
  const { audio, url, stopTimer, fadeTimer } = activeAudio;
  activeAudio = null;
  if (stopTimer) clearTimeout(stopTimer);
  if (fadeTimer) clearInterval(fadeTimer);
  try {
    audio.onended = null;
    audio.onerror = null;
    audio.pause();
    audio.src = '';
  } catch (_) {}
  if (url) {
    try {
      URL.revokeObjectURL(url);
    } catch (_) {}
  }
}

async function playCustomTrack(trackId, rawVolume, maxDurationSec) {
  stopCustomAudio();
  const AudioDB = globalThis.SmartWA && globalThis.SmartWA.AudioDB;
  if (!AudioDB) {
    return synthesize('chime', rawVolume);
  }
  let rec = null;
  try {
    rec = await AudioDB.getTrack(trackId);
  } catch (_) {
    rec = null;
  }
  if (!rec || !rec.buffer) {
    return synthesize('chime', rawVolume);
  }

  const vol = Math.max(0.05, Math.min(1, Number.isFinite(rawVolume) ? rawVolume : 0.75));
  const blob = new Blob([rec.buffer], { type: rec.mimeType || 'audio/mpeg' });
  const url = URL.createObjectURL(blob);
  const audio = new Audio(url);
  audio.volume = vol;

  const entry = { audio, url, stopTimer: null, fadeTimer: null };
  activeAudio = entry;

  audio.onended = () => {
    if (activeAudio === entry) stopCustomAudio();
  };
  audio.onerror = () => {
    if (activeAudio === entry) {
      stopCustomAudio();
      synthesize('chime', rawVolume);
    }
  };

  try {
    await audio.play();
  } catch (_) {
    if (activeAudio === entry) stopCustomAudio();
    return synthesize('chime', rawVolume);
  }

  const maxSec = Number(maxDurationSec);
  if (Number.isFinite(maxSec) && maxSec > 0) {
    const totalMs = maxSec * 1000;
    const fadeMs = Math.min(350, Math.floor(totalMs * 0.25));
    const fadeStart = Math.max(0, totalMs - fadeMs);

    entry.stopTimer = setTimeout(() => {
      if (activeAudio !== entry) return;
      const startVol = audio.volume;
      const steps = 7;
      const stepMs = Math.max(20, Math.floor(fadeMs / steps));
      let tick = 0;
      entry.fadeTimer = setInterval(() => {
        if (activeAudio !== entry) return;
        tick += 1;
        const ratio = Math.max(0, 1 - tick / steps);
        try {
          audio.volume = startVol * ratio;
        } catch (_) {}
        if (tick >= steps) {
          stopCustomAudio();
        }
      }, stepMs);
    }, fadeStart);
  }
}

function getAudioContext() {
  const Ctx = self.AudioContext || self.webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx || audioCtx.state === 'closed') {
    audioCtx = new Ctx();
  }
  return audioCtx;
}

function playTone(ctx, { freq, startOffset, duration, type = 'sine', peak = 0.2, overtone = false }) {
  const t0 = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);

  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.linearRampToValueAtTime(peak, t0 + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(t0);
  osc.stop(t0 + duration + 0.03);

  if (overtone) {
    const ov = ctx.createOscillator();
    const ovGain = ctx.createGain();
    ov.type = 'sine';
    ov.frequency.setValueAtTime(freq * 2, t0);
    ovGain.gain.setValueAtTime(0.0001, t0);
    ovGain.gain.linearRampToValueAtTime(peak * 0.22, t0 + 0.01);
    ovGain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration * 0.65);
    ov.connect(ovGain);
    ovGain.connect(ctx.destination);
    ov.start(t0);
    ov.stop(t0 + duration * 0.7);
  }
}

async function synthesize(sound, rawVolume, customRecipe) {
  if (!sound || sound === 'silent') return;
  const ctx = getAudioContext();
  if (!ctx) return;

  if (ctx.state === 'suspended') {
    try {
      await ctx.resume();
    } catch (_) {
      return;
    }
  }

  const vol = Math.max(0.05, Math.min(1, Number.isFinite(rawVolume) ? rawVolume : 0.75));
  const Packs = globalThis.SmartWA && globalThis.SmartWA.Packs;
  const recipe =
    (customRecipe && Array.isArray(customRecipe.tones) && customRecipe) ||
    (Packs && Packs.SYNTH_RECIPES && Packs.SYNTH_RECIPES[sound]) ||
    null;

  if (recipe && Array.isArray(recipe.tones)) {
    for (const tone of recipe.tones) {
      playTone(ctx, {
        freq: Number(tone.freq) || 523.25,
        startOffset: Number(tone.startOffset) || 0,
        duration: Number(tone.duration) || 0.25,
        type: tone.type || 'sine',
        peak: (Number(tone.peak) || 0.2) * vol,
        overtone: Boolean(tone.overtone)
      });
    }
    return;
  }

  switch (sound) {
    case 'chime':
      // VIP: warm ascending major triad bell (C5 -> E5 -> G5)
      playTone(ctx, { freq: 523.25, startOffset: 0.0, duration: 0.38, type: 'triangle', peak: 0.26 * vol, overtone: true });
      playTone(ctx, { freq: 659.25, startOffset: 0.11, duration: 0.42, type: 'triangle', peak: 0.24 * vol, overtone: true });
      playTone(ctx, { freq: 783.99, startOffset: 0.22, duration: 0.62, type: 'sine', peak: 0.26 * vol, overtone: true });
      break;

    case 'urgent':
      // Urgent: crisp attention triple-pulse (A5 -> C#6 -> A5)
      playTone(ctx, { freq: 880.0, startOffset: 0.0, duration: 0.12, type: 'square', peak: 0.11 * vol });
      playTone(ctx, { freq: 1108.73, startOffset: 0.13, duration: 0.12, type: 'square', peak: 0.11 * vol });
      playTone(ctx, { freq: 880.0, startOffset: 0.26, duration: 0.22, type: 'triangle', peak: 0.22 * vol });
      break;

    case 'meeting':
      // Meeting: unmistakable 4-note calendar arpeggio (D5 -> F#5 -> A5 -> D6)
      playTone(ctx, { freq: 587.33, startOffset: 0.0, duration: 0.32, type: 'triangle', peak: 0.24 * vol, overtone: true });
      playTone(ctx, { freq: 739.99, startOffset: 0.12, duration: 0.32, type: 'triangle', peak: 0.24 * vol, overtone: true });
      playTone(ctx, { freq: 880.0, startOffset: 0.24, duration: 0.36, type: 'triangle', peak: 0.24 * vol, overtone: true });
      playTone(ctx, { freq: 1174.66, startOffset: 0.36, duration: 0.72, type: 'sine', peak: 0.26 * vol, overtone: true });
      break;

    case 'radar':
      // Snooze/Reminder: double sonar ping (G5 -> B5)
      playTone(ctx, { freq: 783.99, startOffset: 0.0, duration: 0.28, type: 'sine', peak: 0.25 * vol, overtone: true });
      playTone(ctx, { freq: 987.77, startOffset: 0.2, duration: 0.42, type: 'sine', peak: 0.24 * vol, overtone: true });
      break;

    case 'soft':
    default:
      // Default/Work: subtle low-key marimba tap (E5)
      playTone(ctx, { freq: 659.25, startOffset: 0.0, duration: 0.16, type: 'sine', peak: 0.16 * vol });
      break;
  }
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || !msg.type) return false;
  if (msg.type === 'OFFSCREEN_STOP_SOUND') {
    stopCustomAudio();
    sendResponse({ ok: true });
    return false;
  }
  if (msg.type === 'OFFSCREEN_PLAY_SOUND') {
    stopCustomAudio();
    const sound = String(msg.sound || '');
    const run = sound.startsWith('custom:')
      ? playCustomTrack(sound.slice('custom:'.length), msg.volume, msg.maxDurationSec)
      : synthesize(sound, msg.volume, msg.recipe);
    run
      .then(() => sendResponse({ ok: true }))
      .catch((err) => sendResponse({ ok: false, error: String(err && err.message) }));
    return true;
  }
  return false;
});
