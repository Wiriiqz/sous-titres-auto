import { forwardRef } from "react";

interface Props {
  src: string;
  /** Texte affiché en aperçu par-dessus la vidéo. */
  caption?: string | null;
  onTimeUpdate?: (time: number) => void;
  onLoaded?: (duration: number) => void;
  onError?: () => void;
}

export const VideoPlayer = forwardRef<HTMLVideoElement, Props>(function VideoPlayer(
  { src, caption, onTimeUpdate, onLoaded, onError },
  ref,
) {
  return (
    <div className="player">
      <video
        ref={ref}
        src={src}
        controls
        className="player__video"
        onTimeUpdate={(e) => onTimeUpdate?.(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => onLoaded?.(e.currentTarget.duration)}
        onError={onError}
      />
      {/* Aperçu simple. Le rendu stylé (police, couleurs, position) arrive à l'étape M3. */}
      <div className="player__overlay" aria-hidden>
        {caption && <span className="player__caption">{caption}</span>}
      </div>
    </div>
  );
});
