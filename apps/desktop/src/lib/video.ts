import { convertFileSrc } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";

export const VIDEO_EXTENSIONS = ["mp4", "mov", "m4v", "mkv", "webm", "avi"];

export interface LoadedVideo {
  /** Chemin absolu sur le disque (utilisé plus tard par whisper.cpp et ffmpeg). */
  path: string;
  /** Nom du fichier affiché dans l'interface. */
  name: string;
  /** URL lisible par la balise <video> (protocole asset de Tauri). */
  src: string;
}

export function isVideoPath(path: string): boolean {
  const ext = path.split(".").pop()?.toLowerCase() ?? "";
  return VIDEO_EXTENSIONS.includes(ext);
}

export function toLoadedVideo(path: string): LoadedVideo {
  if (/^[\\/]{2}/.test(path) || !/^(?:[a-z]:[\\/]|\/)/i.test(path)) {
    throw new Error("Sélectionne un fichier local.");
  }
  const name = path.split(/[\\/]/).pop() ?? path;
  return { path, name, src: convertFileSrc(path) };
}

/** Ouvre le sélecteur de fichiers du système. Renvoie null si l'utilisateur annule. */
export async function pickVideo(): Promise<LoadedVideo | null> {
  const selected = await open({
    multiple: false,
    directory: false,
    filters: [{ name: "Vidéos", extensions: VIDEO_EXTENSIONS }],
  });
  return typeof selected === "string" ? toLoadedVideo(selected) : null;
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds)) return "--:--";
  const s = Math.floor(seconds % 60);
  const m = Math.floor((seconds / 60) % 60);
  const h = Math.floor(seconds / 3600);
  const pad = (n: number) => n.toString().padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}
