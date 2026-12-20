import { useEffect, useState } from "react";
import { getCurrentWebview } from "@tauri-apps/api/webview";

/**
 * Écoute les fichiers glissés-déposés sur la fenêtre (événement natif de Tauri,
 * qui donne le vrai chemin du fichier, contrairement au glisser-déposer HTML).
 */
export function useFileDrop(onDrop: (paths: string[]) => void): boolean {
  const [hovering, setHovering] = useState(false);

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let cancelled = false;
    getCurrentWebview()
      .onDragDropEvent((event) => {
        const { payload } = event;
        if (payload.type === "enter" || payload.type === "over") setHovering(true);
        else if (payload.type === "leave") setHovering(false);
        else if (payload.type === "drop") {
          setHovering(false);
          onDrop(payload.paths);
        }
      })
      .then((fn) => {
        if (cancelled) fn();
        else unlisten = fn;
      });
    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, [onDrop]);

  return hovering;
}
