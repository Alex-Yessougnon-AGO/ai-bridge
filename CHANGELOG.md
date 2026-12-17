# Changelog

Format : [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/) · [SemVer](https://semver.org/).

## [0.2.2] — 2026-12-17

### Corrigé
- Attente de l'onglet avant envoi (`tabReadySec`, 30 s) : gère les SPA lentes et les
  redirections/challenges Cloudflare transitoires, et tolère les navigations pendant l'inspection.
- Message explicite quand une page est en challenge Cloudflare (`__cf_chl`).

## [0.2.1] — 2026-12-17

### Corrigé
- Démarrage Chrome : délai CDP réglable (`browser.startTimeoutSec`, 90 s par défaut) au lieu de 60 s fixes.
- Nettoyage automatique des verrous de profil périmés (`SingletonLock` d'un Chrome tué brutalement).

## [0.2.0] — 2026-12-17

### Ajouté
- `ai-bridge nav` : pilotage complet du navigateur (tabs, open, read, snapshot, click, type,
  press, eval, wait, shot) — avec refs `@eN`, sélecteur CSS ou texte, `--json`, `--tab`.
- `src/browser/autonomy.mjs` : fermeture automatique des bannières cookies / consentement
  (`COOKIE_SELECTORS`, `dismissOverlays`) avant chaque écriture à une IA et après `nav open`.
- Flags Chrome « autonomie » : `--no-first-run`, `--disable-search-engine-choice-screen`,
  `--hide-crash-restore-bubble`, `--disable-session-crashed-bubble`, `--noerrdialogs`,
  `--disable-popup-blocking`, `--disable-translate`, `--disable-component-update`,
  `--remote-allow-origins=*`, etc.
- `docs/autonomy.md`.

### Corrigé
- `browser stop` ferme réellement Chrome (attente 5 s → SIGTERM → SIGKILL, port libéré).
- Un onglet/dialog bloqué est fermé avant chaque action.
- Chemins de tests agnostiques OS (Windows/macOS/Linux).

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
