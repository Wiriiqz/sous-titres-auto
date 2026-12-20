import type { Segment } from './types.js'

export function formatTimestamp(seconds: number, format: 'srt' | 'vtt' | 'ass'): string {
  const ass = format === 'ass'
  const scale = ass ? 100 : 1000
  const ticks = Math.round(Math.max(0, seconds) * scale)
  const whole = Math.floor(ticks / scale)
  const pad = (n: number, width = 2) => String(n).padStart(width, '0')
  return [pad(Math.floor(whole / 3600), ass ? 1 : 2), pad(Math.floor(whole / 60) % 60),
    pad(whole % 60)].join(':') + (format === 'srt' ? ',' : '.') + pad(ticks % scale, ass ? 2 : 3)
}

function serialize(segments: Segment[], format: 'srt' | 'vtt'): string {
  return segments.map(({ start, end, text }, i) => {
    const time = formatTimestamp(start, format) + ' --> ' + formatTimestamp(end, format)
    if (format === 'srt') return [i + 1, time, text].join('\n')
    return time + '\n' + text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  }).join('\n\n')
}

export const toSRT = (segments: Segment[]): string => serialize(segments, 'srt')
export const toVTT = (segments: Segment[]): string => 'WEBVTT\n\n' + serialize(segments, 'vtt')

function seconds(value: string) {
  const [h, m, s, ms] = value.split(/[:,.]/).map(Number)
  return ((h * 3600 + m * 60 + s) * 1000 + ms) / 1000
}

export function parseSRT(input: string): Segment[] {
  const lines = input.replace(/^\uFEFF/, '').split(/\r\n?|\n/)
  const timing = /^\s*(\d+:\d\d:\d\d[,.]\d{3})\s*-->\s*(\d+:\d\d:\d\d[,.]\d{3})/
  const segments: Segment[] = []
  for (let i = 0; i < lines.length; i++) {
    const match = timing.exec(lines[i])
    if (!match) continue
    const body: string[] = []
    while (i + 1 < lines.length && lines[i + 1].trim() && !timing.test(lines[i + 1]))
      body.push(lines[++i])
    segments.push({ id: 'seg-' + (segments.length + 1), start: seconds(match[1]),
      end: seconds(match[2]), text: body.join('\n') })
  }
  return segments
}
