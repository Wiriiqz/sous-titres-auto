/** Toutes les dates et durées sont en secondes. */
export interface Word {
  text: string
  start: number
  end: number
  confidence?: number
}

export interface Segment {
  id: string
  start: number
  end: number
  text: string
  words?: Word[]
}

export interface SubtitleStyle {
  fontFamily: string
  fontSize: number
  bold: boolean
  italic: boolean
  primaryColor: string
  outlineColor: string
  outlineWidth: number
  backgroundColor?: string
  shadow: number
  position: 'bottom' | 'middle' | 'top'
  marginV: number
  maxCharsPerLine: number
  maxLines: 1 | 2
  uppercase: boolean
  highlightColor?: string
}

export interface VideoInfo {
  width: number
  height: number
  duration: number
}

export const DEFAULT_STYLE: SubtitleStyle = {
  fontFamily: 'Arial', fontSize: 48, bold: false, italic: false,
  primaryColor: '#FFFFFF', outlineColor: '#000000', outlineWidth: 3,
  shadow: 0, position: 'bottom', marginV: 60,
  maxCharsPerLine: 42, maxLines: 2, uppercase: false
}
