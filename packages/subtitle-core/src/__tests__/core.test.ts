import { describe, expect, it } from 'vitest'
import { buildBurnInArgs, cutRange, DEFAULT_STYLE, formatTimestamp, parseSRT,
  segmentWords, shiftSegments, toASS, toSRT, toVTT, wrapLines } from '../index.js'

const words = ['Ça,', 'va', 'bien?'].map((text, i) => ({ text, start: i, end: i + 0.75 }))
const cue = { id: 'seg-1', start: 0, end: 3, text: 'Ça, va bien?' }
const timed = { ...cue, words }
const video = { width: 1920, height: 1080, duration: 10 }
const opts = { maxCharsPerLine: 10, maxLines: 2 } as const

describe('Découpage', () => {
  it('accepte les entrées vides', () => {
    expect(segmentWords([], opts)).toEqual([])
    expect(wrapLines('  ', 4, 2)).toEqual([])
    expect(parseSRT('')).toEqual([])
    expect(toSRT([])).toBe('')
    expect(toASS([], DEFAULT_STYLE, video)).not.toContain('Dialogue:')
  })
  it('équilibre les lignes et conserve les graphèmes', () => {
    expect(wrapLines('un deux trois six', 14, 2)).toEqual(['un deux', 'trois six'])
    expect(wrapLines('é👩‍💻e\u0301x', 2, 2)).toEqual(['é👩‍💻', 'e\u0301x'])
    expect(wrapLines('abcdefgh', 4, 2)).toEqual(['abcd', 'efgh'])
  })
  it('privilégie la ponctuation puis la pause', () => {
    const input = [...words.slice(0, 2), { text: 'bien', start: 3, end: 4 }]
    expect(segmentWords(input, opts).map(s => [s.id, s.text])).toEqual([
      ['seg-1', 'Ça,'], ['seg-2', 'va'], ['seg-3', 'bien']])
    expect(segmentWords(input, { ...opts, minGap: 2 })).toHaveLength(2)
  })
  it('limite la durée et la longueur sans perdre de lettres', () => {
    const result = segmentWords([{ text: 'abcdefghijk', start: 0, end: 13 }],
      { maxCharsPerLine: 4, maxLines: 1 })
    expect(result.map(s => s.text).join('')).toBe('abcdefghijk')
    expect(result.every(s => s.end - s.start <= 6 && s.text.length <= 4)).toBe(true)
    expect(segmentWords(words, { ...opts, maxDuration: 1 })).toHaveLength(3)
  })
})

describe('Formats', () => {
  it('arrondit avant la retenue et gère les heures', () => {
    expect(formatTimestamp(3661.123, 'srt')).toBe('01:01:01,123')
    expect(formatTimestamp(3599.9999, 'vtt')).toBe('01:00:00.000')
    expect(formatTimestamp(3661.999, 'ass')).toBe('1:01:02.00')
  })
  it('relit le SRT avec BOM, CRLF et lignes supplémentaires', () => {
    const source = [cue, { ...cue, id: 'seg-2', start: 3661.123, end: 3662, text: 'Été\n😀' }]
    expect(parseSRT(toSRT(source))).toEqual(source)
    expect(parseSRT('\uFEFF' + toSRT(source).replaceAll('\n\n', '\n\n\n\n')
      .replaceAll('\n', '\r\n'))).toEqual(source)
  })
  it('produit du WebVTT', () => {
    expect(toVTT([cue])).toBe('WEBVTT\n\n00:00:00.000 --> 00:00:03.000\nÇa, va bien?')
  })
  it.each([['bottom', 2], ['middle', 5], ['top', 8]] as const)('positionne en %s', (position, n) => {
    const ass = toASS([cue], { ...DEFAULT_STYLE, position, primaryColor: '#123456',
      backgroundColor: '#12345680' }, video)
    expect(ass).toContain('PlayResX: 1920\nPlayResY: 1080')
    expect(ass).toContain('&H00563412,&H00563412,&H7F563412')
    expect(ass).toContain(',3,3,0,' + n + ',0,0,60,1')
  })
  it('neutralise les balises et préserve les sauts', () => {
    const ass = toASS([{ ...cue, text: '{x}\\N\nsuite' }], DEFAULT_STYLE, video)
    expect(ass).toContain('\\{x\\}\\\u200BN\\Nsuite')
  })
  it('colore un seul mot puis rétablit la couleur pendant la pause', () => {
    const style = { ...DEFAULT_STYLE, highlightColor: '#FF000080' }
    const ass = toASS([timed], style, video)
    expect(ass).toContain('Ça, {\\1c&H0000FF&\\1a&H7F&}va{\\r} bien?')
    expect(ass).toContain('0:00:00.75,0:00:01.00,Default,,0,0,0,,Ça, va bien?')
    expect(toASS([{ ...timed, text: 'corrigé' }], style, video)).not.toContain('\\1c')
  })
})

it('échappe les deux niveaux du filtre, sans shell', () => {
  const args = buildBurnInArgs({ platform: 'windows', input: 'a b.mp4', assPath: "C:\\Mes vidéos\\l'été.ass", output: 'out.mp4' })
  expect(args).toEqual(['-nostdin', '-protocol_whitelist', 'file', '-i', 'a b.mp4', '-vf', "ass='C\\:/Mes vidéos/l\\'\\''été.ass'",
    '-c:v', 'h264_mf', '-b:v', '8000k', '-pix_fmt', 'yuv420p',
    '-map', '0:v:0', '-map', '0:a:0?', '-c:a', 'aac', '-y', 'out.mp4'])
})

it('décale les mots, borne à zéro et conserve la source', () => {
  const shifted = shiftSegments([timed], -1)
  expect(shifted[0].words?.[0]).toEqual({ text: 'va', start: 0, end: 0.75 })
  expect(shifted[0].text).toBe('va bien?')
  expect(timed.words).toHaveLength(3)
})

it('supprime, raccourcit et recale les segments et les mots', () => {
  const result = cutRange([timed, { ...cue, start: 1, end: 2 }, { ...cue, start: 4, end: 5 }], 1, 2)
  expect(result).toHaveLength(2)
  expect(result[0]).toMatchObject({ start: 0, end: 2, text: 'Ça, bien?' })
  expect(result[0].words?.[1].start).toBe(1)
  expect(result[1]).toMatchObject({ start: 3, end: 4 })
})

it('sélectionne VideoToolbox et refuse les sources réseau', () => {
  const options = { platform: 'macos', input: 'a.mov', assPath: 'a.ass', output: 'b.mp4' } as const
  expect(buildBurnInArgs(options)).toContain('h264_videotoolbox')
  expect(() => buildBurnInArgs({ ...options, input: 'https://exemple.com/a' })).toThrow(/local/)
})
