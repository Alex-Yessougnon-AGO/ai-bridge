# Cross-platform

Tout le code est en JavaScript ESM standard + `node:` builtins (aucun module natif).

| élément | Linux | macOS | Windows |
|---|---|---|---|
| binaire Chrome | `/opt/google/chrome/chrome`, `/usr/bin/google-chrome*` | `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome` | `%ProgramFiles%\Google\Chrome\Application\chrome.exe` (+ x86, LocalAppData) |
| binaire Chromium | `/usr/bin/chromium*`, snap, flatpak | `/Applications/Chromium.app/...` | `%ProgramFiles%\Chromium\Application\chrome.exe` |
| profil dédié | `~/.config/google-chrome-agent` | `~/Library/Application Support/google-chrome-agent` | `%LOCALAPPDATA%\google-chrome-agent` |
| PID du navigateur | `/proc/<pid>/cmdline` | `ps -ax -o pid=,command=` | PowerShell `Get-CimInstance Win32_Process` |
| `--password-store` | `gnome-libsecret` si keyring, sinon `basic` | non passé (trousseau macOS) | non passé (DPAPI) |
| service en fond | systemd | launchd | Planificateur de tâches |

Réglage de `--password-store` : `src/browser/browser-manager.mjs` (`detectPasswordStore`).

## Services d'arrière-plan

```bash
# Linux
cp examples/systemd/ai-bridge-inbox.* ~/.config/systemd/user/
systemctl --user enable --now ai-bridge-inbox.timer

# macOS
cp examples/launchd/com.ai-bridge.inbox.plist ~/Library/LaunchAgents/
launchctl load ~/Library/LaunchAgents/com.ai-bridge.inbox.plist

# Windows : importer examples/windows/ai-bridge-inbox.xml (Planificateur de tâches)
```

Sur Windows, le fichier de chemin de chrome utilise `%ProgramFiles%` ; aucune variable à définir.
