# ai-bridge

**Pont entre votre IA locale (agent/CLI) et les IA web — ChatGPT, Claude, Grok, Gemini.**
CLI zéro dépendance, cross-platform, avec **bascule automatique quand une IA atteint sa limite d'usage**.

[![CI](https://github.com/Alex-Yessougnon-AGO/ai-bridge/actions/workflows/ci.yml/badge.svg)](https://github.com/Alex-Yessougnon-AGO/ai-bridge/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![node](https://img.shields.io/badge/node-%3E%3D22-339933.svg)](package.json)

---

## Pourquoi

Vous utilisez ChatGPT / Claude / Grok / Gemini dans leur interface web (pas d'API, pas de clé).
Le quota du jour est atteint → vous attendez, ou vous changez d'IA à la main, à chaque question.

`ai-bridge` :
1. envoie la question dans votre navigateur (Chrome dédié, profil séparé, aucune action manuelle) ;
2. lit la réponse complète (fin de streaming détectée sans `sleep` aveugle) ;
3. **comprend que la réponse est en réalité un avis de limite**, note l'heure de reset, et
   **passe tout seul à l'IA suivante** ;
4. ne redemande plus à une IA dont la limite est atteinte — sauf si vous le demandez (`--force`).

## Installation

```bash
# essai direct, sans rien installer
npx ai-bridge --help            # (publication npm à venir)
# ou
git clone https://github.com/Alex-Yessougnon-AGO/ai-bridge.git
cd ai-bridge && npm link        # rend la commande `ai-bridge` disponible partout
```

Prérequis : **Node ≥ 22** et **Google Chrome** (ou Chromium). Aucune dépendance npm.

## Démarrage en 4 commandes

```bash
ai-bridge init                        # ~/.ai-bridge (config, mémoire, inbox)
ai-bridge browser start               # Chrome dédié (profil séparé)
#   → dans la fenêtre qui s'ouvre, connectez-vous UNE FOIS à chatgpt.com (et aux autres IA que vous voulez)
ai-bridge doctor                      # vérifie tout
ai-bridge ask "Résume-moi ce fichier" # ChatGPT → Claude → Grok → Gemini si limite
```

## Commandes

| Commande | Rôle |
|---|---|
| `ai-bridge init` | crée `~/.ai-bridge` (config, mémoire, inbox) |
| `ai-bridge ask [provider] "<texte>"` | pose une question ; sans provider → ordre de priorité + bascule auto |
| `ai-bridge fanout --providers chatgpt,claude "<texte>"` | même question à plusieurs IA |
| `ai-bridge inbox [--watch]` | traite `~/.ai-bridge/inbox.md` (une question par ligne) |
| `ai-bridge status` | navigateur, priorité, cooldowns, mémoire |
| `ai-bridge providers` | fournisseurs + état de limite |
| `ai-bridge reset [provider\|all]` | efface un cooldown (redonne la main tout de suite) |
| `ai-bridge memory add\|list\|path` | mémoire partagée (`LEARNINGS.md`) |
| `ai-bridge browser start\|stop\|status` | navigateur autonome dédié |
| `ai-bridge nav <tabs\|open\|read\|snapshot\|click\|type\|press\|eval\|wait\|shot>` | pilotage complet du navigateur, sans confirmation |
| `ai-bridge doctor` | diagnostic de l'environnement |
| `ai-bridge config` | configuration effective |
| `ai-bridge help [commande]` | aide, y compris par commande |

Options communes : `--json`, `--timeout <s>`, `--force`, `--providers a,b`, `--no-save`, `--quiet`.

**Codes de sortie** : `0` réponse obtenue · `2` toutes les IA en limite · `1` autre échec.

## La bascule automatique (le cœur)

```
ai-bridge ask "explique WebRTC"
  … chatgpt
  chatgpt : limite atteinte (reset 2026-12-17T02:00:00Z) → bascule
  … claude
  → réponse de Claude
```

- Détection : « You've reached your limit… », « Your limit resets in 2 hours »,
  « Try again in 45 minutes », « limit resets at 3:15 PM », « at capacity », etc.
  Voir [`src/limits.mjs`](src/limits.mjs) et [docs/limits-and-fallback.md](docs/limits-and-fallback.md).
- Cooldown par IA dans `~/.ai-bridge/state/limits.json` (60 min par défaut pour une limite,
  5 min pour un « serveur surchargé » — réglable).
- Une IA en cooldown est **sautée sans lui poser de question**. Pour forcer :
  `ai-bridge ask chatgpt "..." --force` ou `ai-bridge reset chatgpt`.
- Toutes les IA en limite → code de sortie `2` et message clair (aucune boucle infinie).

## Configuration

`~/.ai-bridge/config.json` (créé par `init`), ou `./ai-bridge.config.json` (par projet),
ou variables d'environnement :

```json
{
  "priority": ["chatgpt", "claude", "grok", "gemini"],
  "timeoutSec": 180,
  "cooldownMinutes": { "limit": 60, "transient": 5 },
  "autoFallback": true,
  "saveReplies": true,
  "disabled": [],
  "browser": { "engine": "chrome", "port": 0, "headless": false },
  "replyStabilityMs": 2600,
  "pollMs": 600
}
```

Variables : `AI_BRIDGE_HOME`, `AI_BRIDGE_PRIORITY="claude,chatgpt"`, `AI_BRIDGE_TIMEOUT`,
`AI_BRIDGE_NO_FALLBACK=1`. Détails : [docs/config.md](docs/config.md).

## Autonomie : zéro confirmation dans le navigateur

- **Aucune boîte de dialogue** : Chrome est lancé avec `--no-first-run`, `--disable-search-engine-choice-screen`,
  `--hide-crash-restore-bubble`, `--noerrdialogs`, `--disable-popup-blocking`…
- **Bannières cookies fermées toutes seules** avant chaque action (`dismissOverlays`).
- **Dialogs JavaScript acceptés automatiquement** (`Page.handleJavaScriptDialog`).
- **Pilotage complet** : `nav open / read / snapshot / click / type / press / eval / wait / shot`.
- La seule chose à faire une fois : se connecter aux IA web dans la fenêtre dédiée (le profil garde la session).

Détails : [docs/autonomy.md](docs/autonomy.md).

## Cross-platform

| | Linux | macOS | Windows |
|---|---|---|---|
| Chrome / Chromium | ✅ chemins usuels | ✅ `/Applications/…` | ✅ Program Files / LocalAppData |
| Profil dédié | `~/.config/google-chrome-agent` | `~/Library/Application Support/google-chrome-agent` | `%LOCALAPPDATA%\google-chrome-agent` |
| État / mémoire | `~/.ai-bridge` | `~/.ai-bridge` | `%USERPROFILE%\.ai-bridge` |
| Service en fond | systemd (`examples/systemd`) | launchd (`examples/launchd`) | Planificateur (`examples/windows`) |

## Documentation

- [Architecture](docs/architecture.md) — modules, flux, choix techniques
- [Limites & bascule](docs/limits-and-fallback.md) — heuristiques, reset, cooldown
- [Configuration](docs/config.md)
- [Autonomie navigateur](docs/autonomy.md) — flags, cookies, dialogs, `nav`
- [Cross-platform](docs/cross-platform.md)
- [Dépannage](docs/troubleshooting.md)
- [Contribuer](docs/contributing.md)

## Développement

```bash
node --test          # 36 tests, aucun mock de navigateur requis
node bin/ai-bridge.mjs help
```

## Licence

[MIT](LICENSE) © 2026 Alex AGO
