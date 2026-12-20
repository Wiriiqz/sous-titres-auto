import { useState, useEffect, useRef, type RefObject } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  toASS,
  wrapLines,
  type SubtitleStyle,
  type Segment,
  type VideoInfo,
} from "@app/subtitle-core";

interface Props {
  video: RefObject<HTMLVideoElement | null>;
  src: string;
  cue?: Segment;
  style: SubtitleStyle;
  time: number;
  info: VideoInfo;
  onTime: (t: number) => void;
  onLoaded: (info: VideoInfo) => void;
  onError: () => void;
}

export function VideoPlayer({
  video,
  src,
  cue,
  style: s,
  time,
  info,
  onTime,
  onLoaded,
  onError,
}: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, resize] = useState(1);
  const [playing, play] = useState(false);
  const latest = useRef(onTime);
  latest.current = onTime;
  useEffect(() => {
    if (!playing) return;
    let id = 0;
    const frame = () => {
      if (video.current && !video.current.seeking)
        latest.current(video.current.currentTime);
      id = requestAnimationFrame(frame);
    };
    id = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(id);
  }, [playing, video]);
  const [png, image] = useState("");
  const [fallback, warn] = useState(false);
  const { width, height } = info;
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) =>
      resize(
        Math.min(
          entry.contentRect.width / width,
          entry.contentRect.height / height,
        ),
      ),
    );
    observer.observe(box.current!);
    return () => observer.disconnect();
  }, [width, height]);
  useEffect(() => {
    let obsolete = false,
      url = "";
    image("");
    warn(false);
    if (!cue || playing || !cue.text) return;
    const timer = setTimeout(async () => {
      try {
        const data = await invoke<ArrayBuffer>("preview_ass", {
          ass: toASS([cue], s, info),
          width,
          height,
          time,
        });
        if (!obsolete) {
          url = URL.createObjectURL(new Blob([data], { type: "image/png" }));
          image(url);
        }
      } catch {
        if (!obsolete) warn(true);
      }
    }, 160);
    return () => {
      obsolete = true;
      clearTimeout(timer);
      if (url) URL.revokeObjectURL(url);
    };
  }, [cue, playing, s, time, info, width, height]);
  const lines = wrapLines(cue?.text ?? "", s.maxCharsPerLine, s.maxLines).join(
    "\n",
  );
  const words = cue?.words;
  const aligned =
    words?.map((w) => w.text).join(" ") === lines.replace(/\n/g, " ");
  let index = 0;
  return (
    <div ref={box} className="player">
      <div
        className="frame"
        style={{ width: width * scale, height: height * scale }}
      >
        <video
          ref={video}
          src={src}
          controls
          onPlay={() => play(true)}
          onPause={() => play(false)}
          onTimeUpdate={(e) => onTime(e.currentTarget.currentTime)}
          onLoadedMetadata={({ currentTarget: v }) =>
            onLoaded({
              width: v.videoWidth,
              height: v.videoHeight,
              duration: v.duration,
            })
          }
          onError={onError}
        />
        {png ? (
          <img className="proof" src={png} alt="" />
        ) : (
          <div
            className="captions"
            style={{
              width,
              height,
              transform: "scale(" + scale + ")",
              alignItems:
                s.position === "middle"
                  ? "center"
                  : s.position === "top"
                    ? "flex-start"
                    : "flex-end",
              paddingBlock: s.position === "middle" ? 0 : s.marginV,
            }}
          >
            {lines && (
              <span
                style={{
                  fontFamily: s.fontFamily,
                  fontSize: s.fontSize,
                  color: s.primaryColor,
                  fontWeight: s.bold ? 700 : 400,
                  fontStyle: s.italic ? "italic" : "normal",
                  textTransform: s.uppercase ? "uppercase" : "none",
                  background: s.backgroundColor,
                  padding: s.backgroundColor ? s.outlineWidth : 0,
                  WebkitTextStroke: s.backgroundColor
                    ? "none"
                    : 2 * s.outlineWidth + "px " + s.outlineColor,
                  paintOrder: "stroke fill",
                  textShadow: s.shadow + "px " + s.shadow + "px #0008",
                }}
              >
                {lines.split(/(\s+)/).map((token, i) => {
                  const word =
                    token.trim() && aligned ? words?.[index++] : undefined;
                  return (
                    <span
                      key={i}
                      style={{
                        color:
                          word && word.start <= time && time < word.end
                            ? s.highlightColor
                            : undefined,
                      }}
                    >
                      {token}
                    </span>
                  );
                })}
              </span>
            )}
          </div>
        )}
        {fallback && (
          <small className="approx">
            Aperçu simplifié · vérifie FFmpeg et libass
          </small>
        )}
      </div>
    </div>
  );
}
