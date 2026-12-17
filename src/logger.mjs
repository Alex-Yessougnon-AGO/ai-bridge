// logger.mjs — journal simple (fichier + stderr). Aucun bruit sur stdout (réservé aux résultats).

import fs from 'node:fs';
import path from 'node:path';
import { logsDir } from './paths.mjs';

let quiet = false;

export function setQuiet(v) {
  quiet = Boolean(v);
}

export function logFile(env = process.env) {
  return path.join(logsDir(env), 'bridge.log');
}

export function log(level, message, { env = process.env, silent = false } = {}) {
  const line = `${new Date().toISOString()} [${level}] ${message}`;
  try {
    const f = logFile(env);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.appendFileSync(f, `${line}\n`);
  } catch {}
  if (!quiet && !silent) process.stderr.write(`${line}\n`);
}

export const info = (m, o) => log('info', m, o);
export const warn = (m, o) => log('warn', m, o);
export const error = (m, o) => log('error', m, o);
