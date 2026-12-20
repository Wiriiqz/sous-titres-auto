export function buildBurnInArgs(opts: {
  input: string
  assPath: string
  output: string
  platform: 'windows' | 'macos'
  bitrateKbps?: number
}): string[] {
  const { input, assPath, output, platform, bitrateKbps = 8000 } = opts
  if (platform !== 'windows' && platform !== 'macos')
    throw new Error('Aucun encodeur système disponible pour cette plateforme.')
  if (!Number.isSafeInteger(bitrateKbps) || bitrateKbps <= 0)
    throw new Error('Débit vidéo invalide.')
  for (const file of [input, assPath, output]) {
    if (!file || /^(?:[a-z][\w+.-]*:(?![\\/])|[\\/]{2})/i.test(file) ||
        (/^[a-z][\w+.-]*:/i.test(file) && !/^[a-z]:[\\/]/i.test(file)))
      throw new Error('Sélectionne un fichier local.')
  }
  const encoder = platform === 'windows' ? 'h264_mf' : 'h264_videotoolbox'
  // Deux analyses successives : options du filtre, puis graphe FFmpeg.
  // Les guillemets simples du graphe protègent espaces, virgules et crochets.
  const path = assPath.replaceAll('\\', '/').replace(/[:']/g, '\\$&')
  const filter = "ass='" + path.replaceAll("'", "'\\''") + "'"
  return ['-nostdin', '-protocol_whitelist', 'file', '-i', input, '-vf', filter,
    '-c:v', encoder, '-b:v', bitrateKbps + 'k', '-pix_fmt', 'yuv420p',
    '-map', '0:v:0', '-map', '0:a:0?', '-c:a', 'aac', '-y', output]
}
