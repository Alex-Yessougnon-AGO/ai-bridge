import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { cooldownMs, DEFAULT_CONFIG, loadConfig, mergeConfig } from '../src/config.mjs';
import { priorityList, normalizeProvider } from '../src/providers.mjs';

test('mergeConfig fusionne en profondeur', () => {
  const merged = mergeConfig(DEFAULT_CONFIG, { cooldownMinutes: { limit: 15 } });
  assert.equal(merged.cooldownMinutes.limit, 15);
  assert.equal(merged.cooldownMinutes.transient, 5);
  assert.equal(merged.timeoutSec, 180);
});

test('priorityList retire les désactivés et garde l ordre', () => {
  const cfg = mergeConfig(DEFAULT_CONFIG, { priority: ['claude', 'chatgpt'], disabled: ['claude'] });
  assert.deepEqual(priorityList(cfg), ['chatgpt']);
});

test('normalizeProvider accepte les alias', () => {
  assert.equal(normalizeProvider('gpt'), 'chatgpt');
  assert.equal(normalizeProvider('Anthropic'), 'claude');
  assert.throws(() => normalizeProvider('inconnu'));
});

test('loadConfig lit AI_BRIDGE_HOME et env', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'ab-cfg-'));
  fs.writeFileSync(path.join(home, 'config.json'), JSON.stringify({ timeoutSec: 42 }));
  const cfg = loadConfig({ env: { AI_BRIDGE_HOME: home, AI_BRIDGE_PRIORITY: 'claude,chatgpt' }, cwd: home });
  assert.equal(cfg.timeoutSec, 42);
  assert.deepEqual(cfg.priority, ['claude', 'chatgpt']);
});

test('cooldownMs suit le type', () => {
  assert.equal(cooldownMs({ cooldownMinutes: { limit: 60, transient: 5 } }, 'limit'), 3600000);
  assert.equal(cooldownMs({ cooldownMinutes: { limit: 60, transient: 5 } }, 'transient'), 300000);
});
