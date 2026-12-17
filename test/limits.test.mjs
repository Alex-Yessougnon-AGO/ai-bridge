import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectLimit, parseReset } from '../src/limits.mjs';

test('détecte une limite ChatGPT', () => {
  const r = detectLimit("You've reached your limit for GPT-5. Your limit resets at 3:15 PM.");
  assert.equal(r.limited, true);
  assert.equal(r.kind, 'limit');
  assert.ok(r.resetAt);
});

test('détecte une limite Claude', () => {
  const r = detectLimit('You have reached your limit for Claude. Your limit will reset at 5 PM.');
  assert.equal(r.limited, true);
});

test('détecte une limite Grok (transient)', () => {
  const r = detectLimit('You have reached your limit. Try again in 2 hours or upgrade.');
  assert.equal(r.limited, true);
});

test('ne prend pas une réponse normale pour une limite', () => {
  const r = detectLimit('Voici une explication des rate limits dans les API REST : ...');
  assert.equal(r.limited, false);
});

test('parse "in 2 hours"', () => {
  const now = new Date('2026-12-16T10:00:00Z');
  const iso = parseReset('Your limit will reset in 2 hours.', now);
  assert.equal(new Date(iso).toISOString(), '2026-12-16T12:00:00.000Z');
});

test('parse "in 45 minutes"', () => {
  const now = new Date('2026-12-16T10:00:00Z');
  const iso = parseReset('try again in 45 minutes', now);
  assert.equal(new Date(iso).toISOString(), '2026-12-16T10:45:00.000Z');
});

test('parse "resets at 3:15 PM" → prochaine occurrence', () => {
  const now = new Date('2026-12-16T10:00:00');
  const iso = parseReset('Your limit resets at 3:15 PM.', now);
  const d = new Date(iso);
  assert.equal(d.getHours(), 15);
  assert.equal(d.getMinutes(), 15);
  assert.ok(d.getTime() > now.getTime());
});

test('parse "tomorrow"', () => {
  const now = new Date('2026-12-16T10:00:00Z');
  const iso = parseReset('Resets tomorrow', now);
  assert.equal(new Date(iso).getTime() - now.getTime(), 24 * 3600000);
});

test('aucun reset détecté → null', () => {
  assert.equal(parseReset("You've reached your limit.", new Date()), null);
});
