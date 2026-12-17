// reset.mjs — efface un cooldown de limite (redonne la main à une IA tout de suite).

import { clearLimit, limitsSummary } from '../state.mjs';
import { PROVIDERS, normalizeProvider } from '../providers.mjs';
import { print } from '../output.mjs';

export async function run({ args = [], json = false, env = process.env } = {}) {
  const target = args[0] ? (args[0] === 'all' ? 'all' : normalizeProvider(args[0])) : 'all';
  const before = limitsSummary({ env });
  clearLimit(target, env);
  const after = limitsSummary({ env });
  if (json) return (print({ cleared: target, before, after }, { json: true }), 0);
  print(target === 'all' ? 'cooldowns effacés (toutes les IA sont redevenues disponibles)' : `cooldown effacé pour ${target}`, { json: false });
  return 0;
}
