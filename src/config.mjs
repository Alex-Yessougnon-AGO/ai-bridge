// config.mjs — configuration (défauts, ~/.ai-bridge/config.json, ./ai-bridge.config.json, env)

import fs from 'node:fs';
import path from 'node:path';
import { configFile } from './paths.mjs';
import { PROVIDERS } from './providers.mjs';

export const DEFAULT_CONFIG = Object.freeze({
  // Ordre d'essai. ChatGPT d'abord (prioritaire), puis les autres.
  priority: [...PROVIDERS],
  timeoutSec: 180,
  // Attente quand une IA dit "limite atteinte" mais sans heure de reset lisible.
  cooldownMinutes: { limit: 60, transient: 5 },
  // Si true : on ne redemande JAMAIS à une IA en cooldown (sauf --force / ask explicite).
  autoFallback: true,
  saveReplies: true,
  providers: { chatgpt: {}, claude: {}, grok: {}, gemini: {} },
  disabled: [],
  browser: { engine: 'chrome', port: 0, headless: false, startTimeoutSec: 90 },
  tabReadySec: 30,
  replyStabilityMs: 2600,
  pollMs: 600,
});

/** Fusion profonde de deux objets simples. */
export function mergeConfig(base, override) {
  if (!override || typeof override !== 'object') return base;
  const out = Array.isArray(base) ? [...base] : { ...base };
  for (const [k, v] of Object.entries(override)) {
    if (v === undefined) continue;
    if (v && typeof v === 'object' && !Array.isArray(v) && out[k] && typeof out[k] === 'object' && !Array.isArray(out[k])) {
      out[k] = mergeConfig(out[k], v);
    } else {
      out[k] = v;
    }
  }
  return out;
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

/**
 * Charge la config : défauts ← ~/.ai-bridge/config.json ← ./ai-bridge.config.json ← env.
 * @param {{env?: NodeJS.ProcessEnv, cwd?: string}} opts
 */
export function loadConfig({ env = process.env, cwd = process.cwd() } = {}) {
  let cfg = mergeConfig(DEFAULT_CONFIG, readJson(configFile(env)) || {});
  const local = path.join(cwd, 'ai-bridge.config.json');
  if (fs.existsSync(local)) cfg = mergeConfig(cfg, readJson(local) || {});

  if (env.AI_BRIDGE_PRIORITY) {
    cfg.priority = String(env.AI_BRIDGE_PRIORITY)
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
  }
  if (env.AI_BRIDGE_TIMEOUT) {
    const n = Number(env.AI_BRIDGE_TIMEOUT);
    if (Number.isFinite(n) && n > 0) cfg.timeoutSec = n;
  }
  if (env.AI_BRIDGE_NO_FALLBACK === '1' || env.AI_BRIDGE_NO_FALLBACK === 'true') {
    cfg.autoFallback = false;
  }
  return cfg;
}

/** Cooldown (ms) à appliquer pour un type de limite. */
export function cooldownMs(config, kind = 'limit') {
  const table = config?.cooldownMinutes || {};
  const minutes = kind === 'transient' ? table.transient ?? 5 : table.limit ?? 60;
  return Math.max(1, Number(minutes) || 60) * 60000;
}
