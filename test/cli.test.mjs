import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const bin = path.join(root, 'bin', 'ai-bridge.mjs');
const tmpHome = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ab-cli-'));

const run = (args, env = {}) =>
  execFileSync(process.execPath, [bin, ...args], {
    encoding: 'utf8',
    env: { ...process.env, AI_BRIDGE_HOME: tmpHome(), ...env },
    timeout: 20000,
  });

test('help et version', () => {
  assert.match(run(['help']), /ai-bridge v/);
  assert.equal(run(['version']).trim(), JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version);
});

test('init crée la structure', () => {
  const home = tmpHome();
  const out = JSON.parse(run(['init', '--json'], { AI_BRIDGE_HOME: home }));
  assert.equal(out.ok, true);
  for (const f of ['config.json', 'inbox.md', 'memory/LEARNINGS.md']) {
    assert.ok(fs.existsSync(path.join(home, f)), `${f} manquant`);
  }
});

test('providers --json liste 4 fournisseurs', () => {
  const rows = JSON.parse(run(['providers', '--json']));
  assert.equal(rows.length, 4);
  assert.deepEqual(rows.map((r) => r.key), ['chatgpt', 'claude', 'grok', 'gemini']);
});

test('memory add puis list', () => {
  const home = tmpHome();
  run(['memory', 'add', 'test learning'], { AI_BRIDGE_HOME: home });
  const list = run(['memory', 'list'], { AI_BRIDGE_HOME: home });
  assert.match(list, /test learning/);
});

test('help nav et des commandes', () => {
  assert.match(run(['help', 'nav']), /nav <tabs\|open\|read\|snapshot\|click/);
  assert.match(run(['help']), /nav <sous-commande>/);
});

test('commande inconnue → code 1', () => {
  assert.throws(() => run(['bidule']), (err) => err.status === 1);
});
