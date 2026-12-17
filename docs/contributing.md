# Contribuer

```bash
git clone https://github.com/Alex-Yessougnon-AGO/ai-bridge.git
cd ai-bridge
node --test          # doit passer (32 tests)
node bin/ai-bridge.mjs doctor
```

## Règles
- **Zéro dépendance npm** (node: builtins seulement), Node ≥ 22.
- Un module = une responsabilité ; une commande = un fichier dans `src/commands/`.
- Toute logique nouvelle = un test dans `test/` (`node:test`, sans navigateur).
- Le résultat va sur **stdout** (`--json`), le journal sur **stderr**.
- Messages et aide en français, identifiants/API en anglais.
- Commits conventionnels : `feat:`, `fix:`, `docs:`, `test:`, `chore:`.

## Ajouter un fournisseur IA
1. `src/providers.mjs` : ajouter la clé à `PROVIDERS` et `PROVIDER_META`.
2. `src/browser/ai-adapters.mjs` : bloc `AI_PROVIDERS.<clé>` (URL, sélecteurs entrée/envoi/arrêt/réponse).
3. `src/limits.mjs` : ajouter les motifs de limite observés.
4. `test/limits.test.mjs` : un cas de détection.

## Publier une version
1. Mettre à jour `CHANGELOG.md` et `package.json.version`.
2. `git tag vX.Y.Z && git push --tags`.
3. `npm publish` (si le nom est disponible).
