# Configuration

Ordre de priorité de lecture (le dernier gagne) :

1. défauts internes (`src/config.mjs`)
2. `~/.ai-bridge/config.json`
3. `./ai-bridge.config.json` (par projet, optionnel)
4. variables d'environnement

## Clés

| clé | défaut | rôle |
|---|---|---|
| `priority` | `["chatgpt","claude","grok","gemini"]` | ordre d'essai (ChatGPT prioritaire) |
| `timeoutSec` | `180` | attente max par réponse |
| `cooldownMinutes.limit` | `60` | cooldown quand une limite est annoncée sans heure |
| `cooldownMinutes.transient` | `5` | cooldown sur « serveur surchargé » |
| `autoFallback` | `true` | passer au fournisseur suivant |
| `saveReplies` | `true` | archiver les réponses dans `replies/` |
| `disabled` | `[]` | fournisseurs à ignorer complètement |
| `browser.engine` | `chrome` | `chrome` ou `chromium` |
| `browser.port` | `0` | 0 = scan automatique 9223→9230 |
| `browser.headless` | `false` | lancer Chrome sans fenêtre |
| `browser.startTimeoutSec` | `90` | attente max du endpoint CDP au démarrage (un profil qui restaure ses onglets peut être lent) |
| `tabReadySec` | `30` | attente max que l'onglet de l'IA soit prêt (champ de saisie visible) |
| `replyStabilityMs` | `2600` | stabilité de texte avant de conclure à la fin |
| `pollMs` | `600` | fréquence d'observation |

## Variables d'environnement

| variable | effet |
|---|---|
| `AI_BRIDGE_HOME` | change le dossier racine (défaut `~/.ai-bridge`) |
| `AI_BRIDGE_PRIORITY` | `claude,chatgpt` |
| `AI_BRIDGE_TIMEOUT` | secondes |
| `AI_BRIDGE_NO_FALLBACK` | `1` = ne pas basculer |
| `AI_BRIDGE_DEBUG` | `1` = pile d'erreur sur stderr |

## Fichiers

```
~/.ai-bridge/
├─ config.json
├─ inbox.md                 questions à traiter (une par ligne)
├─ memory/LEARNINGS.md      mémoire partagée
├─ memory/AAAA-MM.md        journal mensuel
├─ replies/                 réponses archivées
├─ logs/bridge.log
└─ state/{browser.json,limits.json}
```
