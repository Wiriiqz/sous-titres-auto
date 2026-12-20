import { useEffect, useState } from "react";
import type { Segment } from "@app/subtitle-core";
import {
  LANGUAGES,
  STAGE_LABELS,
  cancelTranscription,
  downloadModel,
  listModels,
  onDownloadProgress,
  onTranscribeProgress,
  transcribe,
  type ModelStatus,
  type TranscribeProgress,
  type Transcription,
} from "../lib/transcription";
import { formatDuration } from "../lib/video";

interface Props {
  videoPath: string;
  transcription: Transcription | null;
  segments: Segment[];
  currentTime: number;
  onResult: (t: Transcription) => void;
  onSeek: (time: number) => void;
}

const DEFAULT_MODEL = "base";

export function TranscribePanel({ videoPath, transcription, segments, currentTime, onResult, onSeek }: Props) {
  const [models, setModels] = useState<ModelStatus[]>([]);
  const [model, setModel] = useState(DEFAULT_MODEL);
  const [language, setLanguage] = useState("auto");
  const [download, setDownload] = useState<number | null>(null);
  const [progress, setProgress] = useState<TranscribeProgress | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refreshModels = () => listModels().then(setModels).catch((e) => setError(String(e)));

  useEffect(() => {
    refreshModels();
    const subs = [
      onTranscribeProgress(setProgress),
      onDownloadProgress((p) => setDownload(p.total ? Math.round((p.downloaded / p.total) * 100) : null)),
    ];
    return () => subs.forEach((s) => s.then((un) => un()));
  }, []);

  const selected = models.find((m) => m.id === model);
  const busy = progress !== null || download !== null;

  const handleDownload = async () => {
    setError(null);
    setDownload(0);
    try {
      await downloadModel(model);
      await refreshModels();
    } catch (e) {
      setError(String(e));
    } finally {
      setDownload(null);
    }
  };

  const handleTranscribe = async () => {
    setError(null);
    setProgress({ stage: "audio", percent: 0 });
    try {
      onResult(await transcribe(videoPath, model, language));
    } catch (e) {
      const msg = String(e);
      if (!msg.includes("annulée")) setError(msg);
    } finally {
      setProgress(null);
    }
  };

  return (
    <div className="transcribe">
      <h2>Sous-titres</h2>

      <label className="field">
        <span>Langue de la vidéo</span>
        <select value={language} onChange={(e) => setLanguage(e.target.value)} disabled={busy}>
          {LANGUAGES.map((l) => (
            <option key={l.code} value={l.code}>
              {l.label}
            </option>
          ))}
        </select>
      </label>

      <label className="field">
        <span>Modèle</span>
        <select value={model} onChange={(e) => setModel(e.target.value)} disabled={busy}>
          {models.map((m) => (
            <option key={m.id} value={m.id}>
              {m.label} · {m.sizeMb} Mo{m.installed ? "" : " (à télécharger)"}
            </option>
          ))}
        </select>
      </label>

      {selected && !selected.installed ? (
        <>
          <button className="btn btn--primary btn--block" onClick={handleDownload} disabled={busy}>
            {download !== null ? `Téléchargement… ${download}%` : `Télécharger le modèle (${selected.sizeMb} Mo)`}
          </button>
          <p className="muted">Une seule fois. Ensuite, tout fonctionne sans Internet.</p>
        </>
      ) : progress ? (
        <div className="progress">
          <div className="progress__label">
            {STAGE_LABELS[progress.stage]} {progress.stage === "transcribe" ? `${progress.percent}%` : ""}
          </div>
          <div className="progress__bar">
            <div style={{ width: `${progress.stage === "transcribe" ? progress.percent : 3}%` }} />
          </div>
          <button className="btn btn--block" onClick={() => cancelTranscription()}>
            Annuler
          </button>
        </div>
      ) : (
        <button className="btn btn--primary btn--block" onClick={handleTranscribe} disabled={!selected}>
          {transcription ? "Regénérer les sous-titres" : "Générer les sous-titres"}
        </button>
      )}

      {error && <p className="banner banner--error">{error}</p>}

      {segments.length > 0 && (
        <ol className="segments">
          {segments.map((s) => {
            const active = currentTime >= s.start && currentTime < s.end;
            return (
              <li key={s.id} className={active ? "segment segment--active" : "segment"} onClick={() => onSeek(s.start)}>
                <span className="segment__time">{formatDuration(s.start)}</span>
                <span>{s.text}</span>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
