(function () {
  'use strict';

  // Runs in MAIN world at document_start to suppress WhatsApp Web's built-in
  // notification pop sound while keeping voice notes and videos playable,
  // and applies user-selected playback speed boost to voice notes.
  let muteDefault = true;
  let voiceSpeed = 1;
  const activeVoiceAudios = new Set();

  function clampSpeed(val) {
    const n = parseFloat(val);
    if (!Number.isFinite(n)) return 1;
    return Math.min(3, Math.max(0.5, n));
  }

  function readFlag() {
    const val = document.documentElement && document.documentElement.dataset.smartwaMuteDefault;
    if (val === 'false') return false;
    if (val === 'true') return true;
    return muteDefault;
  }

  function readVoiceSpeed() {
    const raw = document.documentElement && document.documentElement.dataset.smartwaVoiceSpeed;
    if (raw) {
      const parsed = parseFloat(raw);
      if (Number.isFinite(parsed) && parsed >= 0.5 && parsed <= 3) return parsed;
    }
    return voiceSpeed;
  }

  function applySpeedToAudios(speed) {
    const safe = clampSpeed(speed);
    for (const audio of Array.from(activeVoiceAudios)) {
      try {
        audio.playbackRate = safe;
      } catch (_) {}
    }
    try {
      document.querySelectorAll('audio').forEach((audio) => {
        try { audio.playbackRate = safe; } catch (_) {}
      });
    } catch (_) {}
  }

  window.addEventListener('smartwa-config', (event) => {
    if (event && event.detail) {
      if (typeof event.detail.muteDefaultSound === 'boolean') {
        muteDefault = event.detail.muteDefaultSound;
        if (document.documentElement) {
          document.documentElement.dataset.smartwaMuteDefault = muteDefault ? 'true' : 'false';
        }
      }
      if (typeof event.detail.voiceNoteSpeed === 'number') {
        voiceSpeed = clampSpeed(event.detail.voiceNoteSpeed);
        if (document.documentElement) {
          document.documentElement.dataset.smartwaVoiceSpeed = String(voiceSpeed);
        }
        applySpeedToAudios(voiceSpeed);
      }
    }
  });

  window.addEventListener('smartwa-voice-speed', (event) => {
    if (event && event.detail && typeof event.detail.speed === 'number') {
      voiceSpeed = clampSpeed(event.detail.speed);
      if (document.documentElement) {
        document.documentElement.dataset.smartwaVoiceSpeed = String(voiceSpeed);
      }
      applySpeedToAudios(voiceSpeed);
    }
  });

  const NOTIFICATION_SRC_RE = /notification|pop|ding|alert|message[_-]?sound|ringtone|whatsapp.*\.mp3|audio.*\.ogg/i;
  const origPlay = HTMLMediaElement.prototype.play;

  if (typeof origPlay === 'function') {
    HTMLMediaElement.prototype.play = function smartwaPatchedPlay() {
      try {
        if (this instanceof HTMLAudioElement) {
          const src = String(this.currentSrc || this.src || '');
          const isDetached = !this.isConnected;
          const looksLikeNotification = NOTIFICATION_SRC_RE.test(src);
          const isShortClip = Number.isFinite(this.duration) && this.duration > 0 && this.duration <= 2.2;
          const insideMessage = Boolean(this.closest && this.closest('#main .message-in, #main .message-out, [data-testid="audio-player"]'));

          if (readFlag() && !insideMessage && (isDetached || looksLikeNotification || isShortClip)) {
            return Promise.resolve();
          }

          // Apply voice-note playback speed boost (handles detached Audio objects too)
          const spd = readVoiceSpeed();
          if (spd && spd !== 1) {
            this.playbackRate = spd;
          }
          activeVoiceAudios.add(this);
          const cleanup = () => activeVoiceAudios.delete(this);
          this.addEventListener('ended', cleanup, { once: true });
          this.addEventListener('error', cleanup, { once: true });
        }
      } catch (_) {
        // Fall through to original play on any unexpected error
      }
      return origPlay.apply(this, arguments);
    };
  }
})();
