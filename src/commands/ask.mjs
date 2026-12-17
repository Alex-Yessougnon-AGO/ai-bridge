// ask.mjs — commandes `ask` et `fanout` (avec bascule automatique en cas de limite).

import { askWithFallback, describeTried } from '../ask.mjs';
import { normalizeProvider, PROVIDERS } from '../providers.mjs';
import { saveReply } from '../memory.mjs';
import { print } from '../output.mjs';

/** Détecte si args[0] est un nom de fournisseur. */
function splitProvider(args) {
  if (!args.length) return { provider: null, question: '' };
  try {
    const p = normalizeProvider(args[0]);
    if (PROVIDERS.includes(p)) return { provider: p, question: args.slice(1).join(' ') };
  } catch {}
  return { provider: null, question: args.join(' ') };
}

export async function run({ args = [], flags = {}, config, json = false, env = process.env } = {}) {
  const { provider, question } = splitProvider(args);
  if (!question.trim()) {
    process.stderr.write('Usage: ai-bridge ask [chatgpt|claude|grok|gemini] "<question>"\n');
    return 1;
  }

  const res = await askWithFallback({
    question,
    provider,
    force: Boolean(flags.force),
    config,
    env,
    onEvent: (ev) => {
      if (json) return;
      if (ev.type === 'asking') process.stderr.write(`… ${ev.provider}\n`);
      if (ev.type === 'limited') process.stderr.write(`  ${ev.provider} : limite atteinte (reset ${ev.resetAt}) → bascule\n`);
      if (ev.type === 'skipped') process.stderr.write(`  ${ev.provider} : en cooldown (${ev.minutesLeft} min) → sauté\n`);
      if (ev.type === 'error') process.stderr.write(`  ${ev.provider} : échec (${ev.error}) → suivant\n`);
    },
  });

  if (res.ok && config.saveReplies !== false && flags['no-save'] !== true) {
    res.archive = saveReply(
      { provider: res.provider, question, reply: res.reply, status: res.status, durationMs: res.durationMs },
      env,
    );
  }

  if (json) {
    print(res, { json: true });
  } else if (res.ok) {
    process.stdout.write(`${res.reply}\n`);
  } else {
    process.stderr.write(`Aucune IA n'a répondu (${res.reason}). ${describeTried(res.tried)}\n`);
  }
  return res.ok ? 0 : res.reason === 'all_limited' ? 2 : 1;
}

/** `fanout` : une question → plusieurs IA (ordre respecté, cooldown respecté). */
export async function runFanout({ args = [], flags = {}, config, json = false, env = process.env } = {}) {
  const question = args.join(' ');
  if (!question.trim()) {
    process.stderr.write('Usage: ai-bridge fanout --providers chatgpt,claude "<question>"\n');
    return 1;
  }
  const list = flags.providers
    ? String(flags.providers).split(',').map((s) => normalizeProvider(s.trim())).filter(Boolean)
    : config.priority;

  const results = [];
  for (const p of list) {
    const res = await askWithFallback({
      question,
      provider: p,
      force: Boolean(flags.force),
      config,
      env,
    });
    if (res.ok && config.saveReplies !== false && flags['no-save'] !== true) {
      res.archive = saveReply(
        { provider: p, question, reply: res.reply, status: res.status, durationMs: res.durationMs },
        env,
      );
    }
    results.push({ provider: p, ...res });
  }

  if (json) {
    print({ ok: results.some((r) => r.ok), question, results }, { json: true });
  } else {
    for (const r of results) {
      process.stdout.write(`\n=== ${r.provider} ===\n${r.ok ? r.reply : `(pas de réponse : ${r.reason || r.tried?.[0]?.outcome})`}\n`);
    }
  }
  return results.some((r) => r.ok) ? 0 : 1;
}
