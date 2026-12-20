# Relais à Claude — moteur de sous-titres

Le paquet `packages/subtitle-core` est intégré au monorepo sur la branche `codex/subtitle-core`. Le verrou pnpm a été régénéré et vérifié avec pnpm 9.15.0. Aucun fichier de apps/desktop ne change.

## Fichiers et API

- package.json, tsconfig.json, .gitignore et README.md configurent et documentent le paquet ESM strict sans dépendance d’exécution.
- src/index.ts expose toute l’API. src/types.ts définit les contrats et DEFAULT_STYLE (Arial 48 px).
- src/layout.ts segmente les mots chronologiques, compte les graphèmes avec Intl.Segmenter et équilibre les lignes. Les mots hors capacité sont fragmentés avec répartition de la durée.
- src/formats.ts produit SRT et VTT et lit le SRT. Seuls texte et temps à la milliseconde survivent au SRT. Conserver les mots et identifiants dans le projet.
- src/ass.ts convertit les couleurs et inverse l’alpha. Un événement par intervalle permet de rétablir la couleur normale pendant les pauses. Après modification du texte, réaligner les mots pour réactiver la surbrillance. Une boîte remplace le contour.
- src/edit.ts recale segments et mots. Vérifier manuellement le texte partiellement coupé si les mots ne correspondent plus.
- src/ffmpeg.ts prépare les arguments à passer sans shell. Le moteur ne lit ni n’écrit de fichier.
- src/__tests__/core.test.ts couvre les fonctions et cas limites.

## Vérification et suite

Sous Windows avec Node 24 et pnpm 11, `pnpm --filter @app/subtitle-core test` réussit (15 tests) et `pnpm --filter @app/subtitle-core build` réussit.

Ajouter @app/subtitle-core avec workspace:* à l’application et construire le paquet avant l’import. Brancher les mots Whisper en secondes, l’éditeur et les exports. Écrire le fichier ASS temporaire en UTF-8 côté application.

Tester le rendu MP4 sous Windows et macOS, y compris les chemins avec espaces et apostrophes. Le FFmpeg local de SteelSeries ne fournit ni ass ni libx264. Vérifier ces deux capacités sur la distribution prévue et valider le choix de libx264 avec la contrainte LGPL avant diffusion. Aucun export vidéo réel n’a été exécuté.
