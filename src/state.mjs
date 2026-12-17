// state.mjs — état des cooldowns (limites d'utilisation) par fournisseur.
// ~/.ai-bridge/state/limits.json
//
// Règle : quand une IA a annoncé "limite atteinte", on note son resetAt et on ne la
// sollicite plus tant que resetAt n'est pas passé — sauf demande explicite (--force).

import fs from 'node:fs';
import path from 'node:path';
import { limitsFile, stateDir, stateFile } from './paths.mjs';

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

function writeJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);
}

/** @returns {Record<string, {resetAt: string, since: string, kind: string, reason: string, hits: number}>} */
export function readLimits(env = process.env) {
  const raw = readJson(limitsFile(env));
  return raw && typeof raw === 'object' ? raw : {};
}

export function writeLimits(limits, env = process.env) {
  writeJson(limitsFile(env), limits);
}

/**
 * Marque un fournisseur comme "limité" jusqu'à `resetAt` (ou now + cooldown).
 * @returns {object} entrée enregistrée
 */
export function markLimited(provider, { resetAt, cooldownMs, kind = 'limit', reason = '' }, { env = process.env, now = new Date() } = {}) {
  const limits = readLimits(env);
  const until = resetAt ? new Date(resetAt) : new Date(now.getTime() + (cooldownMs ?? 3600000));
  const prev = limits[provider] || {};
  const entry = {
    resetAt: until.toISOString(),
    since: now.toISOString(),
    kind,
    reason: String(reason || '').slice(0, 300),
    hits: (prev.hits || 0) + 1,
  };
  limits[provider] = entry;
  writeLimits(limits, env);
  return entry;
}

export function clearLimit(provider, env = process.env) {
  const limits = readLimits(env);
  if (provider === 'all') {
    writeLimits({}, env);
    return true;
  }
  if (!limits[provider]) return false;
  delete limits[provider];
  writeLimits(limits, env);
  return true;
}

/**
 * Le fournisseur est-il en cooldown (limite atteinte, non expirée) ?
 * @returns {{limited: boolean, until?: string, minutesLeft?: number, reason?: string}}
 */
export function isCoolingDown(provider, { env = process.env, now = new Date() } = {}) {
  const entry = readLimits(env)[provider];
  if (!entry?.resetAt) return { limited: false };
  const until = new Date(entry.resetAt);
  if (Number.isNaN(until.getTime()) || until.getTime() <= now.getTime()) return { limited: false };
  return {
    limited: true,
    until: entry.resetAt,
    minutesLeft: Math.max(1, Math.ceil((until.getTime() - now.getTime()) / 60000)),
    reason: entry.reason || '',
    kind: entry.kind || 'limit',
  };
}

/** Purge les entrées expirées et renvoie l'état courant lisible. */
export function limitsSummary({ env = process.env, now = new Date() } = {}) {
  const limits = readLimits(env);
  const out = {};
  let dirty = false;
  for (const [provider, entry] of Object.entries(limits)) {
    const until = new Date(entry.resetAt || 0);
    if (Number.isNaN(until.getTime()) || until.getTime() <= now.getTime()) {
      dirty = true;
      continue;
    }
    out[provider] = {
      limited: true,
      until: entry.resetAt,
      minutesLeft: Math.max(1, Math.ceil((until.getTime() - now.getTime()) / 60000)),
      kind: entry.kind || 'limit',
      reason: entry.reason || '',
      hits: entry.hits || 1,
    };
  }
  if (dirty) writeLimits(out, env);
  return out;
}

// ---- état du navigateur (relu depuis le fichier de state du browser-manager) ----
export function readBrowserState(env = process.env) {
  return readJson(stateFile(env)) || null;
}

export function browserStateDir(env = process.env) {
  return stateDir(env);
}
