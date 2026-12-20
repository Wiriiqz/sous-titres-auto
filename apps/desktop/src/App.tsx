import { useCallback, useRef, useState } from "react";
import { ImportScreen } from "./components/ImportScreen";
import { VideoPlayer } from "./components/VideoPlayer";
import { formatDuration, isVideoPath, pickVideo, toLoadedVideo, type LoadedVideo } from "./lib/video";
import { useFileDrop } from "./lib/useFileDrop";
import "./App.css";

type Tab = "subtitles" | "edit";

export default function App() {
  const [video, setVideo] = useState<LoadedVideo | null>(null);
  const [duration, setDuration] = useState<number>(NaN);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("subtitles");
  const videoRef = useRef<HTMLVideoElement>(null);

  const load = useCallback((next: LoadedVideo) => {
    setError(null);
    setDuration(NaN);
    setVideo(next);
  }, []);

  const handlePick = useCallback(async () => {
    try {
      const picked = await pickVideo();
      if (picked) load(picked);
    } catch (e) {
      setError(`Impossible d'ouvrir le fichier : ${String(e)}`);
    }
  }, [load]);

  const handleDrop = useCallback(
    (paths: string[]) => {
      const first = paths.find(isVideoPath);
      if (first) load(toLoadedVideo(first));
      else setError("Ce fichier n'est pas une vidéo prise en charge.");
    },
    [load],
  );

  const hovering = useFileDrop(handleDrop);

  if (!video) {
    return <ImportScreen hovering={hovering} error={error} onPick={handlePick} />;
  }

  return (
    <div className="app">
      <header className="topbar">
        <span className="topbar__title" title={video.path}>
          {video.name} · {formatDuration(duration)}
        </span>
        <nav className="tabs">
          <button className={tab === "subtitles" ? "tab tab--active" : "tab"} onClick={() => setTab("subtitles")}>
            Sous-titres
          </button>
          <button className={tab === "edit" ? "tab tab--active" : "tab"} onClick={() => setTab("edit")}>
            Montage
          </button>
        </nav>
        <div className="topbar__actions">
          <button className="btn" onClick={handlePick}>
            Changer de vidéo
          </button>
          <button className="btn btn--primary" disabled title="Arrive à l'étape M4">
            Exporter
          </button>
        </div>
      </header>

      <main className="workspace">
        <section className="workspace__stage">
          <VideoPlayer
            ref={videoRef}
            src={video.src}
            onLoaded={setDuration}
            onError={() => setError("Cette vidéo ne peut pas être lue ici. Essaie un MP4 (H.264).")}
          />
          {error && <p className="banner banner--error">{error}</p>}
        </section>

        <aside className="workspace__panel">
          {tab === "subtitles" ? (
            <>
              <h2>Sous-titres</h2>
              <button className="btn btn--primary btn--block" disabled title="Arrive à l'étape M1">
                Générer les sous-titres
              </button>
              <p className="muted">La transcription hors ligne avec Whisper arrive à la prochaine étape.</p>
            </>
          ) : (
            <>
              <h2>Montage</h2>
              <p className="muted">Couper, supprimer des passages et changer le format (9:16, 16:9) arriveront ici.</p>
            </>
          )}
        </aside>
      </main>
    </div>
  );
}
