import { forwardRef } from "react";

interface Props {
  src: string;
  onTimeUpdate?: (time: number) => void;
  onLoaded?: (duration: number) => void;
  onError?: () => void;
}

export const VideoPlayer = forwardRef<HTMLVideoElement, Props>(function VideoPlayer(
  { src, onTimeUpdate, onLoaded, onError },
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
      {/* Les sous-titres en aperçu viendront se superposer ici (étape M3). */}
      <div className="player__overlay" aria-hidden />
    </div>
  );
});
