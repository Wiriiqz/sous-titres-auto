//! Modèles Whisper (format ggml de whisper.cpp), téléchargés au premier usage
//! dans le dossier de données de l'application puis utilisés hors ligne.

use std::path::PathBuf;

use futures_util::StreamExt;
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};
use tokio::io::AsyncWriteExt;

use crate::error::{AppError, AppResult};

pub struct ModelInfo {
    pub id: &'static str,
    pub label: &'static str,
    pub size_mb: u32,
}

/// Modèles multilingues proposés. « base » est le défaut : bon compromis vitesse/qualité sur CPU.
pub const MODELS: &[ModelInfo] = &[
    ModelInfo { id: "tiny", label: "Très rapide", size_mb: 75 },
    ModelInfo { id: "base", label: "Rapide (recommandé)", size_mb: 142 },
    ModelInfo { id: "small", label: "Précis", size_mb: 466 },
    ModelInfo { id: "large-v3-turbo-q5_0", label: "Très précis (lent sans GPU)", size_mb: 547 },
];

const DOWNLOAD_BASE: &str = "https://huggingface.co/ggerganov/whisper.cpp/resolve/main";

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ModelStatus {
    id: String,
    label: String,
    size_mb: u32,
    installed: bool,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct DownloadProgress<'a> {
    id: &'a str,
    downloaded: u64,
    total: Option<u64>,
}

fn find(id: &str) -> AppResult<&'static ModelInfo> {
    MODELS
        .iter()
        .find(|m| m.id == id)
        .ok_or_else(|| AppError::msg(format!("Modèle inconnu : {id}")))
}

pub fn models_dir(app: &AppHandle) -> AppResult<PathBuf> {
    let dir = app.path().app_data_dir()?.join("models");
    std::fs::create_dir_all(&dir)?;
    Ok(dir)
}

pub fn model_path(app: &AppHandle, id: &str) -> AppResult<PathBuf> {
    find(id)?;
    Ok(models_dir(app)?.join(format!("ggml-{id}.bin")))
}

#[tauri::command]
pub fn list_models(app: AppHandle) -> AppResult<Vec<ModelStatus>> {
    MODELS
        .iter()
        .map(|m| {
            Ok(ModelStatus {
                id: m.id.into(),
                label: m.label.into(),
                size_mb: m.size_mb,
                installed: model_path(&app, m.id)?.is_file(),
            })
        })
        .collect()
}

/// Télécharge un modèle. Émet l'événement `model-download-progress`.
/// Écrit d'abord dans un fichier .part pour ne jamais laisser un modèle tronqué.
#[tauri::command]
pub async fn download_model(app: AppHandle, id: String) -> AppResult<()> {
    let dest = model_path(&app, &id)?;
    if dest.is_file() {
        return Ok(());
    }
    let part = dest.with_extension("bin.part");
    let url = format!("{DOWNLOAD_BASE}/ggml-{id}.bin");

    let resp = reqwest::get(&url).await?.error_for_status()?;
    let total = resp.content_length();
    let mut file = tokio::fs::File::create(&part).await?;
    let mut stream = resp.bytes_stream();
    let mut downloaded: u64 = 0;
    let mut last_emit: u64 = 0;

    while let Some(chunk) = stream.next().await {
        let chunk = chunk?;
        file.write_all(&chunk).await?;
        downloaded += chunk.len() as u64;
        if downloaded - last_emit >= 1 << 20 {
            last_emit = downloaded;
            let _ = app.emit("model-download-progress", DownloadProgress { id: &id, downloaded, total });
        }
    }
    file.flush().await?;
    drop(file);

    if let Some(t) = total {
        if downloaded != t {
            let _ = tokio::fs::remove_file(&part).await;
            return Err(AppError::msg("Téléchargement incomplet, réessaie."));
        }
    }
    tokio::fs::rename(&part, &dest).await?;
    let _ = app.emit("model-download-progress", DownloadProgress { id: &id, downloaded, total });
    Ok(())
}
