(function () {
  'use strict';

  // Runs in MAIN world at document_start to suppress WhatsApp Web's built-in
  // notification pop sound while keeping voice notes and videos playable.
  let muteDefault = true;

  function readFlag() {
    const val = document.documentElement && document.documentElement.dataset.smartwaMuteDefault;
    if (val === 'false') return false;
    if (val === 'true') return true;
    return muteDefault;
  }

  window.addEventListener('smartwa-config', (event) => {
    if (event && event.detail && typeof event.detail.muteDefaultSound === 'boolean') {
      muteDefault = event.detail.muteDefaultSound;
      if (document.documentElement) {
        document.documentElement.dataset.smartwaMuteDefault = muteDefault ? 'true' : 'false';
      }
    }
  });

  const NOTIFICATION_SRC_RE = /notification|pop|ding|alert|message[_-]?sound|ringtone|whatsapp.*\.mp3|audio.*\.ogg/i;
  const origPlay = HTMLMediaElement.prototype.play;

  if (typeof origPlay === 'function') {
    HTMLMediaElement.prototype.play = function smartwaPatchedPlay() {
      try {
        if (readFlag() && this instanceof HTMLAudioElement) {
          const src = String(this.currentSrc || this.src || '');
          const isDetached = !this.isConnected;
          const looksLikeNotification = NOTIFICATION_SRC_RE.test(src);
          const isShortClip = Number.isFinite(this.duration) && this.duration > 0 && this.duration <= 2.2;
          const insideMessage = Boolean(this.closest && this.closest('#main .message-in, #main .message-out, [data-testid="audio-player"]'));

          if (!insideMessage && (isDetached || looksLikeNotification || isShortClip)) {
            return Promise.resolve();
          }
        }
      } catch (_) {
        // Fall through to original play on any unexpected error
      }
      return origPlay.apply(this, arguments);
    };
  }
})();
