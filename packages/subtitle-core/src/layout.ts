import type { Segment, Word, SubtitleStyle } from './types.js'

const splitter = new Intl.Segmenter('fr', { granularity: 'grapheme' })

function chars(text: string): string[] {
  // Un emoji composé ou une lettre avec diacritique compte pour un caractère.
  return Array.from(splitter.segment(text), part => part.segment)
}

function validate(width: number, lines: number) {
  if (![width, lines].every(n => Number.isInteger(n) && n > 0))
    throw new RangeError('Dimensions de ligne invalides')
}

export function wrapLines(text: string, maxCharsPerLine: number, maxLines: number): string[] {
  validate(maxCharsPerLine, maxLines)
  const lines: string[] = []
  for (const paragraph of text.split(/\r\n?|\n/)) {
    const units = chars(paragraph.trim().replace(/\s+/gu, ' '))
    while (units.length) {
      if (lines.length === maxLines) {
        lines[lines.length - 1] += ' ' + units.join('')
        break
      }
      if (lines.length === maxLines - 1 || units.length <= maxCharsPerLine) {
        lines.push(units.join(''))
        break
      }
      const target = (units.length - 1) / 2
      let cut = 0
      for (let i = 1; i <= maxCharsPerLine; i++) {
        if (units[i] !== ' ') continue
        if (!cut || units.length > 2 * maxCharsPerLine ||
            Math.abs(i - target) <= Math.abs(cut - target)) cut = i
      }
      if (!cut || (units.length <= 2 * maxCharsPerLine && units.length - cut - 1 > maxCharsPerLine))
        cut = maxCharsPerLine
      lines.push(units.splice(0, cut).join('').trimEnd())
      if (units[0] === ' ') units.shift()
    }
  }
  return lines
}

type Options = Pick<SubtitleStyle, 'maxCharsPerLine' | 'maxLines'> & {
  maxDuration?: number
  minGap?: number
}

export function segmentWords(words: Word[], opts: Options): Segment[] {
  const { maxCharsPerLine, maxLines, maxDuration = 6, minGap = 0.5 } = opts
  validate(maxCharsPerLine, maxLines)
  if (!(maxDuration > 0)) throw new RangeError('Durée invalide')
  const limit = maxCharsPerLine * maxLines
  const tokens: Word[] = []
  const sizes: number[] = []
  for (const word of words) {
    const units = chars(word.text.trim().replace(/\s+/gu, ' '))
    // Pour un mot hors gabarit, répartir sa durée sur les fragments.
    const duration = word.end - word.start
    if (!Number.isFinite(duration) || duration < 0) throw new RangeError('Temps invalide')
    const count = Math.max(Math.ceil(units.length / limit), Math.ceil(duration / maxDuration))
    const parts = Math.min(count, units.length)
    for (let i = 0; i < parts; i++) {
      const fragment = units.slice(Math.floor(i * units.length / parts), Math.floor((i + 1) * units.length / parts))
      const text = fragment.join('').trim()
      if (!text) continue
      const start = word.start + duration * i / parts
      const end = i === parts - 1 ? word.end : word.start + duration * (i + 1) / parts
      tokens.push({ ...word, text, start, end: Math.min(end, start + maxDuration) })
      sizes.push(fragment.length)
    }
  }

  const result: Segment[] = []
  for (let i = 0; i < tokens.length;) {
    let length = 0, punctuation = 0, pause = 0, j = i, column = 0, row = 1
    for (; j < tokens.length; j++) {
      const token = tokens[j]
      const size = sizes[j]
      length += size + Number(j > i)
      if (column && column + 1 + size > maxCharsPerLine) { row++; column = 0 }
      column += size + Number(column > 0)
      if (j > i && (row > maxLines || column > maxCharsPerLine || sizes[i] > maxCharsPerLine)) break
      if (length > limit || (j > i && token.end - tokens[i].start > maxDuration)) break
      if (/[.!?,;]["'»”)]*$/u.test(token.text)) punctuation = j + 1
      if (tokens[j + 1]?.start - token.end > minGap) pause = j + 1
      if (/[.!?]["'»”)]*$/u.test(token.text)) { j++; break }
    }
    const next = punctuation || pause || j
    const group = tokens.slice(i, next)
    result.push({
      id: 'seg-' + (result.length + 1), start: group[0].start,
      end: Math.max(...group.map(w => w.end)), words: group,
      text: wrapLines(group.map(w => w.text).join(' '), maxCharsPerLine, maxLines).join('\n')
    })
    i = next
  }
  return result
}
