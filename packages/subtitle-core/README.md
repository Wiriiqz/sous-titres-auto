# @app/subtitle-core

Moteur ESM TypeScript sans dépendance d’exécution. Les temps sont en secondes.
Utiliser un environnement disposant de `Intl.Segmenter` pour compter les graphèmes.

```ts
import { DEFAULT_STYLE, segmentWords, toASS, toSRT } from '@app/subtitle-core'

const style = { ...DEFAULT_STYLE, highlightColor: '#FFCC00' }
const segments = segmentWords([
  { text: 'Bonjour', start: 0, end: 0.6 },
  { text: 'Paris !', start: 0.7, end: 1.3 }
], style)
const srt = toSRT(segments)
const ass = toASS(segments, style, { width: 1920, height: 1080, duration: 2 })
```

- Fournir les mots dans l’ordre chronologique. Les fragments d’un mot trop long se partagent sa durée. Si un seul graphème dépasse la durée maximale, son affichage est plafonné. Pour un texte libre trop long, `wrapLines` conserve le surplus sur la dernière ligne.
- Le SRT conserve texte et temps à la milliseconde. La lecture recrée les identifiants séquentiels. Le format ne stocke ni mots horodatés ni style.
- Le rendu ASS génère un événement par intervalle, pauses comprises, pour ne colorer que le mot actif. Après une correction qui désynchronise le texte et les mots, la surbrillance est désactivée. La boîte ASS remplace le contour.
- `cutRange` retire [début, fin[ et recale les mots. Sans alignement fiable, le texte corrigé d’un segment partiellement coupé est conservé.
- Passer le tableau de `buildBurnInArgs` directement au processus FFmpeg, sans shell. Vérifier la disponibilité du filtre `ass` et de l’encodeur système (`platform` obligatoire, `windows` pour `h264_mf` ou `macos` pour `h264_videotoolbox`).

Depuis la racine, lancer `pnpm install`, puis `pnpm --filter @app/subtitle-core build` et `pnpm --filter @app/subtitle-core test`.
