import { cutRange, type Segment, type VideoInfo } from "@app/subtitle-core";
export type Clip = [number, number];
export const ratios = ["Original", "9:16", "16:9", "1:1"] as const;
export type Ratio = (typeof ratios)[number];

export function duration(clips: Clip[]) {
  return clips.reduce((sum, [a, b]) => sum + (b - a), 0);
}

// Intervalles [début, fin[ dans le temps de la source.
export function slice(clips: Clip[], from: number, to: number) {
  const kept: Clip[] = [];
  let cursor = 0;
  for (const [a, b] of clips) {
    const start = Math.max(a, a + from - cursor),
      end = Math.min(b, a + to - cursor);
    if (end - start > 0.000001) kept.push([start, end]);
    cursor += b - a;
  }
  return kept;
}

export function sourceAt(clips: Clip[], t: number) {
  for (const [a, b] of clips) {
    if (t < b - a) return a + Math.max(0, t);
    t -= b - a;
  }
  return clips[clips.length - 1]?.[1] ?? 0;
}

export function editedAt(clips: Clip[], t: number) {
  let sum = 0;
  for (const [a, b] of clips) {
    if (t < a) return sum;
    if (t < b) return sum + t - a;
    sum += b - a;
  }
  return sum;
}

export function montage(
  clips: Clip[],
  items: Segment[],
  from: number,
  to: number,
  trim: boolean,
) {
  const end = duration(clips);
  if (
    !Number.isFinite(from + to) ||
    from < 0 ||
    to > end + 1e-6 ||
    to - from < 0.04
  )
    throw Error("Sélectionne au moins 40 ms dans la vidéo.");
  const kept = trim
    ? slice(clips, from, to)
    : [...slice(clips, 0, from), ...slice(clips, to, end)];
  if (duration(kept) < 0.04 || kept.length > 100)
    throw Error("Conserve au moins 40 ms et au maximum 100 plages.");
  const segments = trim
    ? cutRange(cutRange(items, to, Number.MAX_SAFE_INTEGER), 0, from)
    : cutRange(items, from, to);
  return { clips: kept, segments };
}

export function conform(items: Segment[], clips: Clip[]) {
  if (!clips.length) return items;
  let result = cutRange(
    items,
    clips[clips.length - 1][1],
    Number.MAX_SAFE_INTEGER,
  );
  for (let i = clips.length - 1; i >= 0; i--) {
    result = cutRange(result, clips[i - 1]?.[1] ?? 0, clips[i][0]);
  }
  return result;
}

export function frame(
  source: VideoInfo,
  ratio: Ratio,
  clips: Clip[],
): VideoInfo {
  const { width: w, height: h } = source;
  const [x, y] = ratio === "Original" ? [w, h] : ratio.split(":").map(Number);
  const unit = Math.floor(Math.min(w / x, h / y) / 2) * 2;
  const crop = ratio !== "Original" && unit >= 2;
  return {
    width: crop ? x * unit : Math.ceil(w / 2) * 2,
    height: crop ? y * unit : Math.ceil(h / 2) * 2,
    duration: clips.length ? duration(clips) : source.duration,
  };
}
