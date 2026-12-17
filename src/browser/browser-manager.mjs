// browser-manager.mjs — Browser discovery, audit, lifecycle & profile management

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { execFileSync, spawn } from 'node:child_process';
import { CdpClient, fetchJson } from './cdp.mjs';
import {
  browserBinaries,
  chromeUserDataDir,
  defaultProfile,
  findBrowserBinary,
  readCmdline,
  stateDir,
  stateFile,
} from '../paths.mjs';

export const STATE_DIR = stateDir();
export const STATE_FILE = stateFile();
export const SNAPSHOT_FILE = path.join(STATE_DIR, 'last-snapshot.json');
export const LOG_FILE = path.join(STATE_DIR, 'browser.log');

export const DEFAULT_PROFILES = {
  chrome: defaultProfile('chrome'),
  chromium: defaultProfile('chromium'),
};

export const BROWSER_BINS = {
  chrome: browserBinaries('chrome'),
  chromium: browserBinaries('chromium'),
  firefox: browserBinaries('firefox'),
};

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

export function findBinary(engine) {
  return findBrowserBinary(engine);
}

export function getBrowserVersion(bin) {
  try {
    return execFileSync(bin, ['--version'], {
      encoding: 'utf8',
      timeout: 6000,
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return 'unknown';
  }
}

export function readState() {
  try {
    return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
  } catch {
    return null;
  }
}

export function writeState(state) {
  ensureDir(STATE_DIR);
  fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2));
}

export function saveSnapshot(snapshot) {
  ensureDir(STATE_DIR);
  fs.writeFileSync(SNAPSHOT_FILE, JSON.stringify(snapshot, null, 2));
}

export function loadSnapshot() {
  try {
    return JSON.parse(fs.readFileSync(SNAPSHOT_FILE, 'utf8'));
  } catch {
    return null;
  }
}

export function isPortOpen(port, host = '127.0.0.1') {
  return new Promise((resolve) => {
    const socket = net.createConnection({ port, host });
    socket.setTimeout(500);
    socket.on('connect', () => { socket.destroy(); resolve(true); });
    socket.on('timeout', () => { socket.destroy(); resolve(false); });
    socket.on('error', () => { socket.destroy(); resolve(false); });
  });
}

export async function findFreePort(start = 9223, end = 9245) {
  for (let p = start; p <= end; p++) {
    const open = await isPortOpen(p);
    if (!open) return p;
  }
  throw new Error(`Aucun port libre trouvé entre ${start} et ${end}`);
}

export async function probeCdpPort(port) {
  const listening = await isPortOpen(port);
  if (!listening) return { port, listening: false, mode: 'closed' };
  try {
    const version = await fetchJson(`http://127.0.0.1:${port}/json/version`, 1500);
    const pages = await fetchJson(`http://127.0.0.1:${port}/json/list`, 1500).catch(() => []);
    return {
      port,
      listening: true,
      mode: 'cdp_open_no_prompt',
      browser: version.Browser,
      wsUrl: version.webSocketDebuggerUrl,
      pageCount: Array.isArray(pages) ? pages.filter((p) => p.type === 'page').length : 0,
    };
  } catch (err) {
    if (err.status === 404) {
      return {
        port,
        listening: true,
        mode: 'chrome_consent_gated',
        note: 'Chrome >=144 chrome://inspect/#remote-debugging actif : /json/version renvoie 404 et chaque connexion WebSocket exige un clic humain "Autoriser".',
      };
    }
    return { port, listening: true, mode: 'unknown', error: err.message };
  }
}

