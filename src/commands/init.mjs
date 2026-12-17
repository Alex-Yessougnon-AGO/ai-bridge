// init.mjs — crée l'arborescence ~/.ai-bridge et la config par défaut.

import fs from 'node:fs';
import { configFile } from '../paths.mjs';
import { DEFAULT_CONFIG } from '../config.mjs';
import { ensureHome } from '../memory.mjs';
import { print } from '../output.mjs';

export async function run({ json = false, env = process.env } = {}) {
  ensureHome(env);
  const cf = configFile(env);
  const created = !fs.existsSync(cf);
  if (created) fs.writeFileSync(cf, `${JSON.stringify(DEFAULT_CONFIG, null, 2)}\n`);

  const summary = {
    ok: true,
    home: cf.replace(/[\\/]config\.json$/, ''),
    configCreated: created,
    files: ['config.json', 'inbox.md', 'memory/LEARNINGS.md', 'replies/', 'logs/', 'state/'],
    next: [
      'web-autopilot start   (ou: ai-bridge browser start) — puis se connecter une seule fois aux IA web',
      'ai-bridge doctor      pour vérifier',
      'ai-bridge ask "..."   pour poser une question',
      'ai-bridge inbox       pour traiter les questions déposées dans inbox.md',
    ],
  };
  print(json ? summary : [
    `ai-bridge : ${summary.home} prêt.`,
    `config.json ${created ? 'créé' : 'déjà présent'}.`,
    '',
    'Étapes suivantes :',
    ...summary.next.map((s) => `  - ${s}`),
  ].join('\n'), { json });
  return 0;
}
