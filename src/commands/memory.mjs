// memory.mjs — commande `memory add|list|path`.

import { addLearning, listLearnings } from '../memory.mjs';
import { learningFile } from '../paths.mjs';
import { print } from '../output.mjs';

export async function run({ args = [], json = false, env = process.env } = {}) {
  const sub = args[0] || 'list';
  if (sub === 'add') {
    const text = args.slice(1).join(' ');
    if (!text.trim()) {
      process.stderr.write('Usage: ai-bridge memory add "<texte>"\n');
      return 1;
    }
    const file = addLearning(text, { source: 'manual' }, env);
    print(json ? { ok: true, file, text } : `ajouté à ${file}`, { json });
    return 0;
  }
  if (sub === 'path') {
    print(json ? { file: learningFile(env) } : learningFile(env), { json });
    return 0;
  }
  const items = listLearnings(env);
  if (json) return (print(items, { json: true }), 0);
  print(items.length ? items.join('\n') : '(aucun learning pour le moment)', { json: false });
  return 0;
}
