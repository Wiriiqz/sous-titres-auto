use crate::error::{AppError, AppResult};
use tauri_plugin_updater::UpdaterExt;

// La configuration est intégrée à la compilation. Le client ne peut pas
// fournir son propre serveur ou remplacer la clé depuis la WebView.
#[tauri::command]
pub async fn check_update(app: tauri::AppHandle) -> AppResult<String> {
    let (Some(key), Some(endpoint)) = (
        option_env!("UPDATER_PUBLIC_KEY"),
        option_env!("UPDATER_URL"),
    ) else {
        return Ok("Les mises à jour ne sont pas configurées pour cette version.".into());
    };
    let invalid = || AppError::msg("Configuration de mise à jour invalide.");
    let url = tauri::Url::parse(endpoint).map_err(|_| invalid())?;
    if key.trim().is_empty() || url.scheme() != "https" || url.host_str().is_none() {
        return Err(invalid());
    }
    let updater = app
        .updater_builder()
        .pubkey(key)
        .endpoints(vec![url])
        .map_err(|_| invalid())?
        .timeout(std::time::Duration::from_secs(15))
        .build()
        .map_err(|_| invalid())?;
    match updater
        .check()
        .await
        .map_err(|_| AppError::msg("Vérification impossible. Vérifie ta connexion et réessaie."))?
    {
        Some(update) => Ok(format!("Version {} disponible.", update.version)),
        None => Ok("Ta version est à jour.".into()),
    }
}
