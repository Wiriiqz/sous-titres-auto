import { report, Startup } from "../lib/diagnostic";
import { useContext, useEffect, useState } from "react";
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
  currentTime: number;
  onResult: (t: Transcription) => void;
  onSeek: (time: number) => void;
}

const DEFAULT_MODEL = "base";

export function TranscribePanel({ videoPath, transcription, currentTime, onResult, onSeek }: Props) {
  const startup = useContext(Startup);
  const [models, setModels] = useState<ModelStatus[]>([]);
  const [model, setModel] = useState(DEFAULT_MODEL);
  const [language, setLanguage] = useState("auto");
  const [download, setDownload] = useState<number | null>(null);
  const [progress, setProgress] = useState<TranscribeProgress | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refreshModels = () => listModels().then(setModels).catch(() => setError("Impossible de lire la liste des modèles."));

  useEffect(() => {
    refreshModels();
    const subs = [
      onTranscribeProgress(setProgress),
      onDownloadProgress((p) => setDownload(p.total ? Math.round((p.downloaded / p.total) * 100) : 0)),
    ];
    const listeners = subs.map(s => s.catch(() => {
      report("Progression");
      setError("Suivi de la progression indisponible.");
      return () => {};
    }));
    return () => listeners.forEach(s => void s.then(un => un()));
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
    if (!startup?.canTranscribe) return;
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

      {!startup?.canTranscribe ? (
        <>
          <p className="banner banner--error" role="alert">
            {startup
              ? "Ce processeur Windows ne prend pas en charge AVX2. La transcription automatique est désactivée. Tu peux toujours créer tes sous-titres dans Segments."
              : "Transcription indisponible tant que le processeur n’est pas vérifié."}
          </p>
          <button className="btn btn--block" disabled>Générer les sous-titres</button>
        </>
      ) : selected && !selected.installed ? (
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
          <button className="btn btn--block" onClick={() => void cancelTranscription().catch(() => setError("Annulation impossible."))}>
            Annuler
          </button>
        </div>
      ) : (
        <button className="btn btn--primary btn--block" onClick={handleTranscribe} disabled={!selected}>
          {transcription ? "Regénérer les sous-titres" : "Générer les sous-titres"}
        </button>
      )}

      {error && <p className="banner banner--error">{error}</p>}

      {transcription && (
        <ol className="segments">
          {transcription.segments.map((s, i) => {
            const active = currentTime >= s.start && currentTime < s.end;
            return (
              <li key={i} className={active ? "segment segment--active" : "segment"} onClick={() => onSeek(s.start)}>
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
