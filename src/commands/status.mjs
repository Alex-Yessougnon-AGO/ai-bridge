// status.mjs — status, providers, doctor, config.

import fs from 'node:fs';
import { PROVIDERS, PROVIDER_META, priorityList } from '../providers.mjs';
import { limitsSummary } from '../state.mjs';
import { browserStatus, findBinary } from '../browser/client.mjs';
import { appHome, configFile, inboxFile, learningFile, repliesDir } from '../paths.mjs';
import { listLearnings, readInbox } from '../memory.mjs';
import { print, table } from '../output.mjs';

export async function runStatus({ config, json = false, env = process.env } = {}) {
  const limits = limitsSummary({ env });
  const browser = await browserStatus();
  const summary = {
    home: appHome(env),
    configFile: configFile(env),
    configExists: fs.existsSync(configFile(env)),
    browser,
    priority: priorityList(config),
    limited: limits,
    inboxPending: readInbox(env).length,
    learnings: listLearnings(env).length,
    replies: fs.existsSync(repliesDir(env)) ? fs.readdirSync(repliesDir(env)).length : 0,
    autoFallback: Boolean(config.autoFallback),
  };
  if (json) return (print(summary, { json: true }), 0);

  const lines = [
    `ai-bridge — ${summary.home}`,
    `navigateur : ${browser.running ? `actif (:${browser.port}, ${browser.engine})` : 'inactif'}`,
    `priorité   : ${summary.priority.join(' → ')}`,
    `bascule auto : ${summary.autoFallback ? 'oui' : 'non'}`,
    `inbox      : ${summary.inboxPending} en attente | réponses : ${summary.replies} | learnings : ${summary.learnings}`,
    '',
    table(
      PROVIDERS.map((p) => [
        p,
        PROVIDER_META[p].name,
        limits[p] ? `limité jusqu'à ${new Date(limits[p].until).toLocaleString()} (${limits[p].minutesLeft} min)` : 'disponible',
      ]),
      ['clé', 'nom', 'état'],
    ),
  ];
  print(lines.join('\n'), { json: false });
  return 0;
}

export async function runProviders({ config, json = false, env = process.env } = {}) {
  const limits = limitsSummary({ env });
  const rows = PROVIDERS.map((p) => ({
    key: p,
    name: PROVIDER_META[p].name,
    priority: priorityList(config).indexOf(p),
    enabled: priorityList(config).includes(p),
    limited: Boolean(limits[p]),
    until: limits[p]?.until || null,
    minutesLeft: limits[p]?.minutesLeft || 0,
    reason: limits[p]?.reason || null,
  }));
  if (json) return (print(rows, { json: true }), 0);
  print(table(rows.map((r) => [r.key, r.name, r.enabled ? 'oui' : 'non', r.limited ? `${r.minutesLeft} min` : '—']), ['clé', 'nom', 'actif', 'limité']), { json: false });
  return 0;
}

export async function runDoctor({ config, json = false, env = process.env } = {}) {
  const nodeMajor = Number(process.versions.node.split('.')[0]);
  const checks = [];
  const add = (name, ok, detail) => checks.push({ name, ok: Boolean(ok), detail });

  add('node >= 22', nodeMajor >= 22, `v${process.versions.node}`);
  add('OS', true, `${process.platform} ${process.arch}`);
  const chrome = findBinary(config.browser?.engine || 'chrome');
  add(`navigateur (${config.browser?.engine || 'chrome'})`, Boolean(chrome), chrome || 'introuvable');
  const browser = await browserStatus();
  add('navigateur autonome', browser.running, browser.running ? `:${browser.port}` : 'inactif (démarrage automatique au 1er ask)');
  let homeWritable = false;
  try {
    fs.mkdirSync(appHome(env), { recursive: true });
    fs.accessSync(appHome(env), fs.constants.W_OK);
    homeWritable = true;
  } catch {}
  add('dossier ~/.ai-bridge inscriptible', homeWritable, appHome(env));
  add('config.json', fs.existsSync(configFile(env)), fs.existsSync(configFile(env)) ? 'présent' : 'absent → lancer `ai-bridge init`');
  add('inbox', fs.existsSync(inboxFile(env)), inboxFile(env));
  add('LEARNINGS', fs.existsSync(learningFile(env)), learningFile(env));

  if (json) return (print({ checks }, { json: true }), 0);
  print(table(checks.map((c) => [c.ok ? 'OK  ' : 'KO  ', c.name, c.detail]), ['', 'vérification', 'détail']), { json: false });
  return checks.every((c) => c.ok || c.name === 'config.json' || c.name === 'navigateur autonome') ? 0 : 1;
}

export async function runConfig({ config, json = false } = {}) {
  print(config, { json: json || true });
  return 0;
}
