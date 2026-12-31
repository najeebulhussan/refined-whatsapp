(function (root) {
  'use strict';

  const Constants =
    (root.SmartWA && root.SmartWA.Constants) ||
    (typeof require !== 'undefined' ? require('./constants.js') : null);
  const Parser =
    (root.SmartWA && root.SmartWA.Parser) ||
    (typeof require !== 'undefined' ? require('./parser.js') : null);
  const Timezone =
    (root.SmartWA && root.SmartWA.Timezone) ||
    (typeof require !== 'undefined' ? require('./timezone.js') : null);

  function evaluateIncomingMessage({ sender, text, nowMs = Date.now(), settings, contacts, folders = [] }) {
    const mergedSettings = {
      ...Constants.DEFAULT_SETTINGS,
      ...(settings || {})
    };
    const key = Constants.normalizeKey(sender);
    const contact = (contacts && contacts[key]) || null;
    const contactTier = (contact && contact.tier) || 'normal';
    const hasCustomSound = Boolean(contact && contact.sound && contact.sound !== 'default');
    const contactFolderIds = contact && Array.isArray(contact.folders) ? contact.folders : [];
    const folderBreakthrough = Boolean(
      contactFolderIds.length > 0 &&
      Array.isArray(folders) &&
      folders.some((f) => f && f.allowInFocus && contactFolderIds.includes(f.id))
    );

    const tzRes = Timezone
      ? Timezone.resolveChatTimeZone({ text, contact, folders, settings: mergedSettings })
      : { timeZone: null, source: 'local', localTimeZone: null };

    const parsed = Parser.parseMessage(text, {
      nowMs,
      keywords: mergedSettings.keywords,
      defaultTimeZone: tzRes.timeZone,
      localTimeZone: tzRes.localTimeZone
    });

    // Category precedence: meeting > urgent > vip > work > normal > muted
    let category = 'normal';
    if (parsed.isMeeting) {
      category = 'meeting';
    } else if (parsed.isUrgent) {
      category = 'urgent';
    } else if (contactTier === 'vip') {
      category = 'vip';
    } else if (contactTier === 'work') {
      category = 'work';
    } else if (contactTier === 'muted') {
      category = 'muted';
    }

    // Sound resolution
    let sound = mergedSettings.defaultSound || 'soft';
    if (contactTier === 'muted' && !parsed.isMeeting && !parsed.isUrgent) {
      sound = 'silent';
    } else if (parsed.isMeeting) {
      sound = mergedSettings.meetingSound || 'meeting';
    } else if (parsed.isUrgent) {
      sound = mergedSettings.urgentSound || 'urgent';
    } else if (hasCustomSound) {
      sound = contact.sound;
    } else if (contactTier === 'vip') {
      sound = mergedSettings.vipSound || 'chime';
    } else {
      sound = mergedSettings.defaultSound || 'soft';
    }

    const isHighPriority =
      category === 'meeting' ||
      category === 'urgent' ||
      category === 'vip' ||
      contactTier === 'vip' ||
      folderBreakthrough;
    let shouldPlaySound = sound !== 'silent';
    let shouldNotify = Boolean(mergedSettings.desktopNotifications) && (isHighPriority || (hasCustomSound && sound !== 'silent'));
    let shouldToast = Boolean(mergedSettings.inPageToasts) && isHighPriority;
    let suppressedByFocus = false;

    if (mergedSettings.focusMode && !isHighPriority) {
      shouldPlaySound = false;
      shouldNotify = false;
      shouldToast = false;
      suppressedByFocus = true;
    }

    return {
      sender: String(sender || 'Unknown'),
      senderKey: key,
      text: String(text || ''),
      category,
      sound,
      shouldPlaySound,
      shouldNotify,
      shouldToast,
      suppressedByFocus,
      parsed,
      contactTier,
      folderBreakthrough,
      resolvedTimezone: tzRes
    };
  }

  const Rules = {
    evaluateIncomingMessage
  };

  root.SmartWA = root.SmartWA || {};
  root.SmartWA.Rules = Rules;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Rules;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
