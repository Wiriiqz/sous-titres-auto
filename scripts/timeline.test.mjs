import test from "node:test";
import assert from "node:assert/strict";
import {
  sourceAt,
  editedAt,
  montage,
  frame,
  conform,
} from "../apps/desktop/src/lib/timeline.ts";

test("coupes successives et retour au temps source", () => {
  const text = [
    {
      id: "s",
      start: 7,
      end: 9,
      text: "ici",
      words: [{ text: "ici", start: 7, end: 9 }],
    },
  ];
  const cut = montage([[0, 10]], text, 2, 5, false);
  assert.equal(sourceAt(cut.clips, 2), 5);
  assert.equal(editedAt(cut.clips, 4), 2);
  const trim = montage(cut.clips, cut.segments, 1, 6, true);
  assert.deepEqual(trim.clips, [
    [1, 2],
    [5, 9],
  ]);
  assert.equal(trim.segments[0].words[0].start, 3);
  assert.deepEqual(conform(text, trim.clips), trim.segments);
  assert.throws(() => montage([[0, 10]], text, 0, 10, false));
});
test("formats pairs et centrés", () => {
  for (const r of ["9:16", "16:9", "1:1"]) {
    const [x, y] = r.split(":").map(Number);
    const f = frame({ width: 1920, height: 1080, duration: 20 }, r, [[2, 4]]);
    assert.equal(f.duration, 2);
    assert.equal(f.width * y, f.height * x);
    assert.equal((f.width % 2) + (f.height % 2), 0);
  }
});
