# Limites d'usage & bascule automatique

## Ce qui est détecté

`src/limits.mjs` classe les réponses en trois cas :

| cas | exemples de texte | effet |
|---|---|---|
| `limit` | « You've reached your limit for GPT-5 », « Your limit resets in 2 hours », « Try again in 45 minutes », « limit resets at 3:15 PM », « You've used all your messages » | cooldown (60 min par défaut) |
| `transient` | « at capacity », « high demand », « server overloaded », « something went wrong » | cooldown court (5 min par défaut) |
| rien | réponse normale | réponse retenue |

Deux familles de motifs :
- **forts** (toujours valables) : « you('ve) reached/hit … limit », « limit will reset »,
  « limit reached », « upgrade to continue », « you've used all »…
- **faibles** (valables seulement si le texte est court ≤ 200 caractères **et** s'adresse à
  l'utilisateur : présence de `you/your/reached/reset/try again/upgrade/until/tomorrow`).
  Cela évite qu'une réponse normale parlant de « rate limit » soit prise pour une limite.

## Heure de réinitialisation

`parseReset()` lit : `in 2 hours`, `in 45 minutes`, `in an hour`, `after 3h`,
`resets at 3:15 PM`, `reset at 15:30`, `at 5 PM`, `tomorrow`.
- Heure sans AM/PM → interprétée telle quelle, reportée au lendemain si déjà passée.
- Aucune heure lisible → `maintenant + cooldownMinutes.limit` (60 min par défaut).

## Cooldown

- Fichier : `~/.ai-bridge/state/limits.json`
- Entrée : `{ resetAt, since, kind, reason, hits }`
- `isCoolingDown()` saute le fournisseur **sans lui envoyer la question** ; `hits` s'incrémente
  à chaque nouvelle limite détectée.
- `limitsSummary()` purge les entrées expirées.

## Boucle complète

1. `chatgpt` renvoie « You've reached your limit. Resets in 2 hours » →
   cooldown jusqu'à T+2 h, on passe à `claude`.
2. `claude` répond → résultat `provider: claude`, `tried: [chatgpt(limited), claude(ok)]`.
3. Question suivante → `chatgpt` est sauté (`skipped`, aucune question envoyée) → `claude`.
4. Après T+2 h → `chatgpt` redevient prioritaire automatiquement.

## Reprendre la main

```bash
ai-bridge ask chatgpt "…" --force   # forcer malgré le cooldown
ai-bridge reset chatgpt             # effacer le cooldown d'une IA
ai-bridge reset all                 # tout effacer
ai-bridge providers                 # voir qui est limité et pour combien de temps
```

## Réglages

```json
{ "cooldownMinutes": { "limit": 60, "transient": 5 }, "autoFallback": true }
```
`autoFallback: false` n'essaie que le premier fournisseur de la priorité.
