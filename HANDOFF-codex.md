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

## Diagnostic local des arrêts inattendus — codex/diagnostic

Au démarrage, Tauri ouvre app_log_dir et écrit dans application.log. Quatre archives numérotées complètent le fichier courant, chacun limité à 1 000 000 octets. Les lignes datées en secondes Unix identifient la version, le système, le processeur, FFmpeg et les étapes de transcription et d’export. Le journal conserve le nom des vidéos sans leur dossier. Les chemins personnalisés de FFmpeg sont masqués. Les erreurs sont classées sans recopier de texte reconnu ni de sortie brute. Aucun envoi automatique.

Une panique Rust écrit le message statique sûr, son emplacement et une trace filtrée. Les messages dynamiques sont masqués par précaution. Un arrêt natif brutal peut empêcher toute trace. Un fichier .session-<pid>.pending verrouillé jusqu’à la fermeture normale permet alors de signaler l’interruption au démarrage suivant, même si le processus a été tué. Une coupure de courant peut produire la même alerte. Les instances encore ouvertes sont ignorées.

Sous Windows x64, le bouton Générer et la commande Rust vérifient AVX2 avant transcription. La compilation de Whisper relève de la PR n° 7. Le workflow des installateurs reste inchangé. Les verrous standard nécessitent Rust 1.89 ou supérieur.

Tests locaux réussis sous Windows avec 17 tests Rust dont rotation, lecture des 50 dernières lignes, confidentialité, sessions concurrentes, panique et sortie brutale en sous-processus. Le test séparé avec ggml-base a détecté le français à 0 et 300 secondes. Compilation de l’interface, 16 tests du moteur, 4 tests Node et audit des licences réussis.

À vérifier sur machine réelle avec l’application installée
- Sur Windows x64 sans AVX2, vérifier le message et le bouton désactivé.
- Interrompre le processus pendant une transcription de test puis relancer. Ouvrir le dossier des journaux depuis l’alerte, quitter normalement et vérifier que l’alerte ne revient plus.
- Dans « À propos », copier le diagnostic sous Windows et macOS. Vérifier la configuration et les 50 dernières lignes, sans dossier vidéo ni texte de sous-titres. Le nom de fichier peut être sensible, relire avant partage.

### PR n° 8 — Stabilité des verrous du journal

Le journal et le témoin de session libèrent explicitement leur verrou avec File::unlock avant la fermeture du descripteur. Sous Unix, une copie héritée entre fork et exec pouvait prolonger le verrou après la fermeture du descripteur d’origine. La suppression du témoin reste réservée à la fermeture normale ou au traitement d’une session interrompue au démarrage.

Le test d’origine reste actif et inchangé. Le nouveau test duplicated_descriptors_do_not_prolong_locks conserve les deux copies ouvertes avec try_clone et vérifie que le journal et le témoin peuvent être repris. Aucun délai ajouté, aucune sérialisation des tests.

**20 exécutions consécutives de `cargo test --lib` réussies** dans apps/desktop/src-tauri, sous Windows x64, avec le parallélisme par défaut et l’export réel FFmpeg activé. Chaque passage compte 18 réussites et 0 échec, soit 360 réussites. Seul end_to_end_real_model reste ignoré par défaut comme auparavant. Les deux tests de régression sont passés 20 fois chacun. Le scénario fork/exec natif reste à confirmer sous Unix.
