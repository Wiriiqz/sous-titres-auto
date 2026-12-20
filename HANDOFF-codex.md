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

## Corriger les tests Whisper et réserver le contrôle FFmpeg à la production

Dans src-tauri/src/ffmpeg.rs, la configuration partagée LGPL est obligatoire uniquement en production. En développement et en test, le binaire local est accepté avec avertissement. Dans transcribe.rs, le test réel accepte les chemins relatifs et vérifie les temps globaux des mots et segments. Correction du rappel d’annulation de whisper-rs 0.16 qui interrompait l’encodage sur le modèle réel.

Sous Windows, 7 tests Rust passent et le test ignoré a été exécuté séparément avec ggml-base et 310 secondes de vidéo synthétique en français. Deux blocs vérifiés. À contrôler manuellement sur macOS et avec une phrase continue traversant la coupure de cinq minutes. Aucun binaire de développement inclus.

## M3 — Éditeur, styles et projets locaux

App.tsx, Editor.tsx, VideoPlayer.tsx, lib/project.ts et project.rs ajoutent édition des textes et temps, recherche, ajout et suppression, cinq styles, export SRT/VTT et projets .stproj. Le projet référence le fichier source local. Les corrections retirent les temps de mots devenus obsolètes. Rendu libass à la pause, approximation CSS pendant la lecture. Cette branche intègre directement subtitle-core depuis la PR commerciale et recoupe le travail de claude/m1-subtitle-core.

Tests Windows réussis, 16 moteur, 7 Rust et 2 Node. Compilation, audit et production réelle d’une image ASS transparente vérifiés. À vérifier manuellement, la réouverture sur les deux OS, les substitutions de polices et la fluidité sur PC modeste.

## M4 — Export MP4 local avec progression et annulation

App.tsx, src-tauri/src/export.rs et lib.rs ajoutent une boîte de destination native, un rendu ASS sans filigrane, Media Foundation sur Windows et VideoToolbox sur macOS. La piste audio AAC est facultative. Le résultat temporaire remplace la destination seulement après réussite. La source est protégée.

Tests Windows réussis, 9 tests Rust avec export réel du clip synthétique de 310 s, 16 moteur, 2 Node, compilation et licences. À vérifier manuellement, annulation en cours sur disque lent, compatibilité VideoToolbox et synchronisation sur supports variés.

## M5 — Montage non destructif et formats vidéo

Timeline.tsx, lib/timeline.ts, App.tsx, VideoPlayer.tsx, lib/project.ts et export.rs ajoutent une timeline, deux bornes, conservation ou suppression de la plage, annulation et recadrage centré original, 9:16, 16:9 ou carré. Les segments et les mots sont recalés, les plages sont enregistrées dans le projet. Historique limité aux 20 dernières coupes, réinitialisé par une édition de texte. Maximum 100 plages.

Tests réussis, 16 moteur, 4 Node, 9 Rust, licences et compilation. Avec et sans piste audio, les plages 0–3 et 301–304 ont produit un MP4 carré de six secondes sur Windows. Vérifier sur Mac, sur des vidéos à cadence variable, et écouter la jonction des coupes. Le lecteur natif conserve sa barre source, la timeline affiche les temps montés.

## M6 — Installateurs Windows et macOS avec FFmpeg partagé

Le workflow .github/workflows/installers.yml et scripts/build-media.sh préparent des installateurs de test NSIS Windows x64 et DMG Mac Apple Silicon. Sources officielles de FFmpeg 8.1.4 avec SHA-256 épinglé, bibliothèques dynamiques, réseau FFmpeg désactivé et encodeurs natifs. Icône originale dans apps/desktop/app-icon.svg, déclinaisons Tauri et README utilisateur. Les artefacts restent dans Actions.

Contrôles préalables, configuration YAML, archive et icône vérifiées. Vérifier les résultats des deux jobs d’empaquetage avant diffusion. À tester sur machines vierges, installation, lecture et export sans réseau. Aucun certificat public fourni. Avant publication commerciale, valider notices natives, droits H.264, signature de code, notarisation et configuration de signature des mises à jour.

La compilation Windows de FFmpeg 8.1.4 nécessite explicitement D3D11VA avec Media Foundation quand la détection automatique est désactivée. Les tests de licences et de compilation de l’interface sont verts sur les cinq PR.

La cible de compilation Mac est passée de 10.13 à 11.0 pour les API C++ de Whisper sur Apple Silicon. Les tests de compatibilité sur les anciennes versions de macOS restent nécessaires, les bibliothèques Homebrew peuvent exiger une version plus récente.

Sur Mac, les neuf tests Rust passent. Le module Metal de Whisper emploie la fonction de disponibilité d’API de Clang. build.rs localise son archive via xcrun et la lie explicitement sur macOS pour la compilation finale.