export function isPidAlive(pid) {
  if (!pid || !Number.isInteger(pid)) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

export function findBrowserPid(profile, port) {
  const norm = (s) => String(s || '').replaceAll('\\', '/').toLowerCase();
  const matches = (cmdline) => {
    const c = norm(cmdline);
    return (
      c.includes(norm(profile)) &&
      c.includes(`--remote-debugging-port=${port}`) &&
      !c.includes('--type=') &&
      !c.includes('chrome_crashpad')
    );
  };

  try {
    if (process.platform === 'linux') {
      for (const entry of fs.readdirSync('/proc')) {
        if (!/^[0-9]+$/.test(entry)) continue;
        try {
          if (matches(fs.readFileSync(`/proc/${entry}/cmdline`, 'utf8').replaceAll('\0', ' '))) {
            return Number(entry);
          }
        } catch {}
      }
      return null;
    }
    let out = '';
    if (process.platform === 'darwin') {
      out = execFileSync('ps', ['-ax', '-o', 'pid=,command='], {
        encoding: 'utf8',
        timeout: 4000,
        stdio: ['ignore', 'pipe', 'ignore'],
      });
    } else if (process.platform === 'win32') {
      out = execFileSync(
        'powershell',
        [
          '-NoProfile',
          '-Command',
          "Get-CimInstance Win32_Process -Filter \"name='chrome.exe' OR name='chromium.exe'\" | ForEach-Object { \"$($_.ProcessId) $($_.CommandLine)\" }",
        ],
        { encoding: 'utf8', timeout: 6000, stdio: ['ignore', 'pipe', 'ignore'] },
      );
    }
    for (const line of out.split(/\r?\n/)) {
      const m = line.trim().match(/^(\d+)\s+(.*)$/);
      if (m && matches(m[2])) return Number(m[1]);
    }
  } catch {}
  return null;
}

export function detectPasswordStore(profileDir) {
  // Linux seulement : si gnome-keyring tourne, gnome-libsecret garde les cookies déchiffrables
  // et évite le timeout DBus org.freedesktop.portal.Secret (~10 s).
  // macOS/Windows : Chrome utilise le trousseau/DPAPI tout seul -> aucun flag.
  if (process.platform !== 'linux') return null;
  try {
    const out = execFileSync('pgrep', ['-f', '[g]nome-keyring-daemon'], {
      encoding: 'utf8',
      timeout: 2000,
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    if (out) return 'gnome-libsecret';
  } catch {}
  return 'basic';
}

export async function auditSystem() {
  const installed = {};
  for (const engine of ['chrome', 'chromium', 'firefox']) {
    const bin = findBinary(engine);
    installed[engine] = bin
      ? { installed: true, bin, version: getBrowserVersion(bin) }
      : { installed: false };
  }

  // Check default Chrome Local State
  const defaultChromeState = path.join(chromeUserDataDir(), 'Local State');
  let chromeRemoteDebugEnabled = null;
  if (fs.existsSync(defaultChromeState)) {
    try {
      const st = JSON.parse(fs.readFileSync(defaultChromeState, 'utf8'));
      chromeRemoteDebugEnabled = Boolean(st?.devtools?.remote_debugging?.user_enabled ?? st?.devtools?.remote_debugging?.['user-enabled']);
    } catch {}
  }

  const ports = {};
  for (const p of [9222, 9223, 9224]) {
    ports[p] = await probeCdpPort(p);
  }

  const state = readState();
  let activeAutopilot = null;
  if (state?.port) {
    const probe = await probeCdpPort(state.port);
    if (probe.mode === 'cdp_open_no_prompt') {
      activeAutopilot = { ...state, ...probe };
    }
  }

  const memTotalGb = +(os.totalmem() / 1024 ** 3).toFixed(2);
  const memFreeGb = +(os.freemem() / 1024 ** 3).toFixed(2);

  return {
    host: {
      platform: `${os.platform()} ${os.arch()}`,
      ramTotalGb: memTotalGb,
      ramFreeApproxGb: memFreeGb,
      gnomeKeyringRunning: detectPasswordStore() === 'gnome-libsecret',
    },
    installed,
    chromeDefaultProfile: {
      path: chromeUserDataDir(),
      remoteDebuggingToggleEnabled: chromeRemoteDebugEnabled,
      agentProfileExists: fs.existsSync(DEFAULT_PROFILES.chrome),
      agentProfilePath: DEFAULT_PROFILES.chrome,
    },
    ports,
    activeAutopilot,
    recommendation: {
      primary: 'chrome',
      reason:
        'Google Chrome 156 avec --user-data-dir dédié (~/.config/google-chrome-agent) + --remote-debugging-port=9223 + --password-store=gnome-libsecret : 0 popup de confirmation, empreinte Chrome authentique (meilleur passage sur ChatGPT/Claude/Grok/Gemini), démarrage ~0.5s, aucun conflit avec le Chrome perso sur :9222.',
      lightweightFallback: 'chromium',
      ideBuiltIn: 'DeepAI Code preview_* (profil "Chrome") pour les actions rapides sans lancer de second navigateur.',
    },
  };
}

export async function resolveActivePort(explicitPort) {
  if (explicitPort) {
    const p = Number(explicitPort);
    const probe = await probeCdpPort(p);
    if (probe.mode === 'cdp_open_no_prompt') return p;
    throw new Error(`Port ${p} indisponible en mode CDP libre (état: ${probe.mode}).`);
  }
  const state = readState();
  if (state?.port) {
    const probe = await probeCdpPort(state.port);
    if (probe.mode === 'cdp_open_no_prompt') return state.port;
  }
  // Scan 9223..9230 for any open CDP autopilot instance
  for (let p = 9223; p <= 9230; p++) {
    const probe = await probeCdpPort(p);
    if (probe.mode === 'cdp_open_no_prompt') return p;
  }
  throw new Error('Aucun navigateur autonome actif. Lancez : web-autopilot start');
}

/** Supprime les verrous de profil laissés par un Chrome tué brutalement (SingletonLock périmé). */
export function cleanStaleLocks(profileDir) {
  let removed = false;
  try {
    const lock = path.join(profileDir, 'SingletonLock');
    // lstat : le lien est souvent "cassé" (il pointe vers un nom d'hôte-pid), donc existsSync dirait false
    let target;
    try { target = fs.readlinkSync(lock); } catch { return false; } // ex. "cachyos-x8664-12345" (Linux)
    const pid = Number(String(target).split('-').pop());
    if (!pid || isPidAlive(pid)) return false;
    for (const f of ['SingletonLock', 'SingletonCookie', 'SingletonSocket']) {
      try {
        fs.unlinkSync(path.join(profileDir, f));
        removed = true;
      } catch {}
    }
  } catch {}
  return removed;
}

export async function startBrowser({
  engine = 'chrome',
  port = undefined,
  headless = false,
  profile = undefined,
  url = 'about:blank',
  startTimeoutSec = 90,
} = {}) {
  if (!['chrome', 'chromium'].includes(engine)) {
    throw new Error(`Moteur non supporté pour CDP autonome: ${engine} (utilisez chrome ou chromium)`);
  }

  // Check if an autopilot instance is already running
  const existing = readState();
  if (existing?.port) {
    const probe = await probeCdpPort(existing.port);
    if (probe.mode === 'cdp_open_no_prompt') {
      const refreshed = {
        ...existing,
        pid: existing.pid || findBrowserPid(existing.profile || DEFAULT_PROFILES[existing.engine || 'chrome'], existing.port),
      };
      writeState(refreshed);
      return { alreadyRunning: true, ...refreshed, ...probe };
    }
  }

  const bin = findBinary(engine);
  if (!bin) throw new Error(`Binaire introuvable pour ${engine}`);

  const profileDir = profile || DEFAULT_PROFILES[engine];
  ensureDir(profileDir);
  ensureDir(STATE_DIR);

  const chosenPort = port ? Number(port) : await findFreePort(9223, 9245);
  const existingOnChosen = await probeCdpPort(chosenPort);
  if (existingOnChosen.listening) {
    if (existingOnChosen.mode === 'cdp_open_no_prompt') {
      const st = {
        engine,
        port: chosenPort,
        profile: profileDir,
        pid: findBrowserPid(profileDir, chosenPort),
        startedAt: new Date().toISOString(),
      };
      writeState(st);
      return { alreadyRunning: true, ...st, ...existingOnChosen };
    }
    throw new Error(`Le port ${chosenPort} est déjà occupé (${existingOnChosen.mode}). Essayez --port ${chosenPort + 1}.`);
  }

  cleanStaleLocks(profileDir);
  const passwordStore = detectPasswordStore(profileDir);
  // Flags "autonomie" : aucune boîte de dialogue, bulle ou écran de bienvenue ne bloque le pilotage.
  const args = [
    `--remote-debugging-port=${chosenPort}`,
    `--user-data-dir=${profileDir}`,
    '--profile-directory=Default',
    '--remote-allow-origins=*',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-blink-features=AutomationControlled',
    '--disable-background-networking',
    '--disable-sync',
    '--no-service-autorun',
    '--disable-popup-blocking',
    '--disable-prompt-on-repost',
    '--disable-search-engine-choice-screen',
    '--hide-crash-restore-bubble',
    '--disable-session-crashed-bubble',
    '--noerrdialogs',
    '--disable-translate',
    '--disable-component-update',
    '--disable-client-side-phishing-detection',
    '--disable-domain-reliability',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows',
    '--metrics-recording-only',
    '--no-pings',
    '--autoplay-policy=no-user-gesture-required',
    '--disable-features=Translate,MediaRouter,OptimizationHints,InterestFeedContentSuggestions,PrivacySandboxSettings4,AcceptCHFrame,CalculateNativeWinOcclusion,ChromeWhatsNewUI,AutofillServerCommunication',
    '--renderer-process-limit=4',
    '--window-size=1320,860',
  ];
  if (passwordStore) args.push(`--password-store=${passwordStore}`);
  if (headless) {
    args.push('--headless=new');
  }
  args.push(url);

  const logFd = fs.openSync(LOG_FILE, 'a');
  const child = spawn(bin, args, {
    detached: true,
    stdio: ['ignore', logFd, logFd],
  });
  child.unref();
  fs.closeSync(logFd);

  // Un profil qui restaure ses onglets/extensions peut prendre 30–60 s au démarrage
  // (surtout sur disque dur). Le délai est réglable : browser.startTimeoutSec.
  const timeoutMs = Math.max(5, Number(startTimeoutSec) || 90) * 1000;
  const deadline = Date.now() + timeoutMs;
  let probe = null;
  while (Date.now() < deadline) {
    if (!isPidAlive(child.pid)) break;
    probe = await probeCdpPort(chosenPort);
    if (probe.mode === 'cdp_open_no_prompt') break;
    await new Promise((r) => setTimeout(r, 300));
  }

  if (!probe || probe.mode !== 'cdp_open_no_prompt') {
    if (isPidAlive(child.pid)) {
      try { process.kill(child.pid, 'SIGTERM'); } catch {}
    }
    throw new Error(
      `Chrome n'a pas rendu son endpoint CDP joignable avant ${Math.round(timeoutMs / 1000)} s sur :${chosenPort} ; ` +
      `voir ${LOG_FILE}. (Astuce : augmenter browser.startTimeoutSec, ou fermer les onglets lourds du profil.)`,
    );
  }

  const state = {
    engine,
    bin,
    pid: child.pid,
    port: chosenPort,
    profile: profileDir,
    headless,
    passwordStore,
    startedAt: new Date().toISOString(),
  };
  writeState(state);

  return { alreadyRunning: false, ...state, ...probe };
}

export async function stopBrowser() {
  const state = readState();
  if (!state?.port) return { stopped: false, reason: 'no_state' };

  const probe = await probeCdpPort(state.port);
  if (probe.mode === 'cdp_open_no_prompt' && probe.wsUrl) {
    const cdp = new CdpClient(probe.wsUrl, { timeoutMs: 4000, autoDismissDialogs: false });
    try {
      await cdp.connect();
      await cdp.send('Browser.close').catch(() => {});
    } catch {}
    await cdp.close();
  }

  // Wait up to 5s for a graceful CDP Browser.close
  for (let i = 0; i < 25; i++) {
    if (!(await isPortOpen(state.port))) break;
    await new Promise((r) => setTimeout(r, 200));
  }

  // Fallback chirurgical uniquement sur le PID enregistré si sa cmdline correspond toujours au profil
  const waitDead = async (pid, tries = 12) => {
    for (let i = 0; i < tries && isPidAlive(pid); i++) await new Promise((r) => setTimeout(r, 200));
    return !isPidAlive(pid);
  };
  if (state.pid && isPidAlive(state.pid)) {
    try {
      if (readCmdline(state.pid).includes(state.profile)) process.kill(state.pid, 'SIGTERM');
    } catch {}
    if (!(await waitDead(state.pid, 12))) {
      try { process.kill(state.pid, 'SIGKILL'); } catch {}
      await waitDead(state.pid, 12);
    }
  }

  for (let i = 0; i < 10; i++) {
    if (!(await isPortOpen(state.port))) break;
    await new Promise((r) => setTimeout(r, 200));
  }
  const stillOpen = await isPortOpen(state.port);
  if (!stillOpen) {
    try { fs.unlinkSync(STATE_FILE); } catch {}
  }
  return { stopped: !stillOpen, port: state.port, pid: state.pid };
}
