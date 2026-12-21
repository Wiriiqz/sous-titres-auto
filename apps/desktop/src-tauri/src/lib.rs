mod diagnostic;
mod error;
mod export;
mod ffmpeg;
mod models;
mod project;
mod transcribe;
mod updates;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            diagnostic::init(app);
            Ok(())
        })
        .manage(export::ExportState::default())
        .manage(transcribe::TranscribeState::default())
        .invoke_handler(tauri::generate_handler![
            diagnostic::startup_status,
            diagnostic::diagnostic_report,
            diagnostic::open_logs,
            diagnostic::report_ui_error,
            export::export_mp4,
            export::cancel_export,
            project::save_text,
            project::open_project,
            project::preview_ass,
            updates::check_update,
            models::list_models,
            models::download_model,
            transcribe::transcribe,
            transcribe::cancel_transcription,
        ])
        .build(tauri::generate_context!())
        .expect("erreur au lancement de l'application")
        .run(|app, event| {
            if matches!(event, tauri::RunEvent::Exit) {
                diagnostic::finish(app);
            }
        });
}
