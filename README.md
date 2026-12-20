# Sous-titres Auto

Ajoute des sous-titres sur ton ordinateur, sans filigrane. Tes vidéos restent sur ton disque. La transcription utilise Whisper en local. Aucune télémétrie. Une connexion sert au premier téléchargement de chaque modèle et, si elle est configurée, à la recherche de mises à jour.

## Installer la version de test

Dans GitHub Actions, ouvre une exécution réussie du workflow **Installateurs** puis télécharge l’archive de ta plateforme. Décompresse-la avant utilisation.

- **Windows x64** — lance le programme d’installation .exe. WebView2 et Media Foundation sont nécessaires. Sur les éditions N, vérifie la présence du Media Feature Pack.
- **Mac Apple Silicon** — ouvre le .dmg et glisse Sous-titres Auto dans Applications. L’encodage vidéo utilise VideoToolbox.

Les versions de test ne sont pas signées pour la distribution publique. Si le système bloque l’installation, attends une version signée. Aucun téléchargement de codec supplémentaire n’est prévu.

## Premier projet

1. Choisis une vidéo ou glisse-la sur la fenêtre. Un MP4 H.264 avec audio AAC offre une bonne compatibilité. Pour les autres formats, l’aperçu dépend des codecs du système.
2. Dans **Transcrire**, choisis la langue et télécharge un modèle. Commence par « Très rapide » sur un PC modeste. Clique sur **Générer les sous-titres**. Chaque bloc audio dure au maximum cinq minutes. En l’absence de piste audio, utilise l’éditeur manuel.
3. Dans **Segments**, sélectionne un horodatage pour aller au passage. Corrige le texte, le début ou la fin en secondes. Le surlignage par mot est retiré sur les segments modifiés.
4. Dans **Style**, choisis un des cinq préréglages ou règle la police, les couleurs et la position. Mets la lecture en pause pour vérifier le rendu ASS. Pendant la lecture, l’aperçu utilise les polices de la fenêtre.
5. Dans **Montage**, place les bornes, puis garde ou supprime la sélection. Les temps des sous-titres suivent les coupes. Le recadrage 9:16, 16:9 ou carré est centré. Vérifie les mots aux jonctions.
6. Clique sur **Enregistrer** pour créer un projet .stproj. Il contient le chemin de la vidéo, le texte, les temps, les coupes et le style. Garde la vidéo au même emplacement et sauvegarde avant de fermer. Pour reprendre, utilise **Ouvrir un projet**.
7. Choisis **SRT** ou **VTT** pour exporter le texte horodaté sans style. **Exporter MP4** incruste les sous-titres dans une nouvelle vidéo. Choisis un fichier distinct de la source. Tu peux annuler pendant l’encodage.

## Dépannage

Si la transcription échoue, vérifie que le modèle est installé et la piste sonore lisible. Essaie un modèle plus petit. Pour l’export, vérifie l’espace libre, le support H.264 du système et l’installation complète de l’application. Consulte **À propos** pour les licences tierces.

## Développement

Utiliser Node 24, pnpm 9.15.0, Rust stable, CMake, Clang et les prérequis Tauri 2. À la racine, lancer `pnpm install --frozen-lockfile`, puis `pnpm dev`. En développement uniquement, définir SOUS_TITRES_FFMPEG ou ajouter FFmpeg au PATH. Pour l’aperçu et l’export, il doit comprendre libass et l’encodeur du système.

Le workflow Installateurs utilise scripts/build-media.sh, l’archive vérifiée de FFmpeg 8.1.4 et ses bibliothèques dynamiques. La compilation de distribution exige ce binaire embarqué. Les sources de FFmpeg et la recette sont jointes. Consulter [COMMERCIAL.md](COMMERCIAL.md) avant toute diffusion, notamment pour la validation des notices, des droits et des signatures. Les artefacts de CI ne sont pas publiés automatiquement en tant que versions GitHub.
