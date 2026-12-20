interface Props {
  hovering: boolean;
  error: string | null;
  onPick: () => void;
}

export function ImportScreen({ hovering, error, onPick }: Props) {
  return (
    <div className={`import ${hovering ? "import--hover" : ""}`}>
      <div className="import__box">
        <h1>Ajoute des sous-titres à ta vidéo</h1>
        <p>Tes vidéos restent sur ton ordinateur. Transcription locale, sans filigrane.</p>
        <button className="btn btn--primary" onClick={onPick}>
          Choisir une vidéo
        </button>
        <p className="import__hint">ou glisse un fichier ici (MP4, MOV, MKV, WebM…)</p>
        {error && <p className="import__error">{error}</p>}
      </div>
    </div>
  );
}
