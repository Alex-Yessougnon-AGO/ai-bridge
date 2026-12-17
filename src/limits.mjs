// limits.mjs — détection des messages de limite d'utilisation (quota/rate-limit) dans une réponse IA web
// et extraction de l'heure de réinitialisation annoncée par l'interface.

const STRONG_PATTERNS = [
  { re: /you(?:'|’)?ve\s+(?:reached|hit\s+|used\s+)?(?:the|your)?[^.\n]{0,60}(?:limit|cap|quota)/i, kind: 'limit' },
  { re: /you\s+have\s+(?:reached|hit)[^.\n]{0,60}(?:limit|cap|quota)/i, kind: 'limit' },
  { re: /(?:limit|quota)\s+(?:will\s+)?(?:reset|resets|renew|renews)\s+(?:at|in|on|after)/i, kind: 'limit' },
  { re: /reached\s+the\s+[^.\n]{0,40}limit/i, kind: 'limit' },
  { re: /limit\s+reached/i, kind: 'limit' },
  { re: /you(?:'|’)?ve\s+used\s+(?:all|your|up)\b/i, kind: 'limit' },
  { re: /(?:upgrade|pass)\s+to\s+(?:plus|pro|continue|keep\s+chatting)/i, kind: 'limit' },
];

const WEAK_PATTERNS = [
  { re: /(?:usage|message|daily|weekly|monthly)[^.\n]{0,12}(?:limit|cap)/i, kind: 'limit' },
  { re: /(?:out of|no)\s+(?:messages|credits|usage)\b/i, kind: 'limit' },
  { re: /too\s+many\s+(?:messages|requests)/i, kind: 'limit' },
  { re: /try\s+again\s+(?:in|after|later|tomorrow)/i, kind: 'limit' },
  { re: /pause\s+until/i, kind: 'limit' },
  { re: /at\s+capacity|high\s+demand|servers?\s+(?:are\s+)?(?:busy|overloaded)|overloaded/i, kind: 'transient' },
  { re: /something\s+went\s+wrong|network\s+error/i, kind: 'transient' },
];

/** Longueur max d'une réponse pour qu'un motif "faible" soit considéré comme un avis de limite. */
export const WEAK_MAX_LENGTH = 200;

/**
 * Détecte si un texte de réponse est en réalité un avis de limite d'utilisation.
 * @returns {{limited: boolean, kind?: 'limit'|'transient', matched?: string, resetAt?: string|null}}
 */
const WEAK_HINT = /\b(you|your|you(?:'|’)?ve|reached|reset|resets|try\s+again|upgrade|until|tomorrow)\b/i;

export function detectLimit(reply, { now = new Date(), weakMaxLength = WEAK_MAX_LENGTH } = {}) {
  const text = normalizeText(reply);
  if (!text) return { limited: false };

  for (const p of STRONG_PATTERNS) {
    const m = text.match(p.re);
    if (m) {
      return {
        limited: true,
        kind: p.kind,
        matched: m[0].slice(0, 120),
        resetAt: parseReset(text, now),
      };
    }
  }

  // Un motif "faible" doit être court ET ressembler à un avis adressé à l'utilisateur,
  // sinon une réponse normale qui parle de "rate limit" serait prise pour une limite.
  if (text.length <= weakMaxLength && WEAK_HINT.test(text)) {
    for (const p of WEAK_PATTERNS) {
      const m = text.match(p.re);
      if (m) {
        return {
          limited: true,
          kind: p.kind,
          matched: m[0].slice(0, 120),
          resetAt: parseReset(text, now),
        };
      }
    }
  }

  return { limited: false };
}

/** Normalise le texte (espaces, retours ligne) pour les regex. */
export function normalizeText(reply) {
  return String(reply ?? '')
    .replace(/\r/g, '')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

/**
 * Extrait un instant de réinitialisation depuis un avis de limite
 * ("resets in 2 hours", "resets at 3:15 PM", "try again in 45 minutes", "tomorrow").
 * @returns {string|null} ISO string, ou null si non détecté.
 */
export function parseReset(text, now = new Date()) {
  const t = normalizeText(text);
  const base = new Date(now.getTime());

  // "in 2 hours" / "in 45 minutes" / "after 3h"
  let m = t.match(/(?:in|after)\s+(?:about\s+)?(\d+)\s*(hours?|hrs?|h|minutes?|mins?|m)\b/i);
  if (m) {
    const n = Number(m[1]);
    const isHour = m[2].toLowerCase().startsWith('h');
    return new Date(base.getTime() + n * (isHour ? 3600000 : 60000)).toISOString();
  }

  // "in an hour" / "in a minute"
  m = t.match(/(?:in|after)\s+(?:an?|1)\s*(hour|minute)\b/i);
  if (m) {
    return new Date(base.getTime() + (m[1].toLowerCase().startsWith('h') ? 3600000 : 60000)).toISOString();
  }

  // "tomorrow"
  if (/\btomorrow\b/i.test(t)) {
    return new Date(base.getTime() + 24 * 3600000).toISOString();
  }

  // "resets at 3:15 PM" / "reset at 15:30" / "at 5 PM"
  m = t.match(/(?:resets?|renews?)\s*(?:at|on)?\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i);
  if (!m) m = t.match(/\bat\s+(\d{1,2}):(\d{2})\s*(am|pm)?/i);
  if (m) {
    let hour = Number(m[1]);
    const minute = Number(m[2] || 0);
    const meridiem = (m[3] || '').toLowerCase();
    if (meridiem === 'pm' && hour < 12) hour += 12;
    if (meridiem === 'am' && hour === 12) hour = 0;
    if (hour > 23 || minute > 59) return null;

    const d = new Date(base.getTime());
    d.setHours(hour, minute, 0, 0);
    if (d.getTime() <= base.getTime()) d.setDate(d.getDate() + 1);
    return d.toISOString();
  }

  return null;
}
