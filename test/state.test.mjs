import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { clearLimit, isCoolingDown, limitsSummary, markLimited, readLimits } from '../src/state.mjs';

const env = () => ({ AI_BRIDGE_HOME: fs.mkdtempSync(path.join(os.tmpdir(), 'ab-state-')) });

test('markLimited + isCoolingDown', () => {
  const e = env();
  const now = new Date('2026-12-16T10:00:00Z');
  markLimited('chatgpt', { cooldownMs: 60 * 60000, reason: 'limit', kind: 'limit' }, { env: e, now });
  const cd = isCoolingDown('chatgpt', { env: e, now });
  assert.equal(cd.limited, true);
  assert.equal(cd.minutesLeft, 60);
  assert.equal(readLimits(e).chatgpt.hits, 1);
});

test('cooldown expiré → plus limité', () => {
  const e = env();
  const now = new Date('2026-12-16T10:00:00Z');
  markLimited('claude', { cooldownMs: 5 * 60000 }, { env: e, now });
  assert.equal(isCoolingDown('claude', { env: e, now: new Date(now.getTime() + 6 * 60000) }).limited, false);
});

test('clearLimit(all) vide tout', () => {
  const e = env();
  markLimited('chatgpt', { cooldownMs: 60000 }, { env: e });
  markLimited('grok', { cooldownMs: 60000 }, { env: e });
  clearLimit('all', e);
  assert.deepEqual(readLimits(e), {});
});

test('limitsSummary purgue les entrées expirées', () => {
  const e = env();
  const now = new Date('2026-12-16T10:00:00Z');
  markLimited('gemini', { cooldownMs: 1000 }, { env: e, now });
  assert.deepEqual(limitsSummary({ env: e, now: new Date(now.getTime() + 2000) }), {});
});
