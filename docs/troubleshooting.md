# Dépannage

| symptôme | cause probable | solution |
|---|---|---|
| `Aucun navigateur autonome actif` | Chrome pas lancé | `ai-bridge browser start` (ou laisser `ask` le démarrer) |
| `demande une connexion` | session expirée dans le profil dédié | ouvrir la fenêtre et se reconnecter une fois |
| `champ de saisie introuvable` | l'IA a changé son DOM | mettre à jour les sélecteurs dans `src/browser/ai-adapters.mjs` |
| `contrôle anti-bot / Cloudflare` | challenge ponctuel | le résoudre une fois dans la fenêtre |
| `timeout` | réponse très lente | `--timeout 300` |
| tout `all_limited` | toutes les IA en cooldown | `ai-bridge reset all` ou `--force` |
| `chrome_consent_gated` | Chrome ≥ 144 exige un clic par connexion | utiliser Chrome normal ou désactiver `chrome://inspect/#remote-debugging` |
| réponse tronquée | stabilité trop courte | augmenter `replyStabilityMs` |

Journal : `~/.ai-bridge/logs/bridge.log`. Diagnostic : `ai-bridge doctor`.
Debug : `AI_BRIDGE_DEBUG=1 ai-bridge ask …`.
