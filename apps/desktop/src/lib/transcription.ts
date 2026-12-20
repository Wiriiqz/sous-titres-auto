import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";

/** Même forme que `Word` de @app/subtitle-core (temps en secondes). */
export interface Word {
  text: string;
  start: number;
  end: number;
  confidence?: number;
}

export interface RawSegment {
  start: number;
  end: number;
  text: string;
}

export interface Transcription {
  language: string;
  duration: number;
  words: Word[];
  segments: RawSegment[];
}

export interface ModelStatus {
  id: string;
  label: string;
  sizeMb: number;
  installed: boolean;
}

export type Stage = "audio" | "model" | "transcribe";

export interface TranscribeProgress {
  stage: Stage;
  percent: number;
}

export interface DownloadProgress {
  id: string;
  downloaded: number;
  total: number | null;
}

export const LANGUAGES: { code: string; label: string }[] = [
  { code: "auto", label: "Détection automatique" },
  { code: "fr", label: "Français" },
  { code: "en", label: "Anglais" },
  { code: "es", label: "Espagnol" },
  { code: "de", label: "Allemand" },
  { code: "it", label: "Italien" },
  { code: "pt", label: "Portugais" },
  { code: "ar", label: "Arabe" },
];

export const STAGE_LABELS: Record<Stage, string> = {
  audio: "Extraction de l'audio…",
  model: "Chargement du modèle…",
  transcribe: "Transcription du bloc en cours…",
};

export const listModels = () => invoke<ModelStatus[]>("list_models");

export const downloadModel = (id: string) => invoke<void>("download_model", { id });

export const transcribe = (videoPath: string, model: string, language: string) =>
  invoke<Transcription>("transcribe", {
    videoPath,
    model,
    language: language === "auto" ? null : language,
  });

export const cancelTranscription = () => invoke<void>("cancel_transcription");

export const onTranscribeProgress = (cb: (p: TranscribeProgress) => void): Promise<UnlistenFn> =>
  listen<TranscribeProgress>("transcribe-progress", (e) => cb(e.payload));

export const onDownloadProgress = (cb: (p: DownloadProgress) => void): Promise<UnlistenFn> =>
  listen<DownloadProgress>("model-download-progress", (e) => cb(e.payload));
