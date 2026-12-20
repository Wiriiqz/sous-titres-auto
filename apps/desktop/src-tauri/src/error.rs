use serde::{Serialize, Serializer};

/// Erreur renvoyée à l'interface. Le message est affiché tel quel, donc en français.
#[derive(Debug, thiserror::Error)]
pub enum AppError {
    #[error("{0}")]
    Message(String),
    #[error("Opération annulée.")]
    Cancelled,
    #[error("Accès au fichier impossible. Vérifie les droits de lecture et l’espace disponible.")]
    Io(#[from] std::io::Error),
    #[error("Téléchargement impossible. Vérifie ta connexion et réessaie.")]
    Http(#[from] reqwest::Error),
    #[error("Transcription impossible. Essaie un modèle plus petit ou vérifie la piste audio.")]
    Whisper(#[from] whisper_rs::WhisperError),
    #[error("Impossible d’accéder aux données de l’application.")]
    Tauri(#[from] tauri::Error),
}

impl AppError {
    pub fn msg(s: impl Into<String>) -> Self {
        AppError::Message(s.into())
    }
}

impl Serialize for AppError {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        // Point de sortie commun à toutes les commandes Tauri. Les erreurs
        // brutes peuvent contenir une URL, un chemin privé ou du texte.
        let message = self.to_string();
        let detail = match self {
            Self::Io(e) => format!(" ({:?})", e.kind()),
            Self::Http(e) => e
                .status()
                .map(|status| format!(" (HTTP {})", status.as_u16()))
                .unwrap_or_default(),
            Self::Whisper(whisper_rs::WhisperError::GenericError(code)) => {
                format!(" (code {code})")
            }
            _ => String::new(),
        };
        crate::diagnostic::record(&format!("Erreur | {message}{detail}"));
        serializer.serialize_str(&message)
    }
}

pub type AppResult<T> = Result<T, AppError>;
