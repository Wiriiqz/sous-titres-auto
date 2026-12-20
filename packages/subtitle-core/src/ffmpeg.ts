export function buildBurnInArgs(opts: {
  input: string
  assPath: string
  output: string
  crf?: number
  preset?: string
}): string[] {
  const { input, assPath, output, crf = 20, preset = 'medium' } = opts
  // Deux analyses successives : options du filtre, puis graphe FFmpeg.
  // Les guillemets simples du graphe protègent espaces, virgules et crochets.
  const path = assPath.replaceAll('\\', '/').replace(/[:']/g, '\\$&')
  const filter = "ass='" + path.replaceAll("'", "'\\''") + "'"
  return ['-i', input, '-vf', filter, '-c:v', 'libx264', '-crf', String(crf),
    '-preset', preset, '-c:a', 'copy', '-y', output]
}
