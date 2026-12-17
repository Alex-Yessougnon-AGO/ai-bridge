# Changelog

Format : [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/) · [SemVer](https://semver.org/).

## [0.1.0] — 2026-12-16

### Ajouté
- CLI `ai-bridge` zéro dépendance npm (Node ≥ 22) : `init`, `ask`, `fanout`, `inbox`, `status`,
  `providers`, `reset`, `memory`, `browser`, `doctor`, `config`, `version`, `help`.
- **Bascule automatique en cas de limite d'usage** : détection des avis de limite
  (« You've reached your limit… ») dans les réponses ChatGPT / Claude / Grok / Gemini,
  extraction de l'heure de réinitialisation, cooldown par fournisseur, et passage au
  fournisseur suivant sans rien demander.
- Moteur navigateur vendoré depuis web-autopilot (CDP pur, 0 dépendance) et rendu
  **cross-platform** (Linux, macOS, Windows) : chemins Chrome, profils, PID, password-store.
- Mémoire partagée : `LEARNINGS.md`, journal mensuel, archive des réponses, `inbox.md`.
- Tests `node --test` (32 tests) + CI GitHub Actions (Linux/macOS/Windows × Node 22/24).
- Exemples de service : systemd, launchd, Planificateur de tâches Windows.
