// cli.mjs — point d'entrée : parsing des arguments, aide, dispatch des commandes.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from './config.mjs';
import { setQuiet } from './logger.mjs';

import * as initCmd from './commands/init.mjs';
import * as askCmd from './commands/ask.mjs';
import * as inboxCmd from './commands/inbox.mjs';
import * as statusCmd from './commands/status.mjs';
import * as memoryCmd from './commands/memory.mjs';
import * as resetCmd from './commands/reset.mjs';
import * as browserCmd from './commands/browser.mjs';
import * as navCmd from './commands/nav.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));

export const VERSION = pkg.version;

/** Parse "cmd a b --flag v --flag2=w --bool" → { cmd, args, flags }. */
export function parseArgs(argv) {
  const positionals = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--') {
      positionals.push(...argv.slice(i + 1));
      break;
    }
    if (a.startsWith('--')) {
      const eq = a.indexOf('=');
      if (eq !== -1) {
        flags[a.slice(2, eq)] = a.slice(eq + 1);
      } else {
        const key = a.slice(2);
        const next = argv[i + 1];
        if (next !== undefined && !next.startsWith('--')) {
          flags[key] = next;
          i++;
        } else {
          flags[key] = true;
        }
      }
    } else {
      positionals.push(a);
    }
  }
  return { cmd: positionals[0] || 'help', args: positionals.slice(1), flags };
}

const HELP = `ai-bridge v${VERSION} — pont IA local ↔ IA web (ChatGPT, Claude, Grok, Gemini), zéro dépendance

USAGE
  ai-bridge <commande> [options]

COMMANDES
  init                          Crée ~/.ai-bridge (config, mémoire, inbox, dossiers)
  ask [provider] "<texte>"      Pose une question. Sans provider : essaie dans l'ordre de priorité
                                et bascule AUTOMATIQUEMENT si la limite d'usage est atteinte.
  fanout --providers a,b "<t>"  Pose la même question à plusieurs IA
  inbox [--watch]               Traite les questions de ~/.ai-bridge/inbox.md (--watch = boucle)
  status                        État : navigateur, priorité, limites/cooldowns, mémoire
  providers                     Liste les fournisseurs et leur cooldown
  reset [provider|all]          Efface un cooldown (redonne la main à une IA tout de suite)
  memory add|list|path          Mémoire partagée (LEARNINGS.md)
  browser start|stop|status     Contrôle le Chrome autonome dédié
  nav <sous-commande>           Pilote le navigateur : tabs, open, read, snapshot, click, type,
                                press, eval, wait, shot
  doctor                        Vérifie l'environnement (node, chrome, config, ports)
  config                        Affiche la configuration effective
  version                       Affiche la version

OPTIONS
  --json               Sortie JSON (pour l'intégration dans un script/agent)
  --timeout <s>        Délai max par réponse (défaut : config.timeoutSec, 180 s)
  --force              Ignorer les cooldowns : redemande même à une IA en limite
  --providers a,b      Fournisseurs à essayer, dans cet ordre (ask/fanout)
  --no-save            Ne pas archiver la réponse dans replies/
  --quiet              Pas de journal sur stderr
  -h, --help           Aide (ou aide d'une commande : ai-bridge help ask)
`;

const CMD_HELP = {
  ask: `ai-bridge ask [chatgpt|claude|grok|gemini] "<question>" [--json] [--force] [--timeout s]

Sans fournisseur explicite : essaie dans l'ordre de priorité (chatgpt → claude → grok → gemini),
saute ceux en cooldown, et bascule si la réponse est un avis de limite.
Codes de sortie : 0 = réponse, 2 = toutes les IA en limite, 1 = autre échec.`,
  fanout: `ai-bridge fanout --providers chatgpt,claude "<question>" [--json] [--force]

Interroge chaque fournisseur listé, un par un (cooldown respecté).`,
  inbox: `ai-bridge inbox [--watch] [--interval 30] [--json]

Traite ~/.ai-bridge/inbox.md (une question par ligne). --watch : boucle continue.`,
  reset: `ai-bridge reset [chatgpt|claude|grok|gemini|all]

Efface les cooldowns de limite (le fournisseur redevient disponible immédiatement).`,
  nav: `ai-bridge nav <tabs|open|read|snapshot|click|type|press|eval|wait|shot> [...] [--json]

Pilote complet du navigateur autonome (aucune confirmation demandée) :
  tabs                                   liste les onglets
  open <url> [--new]                     ouvre une URL (remplace l'onglet courant, ou --new)
  read [--selector css] [--max N]        texte visible de la page (ou d'un élément)
  snapshot [--max N]                     éléments interactifs (refs @eN pour click/type)
  click <@eN|css|texte> [--tab ref]      clic souris réel
  type <@eN|css> "<texte>" [--clear] [--enter]   saisie propre
  press <Enter|Escape|Tab|...>           touche clavier
  eval "<expression JS>"                 exécute du JS dans la page
  wait --text <str> | --selector <css> [--timeout 30]
  shot <fichier.png>                     capture d'écran

Les bannières cookies / consentement sont fermées automatiquement avant chaque action.`,
  browser: `ai-bridge browser start|stop|status [--json]

Démarre/arrête/lit l'état du Chrome autonome dédié (profil séparé, port 9223+).`,
};

export function helpText(cmd) {
  if (cmd && CMD_HELP[cmd]) return CMD_HELP[cmd];
  return HELP;
}

/**
 * Exécute la CLI. @returns {Promise<number>} code de sortie
 */
export async function main(argv, { env = process.env, cwd = process.cwd() } = {}) {
  const { cmd, args, flags } = parseArgs(argv);
  const json = Boolean(flags.json);

  if (flags.quiet) setQuiet(true);
  if (cmd === 'help' || flags.help === true || cmd === '--help' || cmd === '-h') {
    console.log(helpText(cmd === 'help' ? args[0] : cmd));
    return 0;
  }
  if (cmd === 'version' || cmd === '--version' || cmd === '-v') {
    console.log(json ? JSON.stringify({ version: VERSION }) : VERSION);
    return 0;
  }

  const config = loadConfig({ env, cwd });
  const ctx = { cmd, args, flags, config, json, env };
  if (flags.timeout) {
    const n = Number(flags.timeout);
    if (Number.isFinite(n) && n > 0) config.timeoutSec = n;
  }

  switch (cmd) {
    case 'init':
      return initCmd.run(ctx);
    case 'ask':
      return askCmd.run(ctx);
    case 'fanout':
      return askCmd.runFanout(ctx);
    case 'inbox':
      return inboxCmd.run(ctx);
    case 'status':
      return statusCmd.runStatus(ctx);
    case 'providers':
      return statusCmd.runProviders(ctx);
    case 'doctor':
      return statusCmd.runDoctor(ctx);
    case 'config':
      return statusCmd.runConfig(ctx);
    case 'reset':
      return resetCmd.run(ctx);
    case 'memory':
      return memoryCmd.run(ctx);
    case 'browser':
      return browserCmd.run(ctx);
    case 'nav':
      return navCmd.run(ctx);
    default:
      process.stderr.write(`Commande inconnue : "${cmd}". Lancez "ai-bridge help".\n`);
      return 1;
  }
}
