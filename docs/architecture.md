# Architecture

```
bin/ai-bridge.mjs          point d'entrée (shebang node)
src/cli.mjs                parsing des arguments, aide, dispatch
src/config.mjs             défauts + ~/.ai-bridge/config.json + ./ai-bridge.config.json + env
src/providers.mjs          liste/alias/priorité des fournisseurs
src/limits.mjs             détection d'un avis de limite + extraction de l'heure de reset
src/state.mjs              cooldowns (state/limits.json) et état navigateur
src/ask.mjs                cœur : essai → limite → bascule automatique
src/memory.mjs             LEARNINGS, journal, archive des réponses, inbox
src/logger.mjs             journal fichier + stderr
src/paths.mjs              chemins cross-platform (profils, binaires, PID)
src/browser/               moteur navigateur vendoré (web-autopilot)
  cdp.mjs                  client Chrome DevTools Protocol (WebSocket natif Node)
  ai-adapters.mjs          un adaptateur par IA (sélecteurs DOM, envoi, attente de fin)
  browser-manager.mjs      démarrage/arrêt/état du Chrome dédié
  client.mjs               façade : ensurePort / askProvider / browserStatus
src/commands/*.mjs         une commande = un module (init, ask, inbox, status, memory, reset, browser)
```

## Flux d'une question

```
ai-bridge ask "…"
  └─ cli → commands/ask → askWithFallback()
        ├─ fournisseur en cooldown ?  → sauté (aucune question envoyée)
        ├─ ensurePort()               → port CDP actif (démarre Chrome si besoin)
        ├─ askProvider()              → onglet IA, saisie, envoi, attente fin de réponse
        ├─ detectLimit(reply)         → avis de limite ?
        │     └─ oui → markLimited()  → cooldown + heure de reset → fournisseur suivant
        ├─ saveReply()                → replies/AAAA-MM-JJ-HHMM-<provider>.md
        └─ résultat (JSON ou texte) + code de sortie
```

## Choix techniques

- **Zéro dépendance npm** : Node ≥ 22 fournit `fetch` et `WebSocket` → CDP direct.
- **Navigateur réel, profil dédié** : cookies des IA conservés entre les exécutions ; aucun
  conflit avec le Chrome personnel (port 9223+ au lieu de 9222).
- **Détection de fin de réponse par observation** (nombre de messages + texte stable), pas
  de `sleep` fixe.
- **Modules purs testables** : `limits`, `state`, `config`, `paths` n'ont pas besoin de navigateur ;
  `askWithFallback` accepte `askFn`/`ensurePortFn` injectables.
- **Résultat sur stdout, journal sur stderr** : `--json` est exploitable par un agent/CI.
