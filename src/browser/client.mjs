// browser/client.mjs — pont entre ai-bridge et le navigateur autonome (web-autopilot vendoré)

import { CdpClient } from './cdp.mjs';
import { dismissOverlays } from './autonomy.mjs';
import {
  AI_PROVIDERS,
  findOrOpenAiTab,
  inspectAiTab,
  sendPromptToAi,
  waitForCompleteReply,
} from './ai-adapters.mjs';
import {
  auditSystem,
  findBinary,
  isPidAlive,
  probeCdpPort,
  readState,
  resolveActivePort,
  startBrowser,
  stopBrowser,
} from './browser-manager.mjs';

export { AI_PROVIDERS, inspectAiTab, stopBrowser, auditSystem, findBinary, readState, probeCdpPort, isPidAlive };

/**
 * Renvoie un port CDP actif. Démarre le navigateur dédié si nécessaire.
 * @param {object} config
 * @param {{autoStart?: boolean}} opts
 */
export async function ensurePort(config, { autoStart = true } = {}) {
  const explicit = config?.browser?.port || undefined;
  try {
    return await resolveActivePort(explicit);
  } catch (err) {
    if (!autoStart) throw err;
    const started = await startBrowser({
      engine: config?.browser?.engine || 'chrome',
      port: explicit,
      headless: Boolean(config?.browser?.headless),
      startTimeoutSec: config?.browser?.startTimeoutSec,
    });
    return started.port;
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Attend que l'onglet de l'IA soit vraiment prêt (page chargée, champ de saisie visible).
 * Indispensable après ouverture d'un onglet (SPA lente, « Un instant… » Cloudflare).
 */
export async function waitForTabReady(cdp, provider, { timeoutSec = 30 } = {}) {
  const deadline = Date.now() + Math.max(1, timeoutSec) * 1000;
  let info = null;
  while (Date.now() < deadline) {
    try {
      info = await inspectAiTab(cdp, provider);
    } catch {
      // La page navigue / se recharge (redirection, challenge) : on réessaie sans échouer.
      await sleep(700);
      continue;
    }
    if (info.status === 'login_required') return info;
    if (info.hasInput && info.inputCenter) return info;
    await sleep(500);
  }
  return info;
}

/** Envoie une invite et attend la réponse complète. @returns {{reply:string,status:string,durationMs:number,url?:string}} */
export async function askProvider(port, provider, prompt, { timeoutSec = 180, stableMs, pollMs, tabReadySec = 30 } = {}) {
  const { target } = await findOrOpenAiTab(port, provider, { openIfMissing: true });
  if (!target) throw new Error(`Onglet ${provider} introuvable (port ${port}).`);
  const cdp = new CdpClient(target.wsUrl);
  await cdp.connect();
  try {
    await cdp.send('Page.enable').catch(() => {});
    // attente de l'onglet (chargement / challenge transitoire), puis bannière cookies,
    // puis envoi : aucune intervention humaine.
    await waitForTabReady(cdp, provider, { timeoutSec: tabReadySec });
    await dismissOverlays(cdp);
    const before = await sendPromptToAi(cdp, provider, prompt);
    const opts = { timeoutSec };
    if (stableMs) opts.stableMs = stableMs;
    if (pollMs) opts.pollMs = pollMs;
    const res = await waitForCompleteReply(cdp, provider, before, opts);
    return res;
  } finally {
    await cdp.close();
  }
}

/** État lisible du navigateur autonome (pour status/doctor). */
export async function browserStatus() {
  const state = readState();
  if (!state?.port) return { running: false };
  try {
    const probe = await probeCdpPort(state.port);
    if (probe.mode === 'cdp_open_no_prompt') {
      return { running: true, port: state.port, engine: state.engine, profile: state.profile, pid: state.pid };
    }
    return { running: false, port: state.port, mode: probe.mode };
  } catch (err) {
    return { running: false, error: err.message };
  }
}
