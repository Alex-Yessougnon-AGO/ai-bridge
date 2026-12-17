# Autonomie complète du navigateur

Objectif : **aucune confirmation humaine** — ni popup Chrome, ni bannière cookies, ni
boîte de dialogue JS, ni fenêtre de restauration.

## 1. Ce qui est neutralisé au lancement

`startBrowser()` passe un jeu de flags « autonomie » :

| blocage évité | flag |
|---|---|
| écran de bienvenue / premier lancement | `--no-first-run --no-default-browser-check` |
| choix du moteur de recherche | `--disable-search-engine-choice-screen` |
| bulle « Chrome n'a pas été fermé correctement » | `--hide-crash-restore-bubble --disable-session-crashed-bubble` |
| boîtes de dialogue système | `--noerrdialogs` |
| popups des sites | `--disable-popup-blocking` |
| traduction automatique | `--disable-translate` |
| mises à jour de composants en fond | `--disable-component-update` |
| son coupé / throttling d'onglet | `--autoplay-policy=no-user-gesture-required`, `--disable-background-timer-throttling`, `--disable-renderer-backgrounding` |
| WebSocket CDP depuis un client | `--remote-allow-origins=*` |
| restauration de mot de passe | `--password-store=basic` si aucun keyring (Linux) |

## 2. Bannières de cookies / consentement

`src/browser/autonomy.mjs` → `dismissOverlays(cdp)` est appelé :
- dans `ask` (avant d'écrire à une IA),
- dans `nav open` (après chargement),
- dans `nav snapshot`.

Il clique :
- les identifiants connus : `#onetrust-accept-btn-handler`, `#accept-recommended-btn-handler`,
  `#truste-consent-button`, `#CybotCookiebotDialogBodyLevelButtonLevelOptinAllowAll`, etc.
- à défaut, un bouton de libellé `Accept all`, `Tout accepter`, `Accepter`, `I agree`, `Got it`…
  **à condition** que son conteneur (6 niveaux max) contienne `cookie|consent|gdpr|onetrust|privac`.

Jamais bloquant : toute erreur est avalée (`try/catch`).

## 3. Boîtes de dialogue JavaScript

`cdp.mjs` (`CdpClient`, option `autoDismissDialogs: true` par défaut) écoute
`Page.javascriptDialogOpening` et répond `Page.handleJavaScriptDialog { accept: true }`.
Un dialog déjà bloqué est fermé au démarrage de chaque `withPage()`.

## 4. Pilotage complet par l'agent

`ai-bridge nav` expose tout ce qu'il faut pour qu'une IA pilote seule, y compris *lire*
l'écran au lieu de demander à l'humain :

```bash
ai-bridge nav tabs                          # onglets ouverts
ai-bridge nav open https://site.tld         # naviguer (ou --new)
ai-bridge nav read --max 4000               # texte visible
ai-bridge nav snapshot                      # éléments interactifs (refs @eN)
ai-bridge nav click @e3                     # clic souris réel (ou css / texte)
ai-bridge nav type @e2 "ma recherche" --enter
ai-bridge nav press Escape
ai-bridge nav eval "document.title"
ai-bridge nav wait --text "Résultat" --timeout 30
ai-bridge nav shot /tmp/page.png
```

Tout accepte `--json`, `--tab <ref>` (id, index ou mot du titre/URL).

## 4 bis. Attente de l'onglet avant envoi

`waitForTabReady()` (dans `src/browser/client.mjs`) interroge l'onglet toutes les 500 ms pendant
`tabReadySec` (30 s par défaut) jusqu'à ce que le champ de saisie soit visible. Les navigations
ou rechargements en cours (SPA, Cloudflare « Un instant… ») sont tolérés : l'inspection est
relancée sans échouer.

## 5. Ce qui exige encore une action humaine (une seule fois)

- **Connexion** aux IA web (cookie de session) : à faire une fois dans la fenêtre ;
  ensuite le profil `google-chrome-agent` la garde.
- **CAPTCHA / Cloudflare** ponctuel : détecté (`status: challenge`) et signalé, jamais contourné.
- **Chrome ≥ 144 avec `chrome://inspect/#remote-debugging` activé** : chaque connexion CDP
  demande un clic « Autoriser ». Le simple `--remote-debugging-port` ne le déclenche pas.

## 6. Vérifier

```bash
ai-bridge doctor         # node, chrome, navigateur, config
ai-bridge nav open example.com && ai-bridge nav read --max 100
ai-bridge browser stop   # doit rendre stopped: true
```
