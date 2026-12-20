import { useState } from "react";
import {
  formatTimestamp,
  type Segment,
  type SubtitleStyle,
} from "@app/subtitle-core";
import { presets } from "../lib/project";

interface Props {
  items: Segment[];
  time: number;
  seek: (time: number) => void;
  change: (segments: Segment[]) => void;
}

export function Editor({ items, time, seek, change }: Props) {
  const [query, search] = useState("");
  const [page, go] = useState(0);
  const hits = items.filter((c) =>
    c.text.toLowerCase().includes(query.toLowerCase()),
  );
  const last = Math.max(0, Math.ceil(hits.length / 30) - 1);
  const offset = Math.min(page, last) * 30;
  function insert() {
    const next = items.find((s) => s.start > time);
    const cue = {
      id: crypto.randomUUID(),
      start: time,
      end: Math.min(time + 3, next?.start ?? Infinity),
      text: "Nouveau sous-titre",
    };
    const result = [...items, cue].sort((a, b) => a.start - b.start);
    search("");
    go(Math.floor(result.indexOf(cue) / 30));
    change(result);
  }
  return (
    <section className="editor">
      <div className="row">
        <input
          type="search"
          aria-label="Rechercher"
          placeholder="Rechercher…"
          value={query}
          onChange={(e) => {
            search(e.target.value);
            go(0);
          }}
        />
        <button className="btn" onClick={insert}>
          + Ajouter
        </button>
      </div>
      <div className="row">
        <button
          className="btn"
          disabled={!offset}
          onClick={() => go(offset / 30 - 1)}
        >
          ←
        </button>
        {hits.length} segments · {offset / 30 + 1}/{last + 1}
        <button
          className="btn"
          disabled={offset / 30 >= last}
          onClick={() => go(offset / 30 + 1)}
        >
          →
        </button>
      </div>
      {hits.slice(offset, offset + 30).map((c) => {
        const patch = (delta: Partial<Segment>) =>
          change(items.map((v) => (v === c ? { ...c, ...delta } : v)));
        return (
          <article
            key={c.id}
            className={time >= c.start && time < c.end ? "cue active" : "cue"}
          >
            <div className="row">
              <button className="tab" onClick={() => seek(c.start)}>
                ▶ {formatTimestamp(c.start, "vtt")}
              </button>
              <button
                className="tab"
                onClick={() => change(items.filter((v) => v !== c))}
              >
                Supprimer
              </button>
            </div>
            <textarea
              aria-label="Texte"
              value={c.text}
              onChange={(e) =>
                patch({ text: e.target.value, words: undefined })
              }
            />
            <div className="row">
              {(["start", "end"] as const).map((k) => (
                <label key={k}>
                  {k === "start" ? "Début" : "Fin"} (s)
                  <input
                    type="number"
                    step=".01"
                    min="0"
                    value={c[k]}
                    onChange={(e) => {
                      const n = e.target.valueAsNumber;
                      if (Number.isFinite(n) && n >= 0)
                        patch({ [k]: n, words: undefined });
                    }}
                  />
                </label>
              ))}
            </div>
            {c.end <= c.start && (
              <span role="alert">La fin doit suivre le début.</span>
            )}
          </article>
        );
      })}
    </section>
  );
}

export function StylePanel({
  style: s,
  change,
}: {
  style: SubtitleStyle;
  change: (s: SubtitleStyle) => void;
}) {
  const patch = (delta: Partial<SubtitleStyle>) => change({ ...s, ...delta });
  const ranges = [
    ["fontSize", "Taille", 10, 220],
    ["outlineWidth", "Contour", 0, 16],
    ["shadow", "Ombre", 0, 20],
    ["marginV", "Marge verticale", 0, 600],
    ["maxCharsPerLine", "Caractères par ligne", 5, 100],
    ["maxLines", "Lignes", 1, 2],
  ] as const;
  return (
    <section className="styles">
      <h2>Préréglages</h2>
      <div className="choices">
        {Object.entries(presets).map(([name, value]) => (
          <button className="btn" key={name} onClick={() => change(value)}>
            {name}
          </button>
        ))}
      </div>
      <label>
        Police
        <select
          value={s.fontFamily}
          onChange={(e) => patch({ fontFamily: e.target.value })}
        >
          {[
            "Arial",
            "Georgia",
            "Verdana",
            "Impact",
            "Courier New",
            "Times New Roman",
            "Trebuchet MS",
          ].map((f) => (
            <option key={f}>{f}</option>
          ))}
        </select>
      </label>
      <div className="choices">
        {(
          [
            ["bold", "Gras"],
            ["italic", "Italique"],
            ["uppercase", "Majuscules"],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            className="btn"
            aria-pressed={s[k]}
            onClick={() => patch({ [k]: !s[k] })}
          >
            {label}
          </button>
        ))}
      </div>
      {(
        [
          ["primaryColor", "Texte"],
          ["outlineColor", "Contour"],
          ["backgroundColor", "Fond"],
          ["highlightColor", "Mot actif"],
        ] as const
      ).map(([k, label]) => (
        <label className="row" key={k}>
          {label}
          {(k === "backgroundColor" || k === "highlightColor") && (
            <input
              type="checkbox"
              checked={!!s[k]}
              onChange={(e) =>
                patch({
                  [k]: e.target.checked
                    ? k === "highlightColor"
                      ? "#FFE361"
                      : "#14151B"
                    : undefined,
                })
              }
            />
          )}
          <input
            type="color"
            disabled={!s[k]}
            value={s[k]?.slice(0, 7) ?? "#000000"}
            onChange={(e) => patch({ [k]: e.target.value })}
          />
        </label>
      ))}
      <label>
        Position
        <select
          value={s.position}
          onChange={(e) =>
            patch({ position: e.target.value as SubtitleStyle["position"] })
          }
        >
          <option value="top">Haut</option>
          <option value="middle">Milieu</option>
          <option value="bottom">Bas</option>
        </select>
      </label>
      {ranges.map(([key, label, min, max]) => (
        <label key={key}>
          {label} · {s[key]}
          <input
            type="range"
            min={min}
            max={max}
            value={s[key]}
            onChange={(e) => patch({ [key]: Number(e.target.value) })}
          />
        </label>
      ))}
    </section>
  );
}
