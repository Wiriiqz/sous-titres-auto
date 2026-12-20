import type { Clip, Ratio } from "./timeline.ts";
import {
  DEFAULT_STYLE,
  type Segment,
  type SubtitleStyle,
} from "@app/subtitle-core";

export interface Project {
  version: 1;
  clips?: Clip[];
  ratio?: Ratio;
  path: string;
  segments: Segment[];
  style: SubtitleStyle;
}

export const presets: Record<string, SubtitleStyle> = {
  Classique: DEFAULT_STYLE,
  Cinéma: {
    ...DEFAULT_STYLE,
    fontFamily: "Georgia",
    fontSize: 52,
    shadow: 3,
    outlineWidth: 1,
  },
  Impact: {
    ...DEFAULT_STYLE,
    fontFamily: "Impact",
    uppercase: true,
    fontSize: 78,
    primaryColor: "#FFE361",
    outlineWidth: 5,
  },
  Lecture: {
    ...DEFAULT_STYLE,
    backgroundColor: "#111111",
    outlineWidth: 8,
    fontSize: 54,
  },
  Karaoké: {
    ...DEFAULT_STYLE,
    highlightColor: "#53F2BE",
    bold: true,
    fontSize: 64,
  },
};

function validTimes(s: Segment | NonNullable<Segment["words"]>[number]) {
  return (
    typeof s.text === "string" &&
    Number.isFinite(s.start) &&
    s.start >= 0 &&
    Number.isFinite(s.end) &&
    s.end >= s.start
  );
}

export function parseProject(raw: string): Project {
  const p: Project = JSON.parse(raw);
  const s = p.style;
  const colors = [
    s.primaryColor,
    s.outlineColor,
    s.highlightColor ?? "#ffffff",
    s.backgroundColor ?? "#ffffff",
  ];
  if (
    p.version !== 1 ||
    !["Original", "9:16", "16:9", "1:1"].includes(p.ratio ?? "Original") ||
    (p.clips !== undefined &&
      (!Array.isArray(p.clips) ||
        p.clips.length > 100 ||
        !p.clips.every(
          (c, i, all) =>
            Array.isArray(c) &&
            c.length === 2 &&
            c.every(Number.isFinite) &&
            c[0] >= (all[i - 1]?.[1] ?? 0) &&
            c[1] > c[0],
        ))) ||
    typeof p.path !== "string" ||
    !Array.isArray(p.segments) ||
    !p.segments.every(
      (c) =>
        validTimes(c) &&
        typeof c.id === "string" &&
        (!c.words || (Array.isArray(c.words) && c.words.every(validTimes))),
    ) ||
    new Set(p.segments.map((c) => c.id)).size !== p.segments.length ||
    typeof s.fontFamily !== "string" ||
    !/^[\p{L}\d _-]{1,80}$/u.test(s.fontFamily) ||
    !colors.every(
      (c) => typeof c === "string" && /^#[\da-f]{6}([\da-f]{2})?$/i.test(c),
    ) ||
    ![s.fontSize, s.marginV, s.outlineWidth, s.shadow, s.maxCharsPerLine].every(
      (n) => Number.isInteger(n) && n >= 0 && n <= 4096,
    ) ||
    !s.fontSize ||
    !s.maxCharsPerLine ||
    ![1, 2].includes(s.maxLines) ||
    ![s.bold, s.italic, s.uppercase].every((v) => typeof v === "boolean") ||
    !["top", "middle", "bottom"].includes(s.position)
  )
    throw Error("Projet invalide.");
  return p;
}
