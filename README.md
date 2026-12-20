# Sous-titres Auto

Application de bureau (Windows, macOS) qui ajoute automatiquement des sous-titres aux vidéos.
Gratuite, sans filigrane, 100 % hors ligne : la transcription (Whisper) tourne sur l'ordinateur.

## Structure

- `apps/desktop` : l'application (Tauri 2 + React + TypeScript). Partie de Claude.
- `packages/subtitle-core` : moteur de sous-titres (découpage, SRT/VTT/ASS, commande ffmpeg). Partie de Codex.

## Lancer en développement

Prérequis : Node 20+, pnpm 9, Rust stable, et les [prérequis Tauri](https://tauri.app/start/prerequisites/) de ton système.

```bash
pnpm install
pnpm dev
```

## Étapes

- [x] M0 Squelette : import d'une vidéo (bouton ou glisser-déposer) et lecture
- [ ] M1 Transcription hors ligne (whisper.cpp)
- [ ] M2 Moteur de sous-titres (`subtitle-core`)
- [ ] M3 Éditeur et panneau de style
- [ ] M4 Export MP4 incrusté
- [ ] M5 Onglet Montage
- [ ] M6 Installeurs et publication
