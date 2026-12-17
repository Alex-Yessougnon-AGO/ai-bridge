// paths.mjs — résolution de chemins cross-platform (Linux, macOS, Windows)
// Aucune dépendance npm : uniquement node:os / node:path / node:fs.

import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';

export function expandHome(p, home = os.homedir()) {
  if (typeof p !== 'string' || !p) return p;
  if (p === '~') return home;
  if (p.startsWith('~/') || p.startsWith('~\\')) return path.join(home, p.slice(2));
  return p;
}

/** Dossier racine de l'app (config, mémoire, logs, state). */
export function appHome(env = process.env, home = os.homedir()) {
  return env.AI_BRIDGE_HOME ? path.resolve(expandHome(env.AI_BRIDGE_HOME, home)) : path.join(home, '.ai-bridge');
}

export function configFile(env = process.env) {
  return path.join(appHome(env), 'config.json');
}

export function stateDir(env = process.env) {
  return path.join(appHome(env), 'state');
}

export function stateFile(env = process.env) {
  return path.join(stateDir(env), 'browser.json');
}

export function limitsFile(env = process.env) {
  return path.join(stateDir(env), 'limits.json');
}

export function repliesDir(env = process.env) {
  return path.join(appHome(env), 'replies');
}

export function logsDir(env = process.env) {
  return path.join(appHome(env), 'logs');
}

export function memoryDir(env = process.env) {
  return path.join(appHome(env), 'memory');
}

export function inboxFile(env = process.env) {
  return path.join(appHome(env), 'inbox.md');
}

export function learningFile(env = process.env) {
  return path.join(memoryDir(env), 'LEARNINGS.md');
}

/** Profil Chrome dédié (jeton/cookies des IA web), par OS. */
export function chromeProfileDir(
  { platform = process.platform, env = process.env, home = os.homedir() } = {},
) {
  if (platform === 'darwin') return path.join(home, 'Library', 'Application Support', 'google-chrome-agent');
  if (platform === 'win32') {
    const base = env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
    return path.join(base, 'google-chrome-agent');
  }
  return path.join(home, '.config', 'google-chrome-agent');
}

export function chromiumProfileDir(env = process.env) {
  return path.join(stateDir(env), 'profiles', 'chromium');
}

export function defaultProfile(engine = 'chrome', opts = {}) {
  const { platform = process.platform, env = process.env, home = os.homedir() } = opts;
  return engine === 'chromium' ? chromiumProfileDir(env) : chromeProfileDir({ platform, env, home });
}

/** Candidats de binaires navigateur, par OS. */
export function browserBinaries(
  engine = 'chrome',
  { platform = process.platform, env = process.env, home = os.homedir() } = {},
) {
  const pf = env.ProgramFiles || 'C:\\Program Files';
  const pf86 = env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
  const local = env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
  const winRel = ['Google', 'Chrome', 'Application', 'chrome.exe'];

  if (platform === 'darwin') {
    if (engine === 'chrome') {
      return [
        '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
        path.join(home, 'Applications', 'Google Chrome.app', 'Contents', 'MacOS', 'Google Chrome'),
        '/Applications/Google Chrome Canary.app/Contents/MacOS/Google Chrome Canary',
      ];
    }
    if (engine === 'chromium') {
      return [
        '/Applications/Chromium.app/Contents/MacOS/Chromium',
        path.join(home, 'Applications', 'Chromium.app', 'Contents', 'MacOS', 'Chromium'),
      ];
    }
    if (engine === 'firefox') return ['/Applications/Firefox.app/Contents/MacOS/firefox'];
    return [];
  }

  if (platform === 'win32') {
    if (engine === 'chrome') {
      return [
        path.join(pf, ...winRel),
        path.join(pf86, ...winRel),
        path.join(local, ...winRel),
      ];
    }
    if (engine === 'chromium') {
      return [
        path.join(pf, 'Chromium', 'Application', 'chrome.exe'),
        path.join(local, 'Chromium', 'Application', 'chrome.exe'),
      ];
    }
    if (engine === 'firefox') {
      return [
        path.join(pf, 'Mozilla Firefox', 'firefox.exe'),
        path.join(pf86, 'Mozilla Firefox', 'firefox.exe'),
      ];
    }
    return [];
  }

  // Linux (et BSD)
  if (engine === 'chrome') {
    return [
      '/opt/google/chrome/chrome',
      '/usr/bin/google-chrome-stable',
      '/usr/bin/google-chrome',
      '/usr/bin/google-chrome-beta',
      '/usr/bin/google-chrome-unstable',
    ];
  }
  if (engine === 'chromium') {
    return [
      '/usr/bin/chromium',
      '/usr/bin/chromium-browser',
      '/snap/bin/chromium',
      '/var/lib/flatpak/exports/bin/org.chromium.Chromium',
    ];
  }
  if (engine === 'firefox') return ['/usr/bin/firefox', '/usr/bin/firefox-esr'];
  return [];
}

/** Premier binaire navigateur réellement présent sur la machine. */
export function findBrowserBinary(engine, opts = {}) {
  for (const bin of browserBinaries(engine, opts)) {
    try {
      if (fs.existsSync(bin)) return bin;
    } catch {}
  }
  return null;
}

/** Emplacement du "Local State" du Chrome perso (pour l'audit). */
export function chromeUserDataDir({ platform = process.platform, env = process.env, home = os.homedir() } = {}) {
  if (platform === 'darwin') return path.join(home, 'Library', 'Application Support', 'Google', 'Chrome');
  if (platform === 'win32') {
    const base = env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
    return path.join(base, 'Google', 'Chrome', 'User Data');
  }
  return path.join(home, '.config', 'google-chrome');
}

/** Fichier de commande (cmdline) d'un PID, cross-platform. */
export function readCmdline(pid) {
  if (!pid) return '';
  try {
    if (process.platform === 'linux') {
      return fs.readFileSync(`/proc/${pid}/cmdline`, 'utf8').replaceAll('\0', ' ');
    }
    if (process.platform === 'win32') {
      const { execFileSync } = require_('node:child_process');
      return execFileSync(
        'powershell',
        ['-NoProfile', '-Command', `(Get-CimInstance Win32_Process -Filter "ProcessId=${pid}").CommandLine`],
        { encoding: 'utf8', timeout: 4000, stdio: ['ignore', 'pipe', 'ignore'] },
      ).trim();
    }
    const { execFileSync } = require_('node:child_process');
    return execFileSync('ps', ['-p', String(pid), '-o', 'command='], {
      encoding: 'utf8',
      timeout: 3000,
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return '';
  }
}

// petit helper pour éviter un import top-level de child_process dans paths.mjs
import { createRequire } from 'node:module';
function require_(mod) {
  return createRequire(import.meta.url)(mod);
}
