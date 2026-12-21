import { createContext } from "react";
import { invoke } from "@tauri-apps/api/core";

export interface Status {
  previousCrash: boolean;
  canTranscribe: boolean;
  logAvailable: boolean;
}

export const Startup = createContext<Status | null>(null);

// Ne jamais transférer de texte libre, de pile JS ni d'URL au journal.
export function report(
  kind:
    | "Script"
    | "Promesse"
    | "Lecture"
    | "Projet"
    | "Export"
    | "PressePapier"
    | "Interface"
    | "Progression",
) {
  void invoke("report_ui_error", { kind }).catch(() => {});
}
