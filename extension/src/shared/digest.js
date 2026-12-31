(function (root) {
  'use strict';

  const Parser =
    (root.SmartWA && root.SmartWA.Parser) ||
    (typeof require !== 'undefined' ? require('./parser.js') : null);

  function escapeRegex(str) {
    return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function stripTrailingPunctuation(url) {
    return String(url || '').replace(/[.,;:!?)\]}>'"]+$/, '');
  }

  function parseWhatsAppPrePlainText(attr) {
    if (!attr) return { timestamp: null, sender: '' };
    const input = String(attr).trim();
    // Example: "[14:05, 29/12/2026] Alex Boss: " or "[2:05 PM, 12/29/2026] Alex: "
    const match = input.match(/^\[([^\]]+)\]\s*(.*?):\s*$/);
    if (!match) {
      return { timestamp: null, sender: '' };
    }
    const timestamp = match[1].trim();
    const sender = match[2].trim();
    return { timestamp, sender };
  }

  function extractGeneralLinks(text) {
    if (!text) return [];
    const input = String(text);
    const matches = input.match(/https?:\/\/[^\s"'<>]+/gi) || [];
    const links = [];
    const seen = new Set();
    for (const raw of matches) {
      const cleaned = stripTrailingPunctuation(raw);
      if (!cleaned) continue;
      if (Parser && Parser.extractMeetingUrl && Parser.extractMeetingUrl(cleaned)) {
        continue;
      }
      const key = cleaned.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      links.push(cleaned);
    }
    return links;
  }

  function isMentionMatch(text, myName) {
    if (!text) return false;
    const input = String(text);
    const trimmedName = String(myName || '').trim();
    if (trimmedName) {
      const pattern = new RegExp(`(^|[^a-z0-9])${escapeRegex(trimmedName)}($|[^a-z0-9])`, 'i');
      if (pattern.test(input)) return true;
    }
    // Highlight explicit @mentions (avoid plain email addresses)
    if (/(?:^|\s)@[a-zA-Z0-9._-]{2,}/.test(input)) {
      return true;
    }
    return false;
  }

  function buildLocalDigest(messages, options = {}) {
    const list = Array.isArray(messages) ? messages : [];
    const keywords = Array.isArray(options.keywords) ? options.keywords : [];
    const myName = String(options.myName || '').trim();
    const nowMs = typeof options.nowMs === 'number' ? options.nowMs : Date.now();

    let incoming = 0;
    let outgoing = 0;
    let lastOutgoingIdx = -1;

    const senderCounts = new Map();
    const meetings = [];
    const seenMeetingKeys = new Set();
    const urgent = [];
    const rawQuestions = [];
    const mentions = [];
    const links = [];
    const seenLinks = new Set();

    list.forEach((msg, idx) => {
      if (!msg) return;
      const text = String(msg.text || '').trim();
      if (!text) return;

      if (msg.isOutgoing) {
        outgoing += 1;
        lastOutgoingIdx = idx;
        return;
      }

      incoming += 1;
      const sender = String(msg.sender || 'Unknown').trim() || 'Unknown';
      senderCounts.set(sender, (senderCounts.get(sender) || 0) + 1);

      const parsed = Parser.parseMessage(text, {
        nowMs,
        keywords,
        defaultTimeZone: options.defaultTimeZone || null,
        localTimeZone: options.localTimeZone || null
      });

      if (parsed.isMeeting) {
        const dedupeKey = parsed.meetingUrl
          ? parsed.meetingUrl.toLowerCase()
          : `${sender.toLowerCase()}::${(parsed.timeInfo && parsed.timeInfo.label) || text.slice(0, 40).toLowerCase()}`;
        if (!seenMeetingKeys.has(dedupeKey)) {
          seenMeetingKeys.add(dedupeKey);
          meetings.push({
            sender,
            text: text.slice(0, 180),
            url: parsed.meetingUrl,
            platform: parsed.platform,
            timeLabel: parsed.timeInfo ? (parsed.timeInfo.dualLabel || parsed.timeInfo.label) : null,
            sourceTz: parsed.timeInfo ? (parsed.timeInfo.sourceTz || '') : '',
            dualLabel: parsed.timeInfo ? (parsed.timeInfo.dualLabel || '') : '',
            scheduledAt: parsed.timeInfo ? parsed.timeInfo.scheduledAt : null
          });
        }
      }

      if (parsed.isUrgent) {
        urgent.push({
          sender,
          text: text.slice(0, 180),
          matchedKeywords: parsed.matchedKeywords
        });
      }

      if (parsed.isQuestion) {
        rawQuestions.push({
          idx,
          sender,
          text: text.slice(0, 180)
        });
      }

      if (isMentionMatch(text, myName)) {
        mentions.push({
          sender,
          text: text.slice(0, 180)
        });
      }

      const foundLinks = extractGeneralLinks(text);
      for (const url of foundLinks) {
        const lKey = url.toLowerCase();
        if (seenLinks.has(lKey)) continue;
        seenLinks.add(lKey);
        links.push({ sender, url });
      }
    });

    // Keep unanswered incoming questions (after last outgoing reply), or all recent if no outgoing
    const filteredQuestions = outgoing === 0
      ? rawQuestions
      : rawQuestions.filter((q) => q.idx > lastOutgoingIdx);

    const questions = filteredQuestions
      .slice(-10)
      .map(({ sender, text }) => ({ sender, text }));

    const topSenders = Array.from(senderCounts.entries())
      .map(([sender, count]) => ({ sender, count }))
      .sort((a, b) => b.count - a.count || a.sender.localeCompare(b.sender))
      .slice(0, 5);

    const total = incoming + outgoing;
    let headline = 'No messages to summarize';
    if (total > 0) {
      const parts = [];
      if (meetings.length > 0) parts.push(`${meetings.length} meeting${meetings.length === 1 ? '' : 's'}`);
      if (urgent.length > 0) parts.push(`${urgent.length} urgent`);
      if (questions.length > 0) parts.push(`${questions.length} question${questions.length === 1 ? '' : 's'}`);
      if (mentions.length > 0) parts.push(`${mentions.length} mention${mentions.length === 1 ? '' : 's'}`);
      const base = `${total} message${total === 1 ? '' : 's'}`;
      headline = parts.length > 0 ? `${base} · ${parts.join(', ')}` : `${base} · nothing urgent flagged`;
    }

    return {
      stats: {
        total,
        incoming,
        outgoing,
        uniqueSenders: senderCounts.size
      },
      meetings,
      urgent,
      questions,
      mentions,
      links: links.slice(0, 12),
      topSenders,
      headline
    };
  }

  function formatTranscriptMarkdown(chatName, messages) {
    const name = String(chatName || 'WhatsApp Chat').trim();
    const list = Array.isArray(messages) ? messages : [];
    const lines = [
      `# Chat Transcript: ${name}`,
      '',
      `_Exported via Refined for WhatsApp Web on ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC (${list.length} messages)_`,
      ''
    ];
    for (const m of list) {
      if (!m || !m.text) continue;
      const who = m.isOutgoing ? 'You' : String(m.sender || name);
      const ts = m.timestamp ? ` _(${m.timestamp})_` : '';
      const cleanText = String(m.text).replace(/\r?\n/g, '\n  ');
      lines.push(`- **${who}**${ts}: ${cleanText}`);
    }
    lines.push('');
    return lines.join('\n');
  }

  const Digest = {
    parseWhatsAppPrePlainText,
    extractGeneralLinks,
    isMentionMatch,
    buildLocalDigest,
    formatTranscriptMarkdown
  };

  root.SmartWA = root.SmartWA || {};
  root.SmartWA.Digest = Digest;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Digest;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
