# Préparation de la distribution

## Licences

Utiliser Node 24, pnpm 9.15.0 et Rust stable. Après un changement des verrous, lancer `node scripts/licenses.mjs --write`, contrôler le diff puis `pnpm licenses:check`. Le script de développement lit les métadonnées Cargo et le verrou pnpm, y compris les modules optionnels des autres plateformes. Il interroge le registre npm pour les modules absents du poste. L'application lit uniquement l'inventaire embarqué.

La CI refuse GPL et AGPL, les licences inconnues et la LGPL sans alternative permissive. Pour r-efi, retenir MIT. Les seules exceptions MPL-2.0 sont les crates cssparser, cssparser-macros, dtoa-short, selectors et option-ext. Conserver leurs notices et rendre les sources exactes accessibles. Les adresses de téléchargement des versions originales figurent dans À propos avec la MPL. En cas de modification, publier aussi les sources modifiées et adapter ces adresses. Voir la [FAQ Mozilla](https://www.mozilla.org/en-US/MPL/2.0/FAQ/).

Vite 7 assure la compilation JSX avec esbuild. Lightning CSS est exclu. Le contrôle des métadonnées ne remplace pas l'audit des composants natifs, modèles, polices et notices de copyright. Avant publication, archiver les sources correspondantes, vérifier les licences effectivement choisies et livrer les textes et notices requis pour chaque artefact distribué.

## Vidéo et données

Fournir FFmpeg et ses bibliothèques dynamiques LGPL à côté de l'exécutable, avec sources et mentions conformes aux [consignes FFmpeg](https://ffmpeg.org/legal.html). Vérifier le filtre ass et les encodeurs système sur les machines cibles. La vérification de configuration au lancement de FFmpeg est un premier filtre. Contrôler aussi les bibliothèques transitives et le binaire réellement distribué.

Passer platform à buildBurnInArgs. Windows utilise h264_mf et macOS h264_videotoolbox. Le bouton d'export reste au stade M4. Ne pas compiler ni intégrer OpenH264. Un éventuel recours au binaire officiel [Cisco](https://www.openh264.org/faq.html) au premier usage nécessiterait de revoir les accès réseau autorisés et les conditions du fournisseur. Faire valider séparément les droits H.264 pour les marchés visés.

La lecture se fait par blocs de cinq minutes. Contrôler les mots à cheval sur les limites. Tester sur une machine de 4 à 8 Go avec le modèle tiny, un vrai film de deux heures, une vidéo muette, des codecs rares et un fichier tronqué. Relever le pic de mémoire total, la réactivité et l'annulation. Le test Rust sur PCM synthétique vérifie uniquement la taille des blocs.

## Licence produit et mises à jour

La licence est inactive par défaut. VITE_LICENSING_ENABLED=true active uniquement le diagnostic. VITE_LICENSE_PUBLIC_KEY contient la clé publique SPKI P-256 en base64url sans remplissage. Aucun secret privé dans le dépôt. Le format est décrit dans licensing.ts. Aucune fonction n'est conditionnée par le résultat.

Pour préparer une diffusion signée, créer une paire de clés distincte avec le [générateur Tauri](https://v2.tauri.app/plugin/updater/). Protéger TAURI_SIGNING_PRIVATE_KEY et TAURI_SIGNING_PRIVATE_KEY_PASSWORD dans le système de publication. Fournir UPDATER_PUBLIC_KEY et UPDATER_URL (manifeste HTTPS) à la compilation Rust. Depuis apps/desktop, lancer `pnpm tauri build --config src-tauri/tauri.release.conf.json`. Vérifier les signatures et le numéro de version signé. Publier les artefacts et leurs signatures dans le manifeste.

Sans configuration, la commande de vérification ne contacte aucun serveur. VITE_CHECK_UPDATES=true active la vérification au démarrage en production. La WebView n'a aucune permission de téléchargement ou d'installation. Le périmètre réseau actuel autorise uniquement la vérification et les modèles. L'installation automatique reste à raccorder après accord sur le téléchargement des mises à jour. Ne jamais contourner la vérification du plugin.
