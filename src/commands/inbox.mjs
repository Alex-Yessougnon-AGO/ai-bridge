// inbox.mjs — traite ~/.ai-bridge/inbox.md (une question par ligne).
// --watch : boucle (intervalle config.inboxIntervalSec, défaut 30 s) pour tourner en service.

import { askWithFallback } from '../ask.mjs';
import { clearInbox, ensureInbox, readInbox, saveReply, addJournal } from '../memory.mjs';
import { print } from '../output.mjs';

async function processOnce({ config, json, env }) {
  ensureInbox(env);
  const questions = readInbox(env);
  if (!questions.length) return { processed: 0, results: [] };

  const results = [];
  for (const question of questions) {
    const res = await askWithFallback({ question, config, env });
    if (res.ok && config.saveReplies !== false) {
      res.archive = saveReply(
        { provider: res.provider, question, reply: res.reply, status: res.status, durationMs: res.durationMs },
        env,
      );
    }
    if (res.ok) addJournal(`inbox → ${res.provider} : ${question.slice(0, 120)}`, {}, env);
    results.push({ question, ...res });
  }
  clearInbox(env);
  return { processed: questions.length, results };
}

export async function run({ flags = {}, config, json = false, env = process.env } = {}) {
  const watch = Boolean(flags.watch);
  const intervalSec = Math.max(5, Number(config.inboxIntervalSec || flags.interval || 30));

  if (!watch) {
    const out = await processOnce({ config, json, env });
    if (json) print(out.results, { json: true });
    else if (!out.processed) process.stdout.write('inbox vide\n');
    else for (const r of out.results) process.stdout.write(`\n=== ${r.provider || '?'} ===\n${r.ok ? r.reply : `(échec: ${r.reason})`}\n`);
    return out.processed && !out.results.some((r) => r.ok) ? 2 : 0;
  }

  process.stderr.write(`ai-bridge inbox --watch (toutes les ${intervalSec}s, Ctrl+C pour arrêter)\n`);
  // boucle infinie, arrêtée par signal
  for (;;) {
    const out = await processOnce({ config, json, env }).catch((err) => ({ processed: 0, results: [], error: err.message }));
    if (out.processed) process.stderr.write(`[${new Date().toISOString()}] ${out.processed} question(s) traitée(s)\n`);
    await new Promise((r) => setTimeout(r, intervalSec * 1000));
  }
}
