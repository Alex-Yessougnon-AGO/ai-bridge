// ask.mjs — cœur "smart" : demande → détection de limite → bascule automatique de fournisseur.
//
// Principe :
//   1. On essaie les fournisseurs dans l'ordre de priorité (chatgpt d'abord par défaut).
//   2. Un fournisseur en cooldown est sauté sans lui poser de question (sauf --force).
//   3. Si la réponse est en fait un avis de limite ("You've reached your limit…"),
//      on note l'heure de reset et on passe au suivant automatiquement.
//   4. On ne revient sur un fournisseur qu'une fois son resetAt passé, ou à la demande (--force, reset).

import { detectLimit } from './limits.mjs';
import { isCoolingDown, markLimited } from './state.mjs';
import { cooldownMs } from './config.mjs';
import { normalizeProvider, priorityList } from './providers.mjs';
import { ensurePort, askProvider } from './browser/client.mjs';

/**
 * @param {object} params
 * @param {string} params.question
 * @param {string|null} [params.provider]   fournisseur unique imposé (ou null = ordre de priorité)
 * @param {string[]|null} [params.providers] liste imposée de fournisseurs (fanout)
 * @param {boolean} [params.force]          ignorer les cooldowns
 * @param {object} params.config
 * @param {NodeJS.ProcessEnv} [params.env]
 * @param {(ev: object) => void} [params.onEvent]
 * @returns {Promise<{ok:boolean, provider?:string, reply?:string, status?:string, durationMs?:number,
 *   tried: Array<{provider:string, outcome:string, resetAt?:string, minutesLeft?:number, error?:string}>}>}
 */
export async function askWithFallback({
  question,
  provider = null,
  providers = null,
  force = false,
  config,
  env = process.env,
  now = new Date(),
  timeoutSec = undefined,
  onEvent = () => {},
  // injection pour les tests
  askFn = askProvider,
  ensurePortFn = ensurePort,
}) {
  const explicitList = providers && providers.length;
  let order = explicitList
    ? providers.map((p) => normalizeProvider(p))
    : provider
      ? [normalizeProvider(provider)]
      : priorityList(config);

  if (!order.length) {
    return { ok: false, tried: [], reason: 'no_provider' };
  }
  if (!config.autoFallback && !explicitList && !provider) {
    order = order.slice(0, 1);
  }

  const tried = [];
  let port = null;

  for (const p of order) {
    if (!force) {
      const cd = isCoolingDown(p, { env, now });
      if (cd.limited) {
        tried.push({ provider: p, outcome: 'skipped', until: cd.until, minutesLeft: cd.minutesLeft });
        onEvent({ type: 'skipped', provider: p, ...cd });
        continue;
      }
    }

    try {
      if (!port) port = await ensurePortFn(config);
      onEvent({ type: 'asking', provider: p });
      const res = await askFn(port, p, question, {
        timeoutSec: timeoutSec ?? config.timeoutSec,
        stableMs: config.replyStabilityMs,
        pollMs: config.pollMs,
        tabReadySec: config.tabReadySec,
      });

      const det = detectLimit(res.reply, { now });

      if (det.limited) {
        const entry = markLimited(
          p,
          {
            resetAt: det.resetAt,
            cooldownMs: cooldownMs(config, det.kind),
            kind: det.kind,
            reason: det.matched,
          },
          { env, now },
        );
        tried.push({ provider: p, outcome: 'limited', resetAt: entry.resetAt, kind: det.kind, matched: det.matched });
        onEvent({ type: 'limited', provider: p, resetAt: entry.resetAt, matched: det.matched });
        continue;
      }

      if (res.status === 'timeout' && !(res.reply || '').trim()) {
        tried.push({ provider: p, outcome: 'error', error: 'timeout sans réponse' });
        onEvent({ type: 'timeout', provider: p });
        continue;
      }

      tried.push({ provider: p, outcome: 'ok' });
      onEvent({ type: 'answered', provider: p, durationMs: res.durationMs });
      return {
        ok: true,
        provider: p,
        reply: res.reply,
        status: res.status,
        durationMs: res.durationMs,
        url: res.url,
        tried,
      };
    } catch (err) {
      tried.push({ provider: p, outcome: 'error', error: err.message });
      onEvent({ type: 'error', provider: p, error: err.message });
      // erreur navigateur/onglet : on retente le port au prochain fournisseur
      port = null;
      continue;
    }
  }

  const allSkipped = tried.length > 0 && tried.every((t) => t.outcome === 'skipped' || t.outcome === 'limited');
  return { ok: false, tried, reason: allSkipped ? 'all_limited' : 'all_failed' };
}

/** Résumé lisible d'une liste de tentatives (pour la sortie texte). */
export function describeTried(tried) {
  return tried
    .map((t) => {
      if (t.outcome === 'ok') return `${t.provider}: réponse OK`;
      if (t.outcome === 'limited') return `${t.provider}: limite atteinte (reset ${t.resetAt})`;
      if (t.outcome === 'skipped') return `${t.provider}: sauté (limite jusqu'à ${t.until}, ${t.minutesLeft} min)`;
      return `${t.provider}: échec (${t.error})`;
    })
    .join(' | ');
}
