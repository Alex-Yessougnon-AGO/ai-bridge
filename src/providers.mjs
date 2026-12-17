// providers.mjs — fournisseurs IA web supportés, alias et ordre de priorité.

export const PROVIDERS = ['chatgpt', 'claude', 'grok', 'gemini'];

export const PROVIDER_META = {
  chatgpt: { name: 'ChatGPT', url: 'https://chatgpt.com/', env: 'CHATGPT' },
  claude: { name: 'Claude', url: 'https://claude.ai/new', env: 'CLAUDE' },
  grok: { name: 'Grok', url: 'https://grok.com/', env: 'GROK' },
  gemini: { name: 'Gemini', url: 'https://gemini.google.com/app', env: 'GEMINI' },
};

const ALIASES = {
  gpt: 'chatgpt',
  openai: 'chatgpt',
  'chatgpt.com': 'chatgpt',
  'claude.ai': 'claude',
  anthropic: 'claude',
  'grok.com': 'grok',
  xai: 'grok',
  'gemini.google.com': 'gemini',
  google: 'gemini',
};

/** Normalise un nom/alias de fournisseur. Lève une erreur si inconnu. */
export function normalizeProvider(name) {
  const key = String(name || '').toLowerCase().trim();
  const resolved = ALIASES[key] || key;
  if (!PROVIDERS.includes(resolved)) {
    throw new Error(`Fournisseur IA inconnu: "${name}". Supportés : ${PROVIDERS.join(', ')}`);
  }
  return resolved;
}

/** Liste des fournisseurs dans l'ordre de priorité du config (en retirant les désactivés). */
export function priorityList(config) {
  const disabled = new Set((config?.disabled || []).map((p) => String(p).toLowerCase()));
  const order = (config?.priority?.length ? config.priority : PROVIDERS)
    .map((p) => (PROVIDERS.includes(p) ? p : ALIASES[p] || p))
    .filter((p) => PROVIDERS.includes(p) && !disabled.has(p));
  return order;
}
