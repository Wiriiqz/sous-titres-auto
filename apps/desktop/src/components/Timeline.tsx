import { useState } from "react";
import { formatTimestamp, type Segment } from "@app/subtitle-core";
import { ratios, type Ratio } from "../lib/timeline";

interface Props {
  duration: number;
  time: number;
  items: Segment[];
  ratio: Ratio;
  seek: (t: number) => void;
  resize: (r: Ratio) => void;
  apply: (a: number, b: number, trim: boolean) => void;
  undo?: () => void;
}
export function Timeline({
  duration: d,
  time,
  items,
  ratio,
  resize,
  seek,
  apply,
  undo,
}: Props) {
  const [a, start] = useState(0),
    [b, end] = useState(d);
  return (
    <section className="styles">
      <strong>Format de sortie</strong>
      <div className="choices">
        {ratios.map((r) => (
          <button
            className="btn"
            aria-pressed={ratio === r}
            key={r}
            onClick={() => resize(r)}
          >
            {r}
          </button>
        ))}
      </div>
      <strong>Plage · {formatTimestamp(Math.max(0, b - a), "vtt")}</strong>
      <div className="track">
        {items.map((s) => (
          <i
            key={s.id}
            style={{
              left: (s.start / d) * 100 + "%",
              width: ((s.end - s.start) / d) * 100 + "%",
            }}
          />
        ))}
        <b
          style={{
            left: (a / d) * 100 + "%",
            width: (Math.max(0, b - a) / d) * 100 + "%",
          }}
        />
        <em style={{ left: (time / d) * 100 + "%" }} />
        <input
          type="range"
          min={0}
          max={d}
          value={time}
          step=".01"
          aria-label="Tête de lecture"
          onChange={(e) => seek(+e.target.value)}
        />
      </div>
      {(
        [
          [a, start, "Début"],
          [b, end, "Fin"],
        ] as const
      ).map(([v, set, label]) => (
        <label key={label}>
          <div className="row">
            {label}
            <input
              type="number"
              step=".01"
              min={0}
              max={d}
              value={Number(v.toFixed(3))}
              onChange={(e) => set(+e.target.value)}
            />
            <button className="btn" onClick={() => set(time)}>
              Ici
            </button>
          </div>
          <input
            type="range"
            aria-label={label}
            min={0}
            max={d}
            step=".01"
            value={v}
            onChange={(e) => {
              set(+e.target.value);
              seek(+e.target.value);
            }}
          />
        </label>
      ))}
      <button className="btn btn--primary" onClick={() => apply(a, b, true)}>
        Garder la sélection
      </button>
      <button className="btn" onClick={() => apply(a, b, false)}>
        Supprimer la sélection
      </button>
      <button className="btn" disabled={!undo} onClick={undo}>
        Annuler la dernière coupe
      </button>
      <p className="muted">
        Les temps suivent le montage. La vidéo originale reste intacte.
      </p>
    </section>
  );
}
