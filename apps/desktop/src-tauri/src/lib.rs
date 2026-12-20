mod project;
mod updates;
mod error;
mod ffmpeg;
mod models;
mod transcribe;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_dialog::init())
        .manage(transcribe::TranscribeState::default())
        .invoke_handler(tauri::generate_handler![
            project::save_text,
            project::open_project,
            project::preview_ass,
            updates::check_update,
            models::list_models,
            models::download_model,
            transcribe::transcribe,
            transcribe::cancel_transcription,
        ])
        .run(tauri::generate_context!())
        .expect("erreur au lancement de l'application");
}
