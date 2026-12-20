import type { Segment, SubtitleStyle, VideoInfo } from './types.js'
import { formatTimestamp } from './formats.js'
import { wrapLines } from './layout.js'

function color(hex: string): string {
  if (!/^#[\da-f]{6}([\da-f]{2})?$/i.test(hex)) throw new RangeError('Couleur invalide')
  // ASS stocke la transparence (00 = opaque), puis bleu, vert, rouge.
  const alpha = 255 - parseInt(hex.slice(7) || 'ff', 16)
  return ('&H' + alpha.toString(16).padStart(2, '0') + hex.slice(5, 7) +
    hex.slice(3, 5) + hex.slice(1, 3)).toUpperCase()
}

function escapeText(text: string): string {
  // Un espace sans chasse empêche libass de lire un antislash littéral comme \N, \n ou \h.
  return text.replaceAll('\\', '\\\u200B').replace(/[{}]/g, '\\$&').replace(/\r\n?|\n/g, '\\N')
}

function events(segment: Segment, style: SubtitleStyle): string[] {
  const { start, end, words } = segment
  const lines = wrapLines(segment.text, style.maxCharsPerLine, style.maxLines).join('\n')
  if (!lines) return []
  const render = (s: string) => escapeText(style.uppercase ? s.toUpperCase() : s)
  const result: string[] = []
  function emit(from: number, to: number, text: string) {
    const a = formatTimestamp(from, 'ass'), b = formatTimestamp(to, 'ass')
    if (to > from && a !== b) result.push('Dialogue: 0,' + a + ',' + b + ',Default,,0,0,0,,' + text)
  }

  // Si les corrections ont désynchronisé les mots, privilégier le texte édité.
  const plain = render(lines)
  if (!style.highlightColor || !words?.length ||
      lines.replace(/\s/gu, '') !== words.map(w => w.text).join('').replace(/\s/gu, '')) {
    emit(start, end, plain)
    return result
  }

  const highlight = color(style.highlightColor)
  const tag = '{\\1c&H' + highlight.slice(4) + '&\\1a' + highlight.slice(0, 4) + '&}'
  let cursor = start, index = 0
  for (const word of words) {
    while (index < lines.length && /\s/u.test(lines[index])) index++
    const offset = index
    // Un retour de ligne peut tomber au milieu d'un mot très long.
    let remaining = word.text.replace(/\s/gu, '').length
    if (!remaining) continue
    while (remaining && index < lines.length) {
      if (!/\s/u.test(lines[index++])) remaining--
    }
    const from = Math.max(cursor, word.start), to = Math.min(end, word.end)
    if (to <= from) continue
    emit(cursor, from, plain)
    emit(from, to, render(lines.slice(0, offset)) + tag + render(lines.slice(offset, index)) +
      '{\\r}' + render(lines.slice(index)))
    cursor = to
  }
  emit(cursor, end, plain)
  return result
}

export function toASS(segments: Segment[], style: SubtitleStyle, video: VideoInfo): string {
  const alignment = { bottom: 2, middle: 5, top: 8 }[style.position]
  const primary = color(style.primaryColor)
  const font = style.fontFamily.replace(/[,\r\n]/g, ' ')
  // BorderStyle 3 utilise OutlineColour pour remplir la boîte.
  const fields = ['Default', font, style.fontSize, primary, primary,
    color(style.backgroundColor ?? style.outlineColor), '&H80000000',
    style.bold ? -1 : 0, style.italic ? -1 : 0, 0, 0, 100, 100, 0, 0,
    style.backgroundColor ? 3 : 1, style.outlineWidth, style.shadow, alignment, 0, 0, style.marginV, 1]
  return [
    '[Script Info]', 'ScriptType: v4.00+', 'PlayResX: ' + video.width, 'PlayResY: ' + video.height,
    'WrapStyle: 2', 'ScaledBorderAndShadow: yes', '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    'Style: ' + fields.join(','), '',
    '[Events]', 'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
    ...segments.flatMap(segment => events(segment, style)), ''
  ].join('\n')
}
