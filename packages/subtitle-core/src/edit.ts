import type { Segment } from './types.js'

function retime(segments: Segment[], map: (time: number) => number): Segment[] {
  function transform<T extends { start: number; end: number }>(item: T): T[] {
    const start = map(item.start), end = map(item.end)
    return end > start ? [{ ...item, start, end }] : []
  }
  return segments.flatMap(transform).map(segment => {
    if (!segment.words) return segment
    const words = segment.words.flatMap(transform)
    const original = segment.words.map(w => w.text).join(' ')
    // Ne pas écraser une correction manuelle dont l'alignement est inconnu.
    const rebuild = words.length !== segment.words.length &&
      original === segment.text.replace(/\s+/gu, ' ')
    return { ...segment, words, text: rebuild ? words.map(w => w.text).join(' ') : segment.text }
  }).filter(s => s.text.length > 0 || !s.words)
}

export function shiftSegments(segments: Segment[], offsetSeconds: number): Segment[] {
  return retime(segments, t => Math.max(0, t + offsetSeconds))
}

export function cutRange(segments: Segment[], start: number, end: number): Segment[] {
  if (start < 0 || end < start) throw new RangeError('Plage invalide')
  return retime(segments, t => t <= start ? t : t < end ? start : start + (t - end))
}
