import { About } from "./components/About";
import { useCallback, useRef, useState } from "react";
import { ImportScreen } from "./components/ImportScreen";
import { VideoPlayer } from "./components/VideoPlayer";
import { TranscribePanel } from "./components/TranscribePanel";
import { listen } from "@tauri-apps/api/event";
import { invoke } from "@tauri-apps/api/core";
import {
  DEFAULT_STYLE,
  segmentWords,
  toASS,
  toSRT,
  toVTT,
  type VideoInfo,
  type Segment,
} from "@app/subtitle-core";
import { parseProject, type Project } from "./lib/project";
import { Editor, StylePanel } from "./components/Editor";
import {
  formatDuration,
  isVideoPath,
  pickVideo,
  toLoadedVideo,
  type LoadedVideo,
} from "./lib/video";
import { useFileDrop } from "./lib/useFileDrop";
import "./App.css";

const tabs = ["Transcrire", "Segments", "Style"] as const;
type Tab = (typeof tabs)[number];
const emptyInfo = { width: 1920, height: 1080, duration: 0 };

export default function App() {
  const [video, setVideo] = useState<LoadedVideo | null>(null);
  const [info, metadata] = useState<VideoInfo>(emptyInfo);
  const [items, setItems] = useState<Segment[]>([]);
  const [style, setStyle] = useState(DEFAULT_STYLE);
  const [tab, select] = useState<Tab>("Transcrire");
  const [time, tick] = useState(0);
  const [error, fail] = useState("");
  const [percent, progress] = useState<number | null>(null);
  const [notice, notify] = useState("");
  const [dirty, mark] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);

  function change(next: Segment[]) {
    setItems(next);
    mark(true);
    notify("");
  }
  function seek(t: number) {
    if (videoRef.current) videoRef.current.currentTime = t;
    tick(t);
  }
  const load = useCallback(
    (path: string, project?: Project) => {
      if (!isVideoPath(path)) throw Error();
      if (
        dirty &&
        !window.confirm(
          "Remplacer le projet sans enregistrer les modifications ?",
        )
      )
        return;
      const next = toLoadedVideo(path);
      if (video?.path !== path) metadata(emptyInfo);
      else if (videoRef.current) videoRef.current.currentTime = 0;
      setVideo(next);
      setItems(project?.segments ?? []);
      setStyle(project?.style ?? DEFAULT_STYLE);
      select(project ? "Segments" : "Transcrire");
      tick(0);
      mark(false);
      fail("");
      notify("");
    },
    [dirty, video],
  );
  const hovering = useFileDrop(
    useCallback(
      (paths: string[]) => {
        try {
          load(paths[0]);
        } catch {
          fail("Glisse une vidéo locale compatible.");
        }
      },
      [load],
    ),
  );

  async function pick(project = false) {
    try {
      if (project) {
        const raw = await invoke<string | null>("open_project");
        if (raw) {
          const p = parseProject(raw);
          load(p.path, p);
        }
      } else {
        const file = await pickVideo();
        if (file) load(file.path);
      }
    } catch {
      fail(
        project
          ? "Projet invalide ou inaccessible. Vérifie le fichier .stproj."
          : "Impossible d’ouvrir cette vidéo locale.",
      );
    }
  }
  const sorted = [...items].sort((a, b) => a.start - b.start);
  const valid = sorted.every((c) => c.text.trim() && c.end > c.start);
  async function renderVideo() {
    if (!video || percent !== null) return;
    if (!valid) {
      fail("Corrige les segments avant l’export.");
      return;
    }
    fail("");
    notify("");
    progress(0);
    let release: (() => void) | undefined;
    try {
      release = await listen<number>("export-progress", (e) =>
        progress(e.payload),
      );
      const job = {
        input: video.path,
        ass: toASS(sorted, style, info),
        duration: info.duration,
      };
      if (await invoke<boolean>("export_mp4", { job }))
        notify("Vidéo MP4 enregistrée.");
    } catch (e) {
      if (String(e).includes("annulée")) notify("Export annulé.");
      else fail(typeof e === "string" ? e : "Impossible de créer la vidéo.");
    } finally {
      release?.();
      progress(null);
    }
  }
  async function save(ext: "stproj" | "srt" | "vtt") {
    if (!video) return;
    fail("");
    notify("");
    if (ext !== "stproj" && (!valid || !items.length)) {
      fail("Vérifie les textes et les durées des segments.");
      return;
    }
    const project: Project = {
      version: 1,
      path: video.path,
      segments: sorted,
      style,
    };
    const contents =
      ext === "stproj"
        ? JSON.stringify(project)
        : ext === "srt"
          ? toSRT(sorted)
          : toVTT(sorted);
    try {
      if (await invoke<boolean>("save_text", { ext, contents })) {
        if (ext === "stproj") mark(false);
        notify("Fichier ." + ext + " enregistré.");
      }
    } catch {
      fail(
        "Enregistrement impossible. Vérifie l’extension et les droits du dossier.",
      );
    }
  }
  if (!video)
    return (
      <>
        <About home />
        <button className="btn open-project" onClick={() => pick(true)}>
          Ouvrir un projet
        </button>
        <ImportScreen hovering={hovering} error={error} onPick={() => pick()} />
      </>
    );
  const cue = items.find((c) => time >= c.start && time < c.end);
  return (
    <div className="app">
      <header className="topbar">
        <strong className="topbar__title" title={video.path}>
          {dirty ? "• " : ""}
          {video.name}
        </strong>
        <button className="btn" onClick={() => pick()}>
          Vidéo
        </button>
        <button className="btn" onClick={() => pick(true)}>
          Ouvrir
        </button>
        <button className="btn" onClick={() => save("stproj")}>
          Enregistrer
        </button>
        <button className="btn" onClick={() => save("srt")}>
          SRT
        </button>
        <button className="btn" onClick={() => save("vtt")}>
          VTT
        </button>
        {percent === null ? (
          <button
            className="btn btn--primary"
            disabled={!info.duration}
            onClick={renderVideo}
          >
            Exporter MP4
          </button>
        ) : (
          <button
            className="btn"
            onClick={() =>
              void invoke("cancel_export").catch(() =>
                fail("Annulation impossible."),
              )
            }
          >
            Annuler · {percent}%
          </button>
        )}
        <About />
      </header>
      <main className="workspace">
        <section className="workspace__stage">
          <VideoPlayer
            video={videoRef}
            src={video.src}
            cue={cue}
            style={style}
            time={time}
            info={info}
            onTime={tick}
            onLoaded={metadata}
            onError={() =>
              fail(
                "Lecture impossible. Vérifie le chemin de la vidéo ou utilise un MP4 compatible.",
              )
            }
          />
          {percent !== null && (
            <progress
              style={{ width: "100%" }}
              value={percent}
              max={100}
              aria-label="Export MP4"
            />
          )}
          <div className="row meta">
            <span>
              {formatDuration(time)} / {formatDuration(info.duration)}
            </span>
            <span>
              {info.width} × {info.height} · {items.length} segments
            </span>
          </div>
          {error && (
            <p
              className="banner banner--error"
              onClick={() => fail("")}
              role="alert"
            >
              {error}
            </p>
          )}
          {notice && <p role="status">{notice}</p>}
        </section>
        <aside className="workspace__panel">
          <nav className="tabs">
            {tabs.map((t) => (
              <button
                key={t}
                className={tab === t ? "tab tab--active" : "tab"}
                onClick={() => select(t)}
              >
                {t}
              </button>
            ))}
          </nav>
          <div hidden={tab !== "Transcrire"}>
            <TranscribePanel
              key={video.path}
              videoPath={video.path}
              transcription={null}
              currentTime={time}
              onSeek={seek}
              onResult={(result) => {
                change(segmentWords(result.words, style));
                select("Segments");
              }}
            />
          </div>
          {tab === "Segments" && (
            <Editor items={items} seek={seek} time={time} change={change} />
          )}
          {tab === "Style" && (
            <StylePanel
              style={style}
              change={(v) => {
                mark(true);
                setStyle(v);
                notify("");
              }}
            />
          )}
        </aside>
      </main>
    </div>
  );
}
