import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { askWithFallback } from '../src/ask.mjs';
import { mergeConfig, DEFAULT_CONFIG } from '../src/config.mjs';
import { isCoolingDown, readLimits } from '../src/state.mjs';

const tmpEnv = () => ({ AI_BRIDGE_HOME: fs.mkdtempSync(path.join(os.tmpdir(), 'ab-ask-')) });
const config = mergeConfig(DEFAULT_CONFIG, {});

test('bascule automatique si ChatGPT est en limite', async () => {
  const env = tmpEnv();
  const calls = [];
  const fakeAsk = async (port, provider) => {
    calls.push(provider);
    if (provider === 'chatgpt') return { reply: "You've reached your limit. Resets in 2 hours.", status: 'completed', durationMs: 10 };
    return { reply: 'réponse de secours', status: 'completed', durationMs: 10 };
  };
  const res = await askWithFallback({
    question: 'salut',
    config,
    env,
    askFn: fakeAsk,
    ensurePortFn: async () => 9223,
  });
  assert.equal(res.ok, true);
  assert.equal(res.provider, 'claude');
  assert.deepEqual(calls, ['chatgpt', 'claude']);
  assert.equal(isCoolingDown('chatgpt', { env }).limited, true);
  assert.match(readLimits(env).chatgpt.reason, /limit/i);
});

test('ne redemande plus à un fournisseur en cooldown (sans --force)', async () => {
  const env = tmpEnv();
  const calls = [];
  const fakeAsk = async (port, provider) => {
    calls.push(provider);
    return { reply: 'ok', status: 'completed', durationMs: 1 };
  };
  await askWithFallback({ question: 'q1', config, env, askFn: (p, prov) => { if (prov === 'chatgpt') throw new Error('boom'); return fakeAsk(p, prov); }, ensurePortFn: async () => 9223 });
  // chatgpt en erreur mais PAS en limite → pas de cooldown → doit être retenté
  const r2 = await askWithFallback({ question: 'q2', config, env, askFn: fakeAsk, ensurePortFn: async () => 9223 });
  assert.equal(r2.provider, 'chatgpt');
});

test('--force redemande même si limite', async () => {
  const env = tmpEnv();
  const calls = [];
  const fakeAsk = async (port, provider) => {
    calls.push(provider);
    if (provider === 'chatgpt' && calls.length === 1) return { reply: "You've reached your limit. Resets in 1 hour.", status: 'completed', durationMs: 1 };
    return { reply: 'réponse chatgpt', status: 'completed', durationMs: 1 };
  };
  await askWithFallback({ question: 'q1', config, env, askFn: fakeAsk, ensurePortFn: async () => 9223 });
  const r2 = await askWithFallback({ question: 'q2', config, env, force: true, askFn: fakeAsk, ensurePortFn: async () => 9223 });
  assert.equal(r2.provider, 'chatgpt');
  assert.equal(calls.at(-1), 'chatgpt');
  assert.equal(calls.filter((c) => c === 'chatgpt').length, 2);
});

test('toutes les IA en limite → ok:false reason all_limited', async () => {
  const env = tmpEnv();
  const fakeAsk = async () => ({ reply: "You've reached your limit.", status: 'completed', durationMs: 1 });
  const res = await askWithFallback({ question: 'q', config, env, askFn: fakeAsk, ensurePortFn: async () => 9223 });
  assert.equal(res.ok, false);
  assert.equal(res.reason, 'all_limited');
  assert.equal(res.tried.length, 4);
});

test('une erreur n empêche pas le fournisseur suivant', async () => {
  const env = tmpEnv();
  const fakeAsk = async (port, provider) => {
    if (provider === 'chatgpt') throw new Error('onglet fermé');
    return { reply: 'ok claude', status: 'completed', durationMs: 1 };
  };
  const res = await askWithFallback({ question: 'q', config, env, askFn: fakeAsk, ensurePortFn: async () => 9223 });
  assert.equal(res.provider, 'claude');
  assert.equal(res.ok, true);
});
