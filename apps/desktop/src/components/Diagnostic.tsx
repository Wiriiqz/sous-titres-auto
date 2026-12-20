import { Component, useEffect, useRef, useState, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import { report, Startup, type Status } from "../lib/diagnostic";
import "./Diagnostic.css";

function OpenLogs() {
  const [failed, setFailed] = useState(false);
  return (
    <>
      <button
        className="btn"
        onClick={async () => {
          try {
            await invoke("open_logs");
            setFailed(false);
          } catch {
            setFailed(true);
          }
        }}
      >
        Ouvrir le dossier des journaux
      </button>
      {failed && (
        <p role="alert">Impossible d’ouvrir le dossier des journaux.</p>
      )}
    </>
  );
}

export function DiagnosticActions() {
  const [notice, setNotice] = useState("");
  const [manual, setManual] = useState("");
  async function copy() {
    setManual("");
    setNotice("");
    const data = invoke<string>("diagnostic_report");
    try {
      // WebKit demande que l'écriture commence pendant le clic.
      if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
        const blob = data.then(
          (text) => new Blob([text], { type: "text/plain" }),
        );
        await navigator.clipboard.write([
          new ClipboardItem({ "text/plain": blob }),
        ]);
      } else {
        const text = await data;
        await navigator.clipboard.writeText(text);
      }
      setNotice("Diagnostic copié. Aucun envoi automatique.");
    } catch {
      report("PressePapier");
      const content = await data.catch(() => "");
      setManual(content);
      setNotice(
        content
          ? "Copie automatique indisponible. Sélectionne et copie le texte ci-dessous."
          : "Impossible de préparer le diagnostic.",
      );
    }
  }
  return (
    <section className="diagnostic">
      <h3>Diagnostic local</h3>
      <p>
        La copie inclut la configuration et les 50 dernières lignes du journal.
        Les noms de fichiers vidéo peuvent y figurer. Relis le contenu avant de
        le partager.
      </p>
      <div className="diagnostic-actions">
        <button className="btn btn--primary" onClick={copy}>
          Copier le diagnostic
        </button>
        <OpenLogs />
      </div>
      <p role="status">{notice}</p>
      {manual && (
        <textarea
          aria-label="Diagnostic à copier"
          value={manual}
          readOnly
          onFocus={(e) => e.target.select()}
        />
      )}
    </section>
  );
}

class ErrorBoundary extends Component<{ children: ReactNode }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    report("Interface");
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="diagnostic-fallback">
        <h1>L’interface s’est interrompue.</h1>
        <p>Copie le diagnostic avant de redémarrer l’application.</p>
        <DiagnosticActions />
      </main>
    );
  }
}

export function StartupCheck({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [failed, setFailed] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    let active = true;
    void invoke<Status>("startup_status")
      .then((result) => {
        if (active) setStatus(result);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    if (failed || status?.previousCrash || status?.logAvailable === false) {
      dialog.current?.showModal();
    }
  }, [failed, status]);
  return (
    <Startup.Provider value={status}>
      <dialog
        ref={dialog}
        className="diagnostic-alert"
        aria-labelledby="diagnostic-title"
      >
        <h2 id="diagnostic-title">
          {status?.previousCrash
            ? "L’application s’est fermée de façon inattendue."
            : "Diagnostic local indisponible"}
        </h2>
        {status?.previousCrash && (
          <p>
            La dernière session s’est interrompue avant sa fermeture normale. Si
            cela se reproduit, utilise « Copier le diagnostic » dans « À propos
            » pour faciliter la recherche de la cause.
          </p>
        )}
        {failed && (
          <p>
            Impossible de vérifier le processeur. La transcription reste
            désactivée par précaution. Relance l’application.
          </p>
        )}
        {status?.logAvailable === false && (
          <p>
            Impossible d’écrire le journal. Vérifie les droits du dossier et
            l’espace disponible.
          </p>
        )}
        <div className="diagnostic-actions">
          <OpenLogs />
          <button
            className="btn btn--primary"
            onClick={() => dialog.current?.close()}
          >
            Continuer
          </button>
        </div>
      </dialog>
      <ErrorBoundary>{children}</ErrorBoundary>
    </Startup.Provider>
  );
}
