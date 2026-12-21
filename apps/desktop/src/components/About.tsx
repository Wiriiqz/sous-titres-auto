import { DiagnosticActions } from "./Diagnostic";
import mpl from '../MPL-2.0.txt?raw';
import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { getVersion } from "@tauri-apps/api/app";
import licenses from "../licenses.json";
import "./About.css";

export function About({ home = false }: { home?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [version, setVersion] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const entries = licenses.filter(item =>
    [item.kind, item.name, item.license].join(" ").toLowerCase().includes(query.trim().toLowerCase()));

  async function check() {
    setBusy(true);
    setStatus("Recherche en cours…");
    try {
      setStatus(await invoke<string>("check_update"));
    } catch {
      setStatus("Impossible de vérifier les mises à jour. Réessaie plus tard.");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (home && import.meta.env.PROD && import.meta.env.VITE_CHECK_UPDATES === "true") {
      void check();
    }
  }, [home]);

  return <>
    <button className={home ? "btn about-home" : "btn"} onClick={() => {
      dialog.current?.showModal();
      void getVersion().then(setVersion).catch(() => setVersion("Version indisponible"));
    }}>{status.startsWith("Version ") ? "À propos · Mise à jour disponible" : "À propos"}</button>
    <dialog className="about" ref={dialog} aria-labelledby="about-title">
      <form method="dialog"><button className="btn">Fermer</button></form>
      <h2 id="about-title">Sous-titres Auto <small>{version}</small></h2>
      <p>La transcription reste sur cet ordinateur. Aucune télémétrie.
        Seuls le téléchargement des modèles et la recherche de mises à jour utilisent Internet.</p>
      <button className="btn" disabled={busy} onClick={check}>Vérifier les mises à jour</button>
      <p role="status">{status}</p>
      <DiagnosticActions />
      <h3>Licences tierces</h3>
      <p>Les composants MPL-2.0 sont distribués sans modification. Pour obtenir leurs sources
        et leurs notices, copie l’adresse indiquée sous chaque composant dans ton navigateur.
        Les droits accordés par la MPL restent applicables à ces fichiers.</p>
      <details><summary>Mozilla Public License 2.0</summary>
        <pre style={{whiteSpace: "pre-wrap", userSelect: "text"}}>{mpl}</pre>
      </details>
      <input type="search" aria-label="Rechercher une dépendance ou une licence"
        placeholder="Nom, licence, npm ou Cargo" value={query} onChange={e => setQuery(e.target.value)} />
      <p>{entries.length} résultat(s), outils de développement inclus</p>
      <ul tabIndex={0} aria-label="Composants et sources">
        {entries.map(item => <li key={item.kind + item.name + item.version}>
          <strong>{item.name} {item.version}</strong> · {item.kind} · {item.license}
          <small>{item.source}</small>
        </li>)}
      </ul>
    </dialog>
  </>;
}
