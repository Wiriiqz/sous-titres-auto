use crate::{
    error::{AppError, AppResult},
    ffmpeg,
};
use std::io::Write;
use tauri_plugin_dialog::DialogExt;

pub fn destination(app: &tauri::AppHandle, ext: &str) -> AppResult<Option<std::path::PathBuf>> {
    let Some(file) = app
        .dialog()
        .file()
        .add_filter(ext, &[ext])
        .set_file_name(format!("Sous-titres.{ext}"))
        .blocking_save_file()
    else {
        return Ok(None);
    };
    let path = file
        .into_path()
        .map_err(|_| AppError::msg("Choisis un dossier local."))?;
    if !local(&path)
        || !path
            .extension()
            .is_some_and(|x| x.eq_ignore_ascii_case(ext))
    {
        return Err(AppError::msg(format!(
            "Choisis un fichier local avec l’extension .{ext}."
        )));
    }
    Ok(Some(path))
}

pub fn local(path: &std::path::Path) -> bool {
    let name = path.to_string_lossy();
    path.is_absolute() && !name.starts_with(r"\\") && !name.starts_with("//")
}

#[tauri::command]
pub async fn save_text(app: tauri::AppHandle, ext: String, contents: String) -> AppResult<bool> {
    if !matches!(ext.as_str(), "stproj" | "srt" | "vtt") {
        return Err(AppError::msg("Format non pris en charge."));
    }
    crate::diagnostic::record(&format!("Export {ext} | choix de la destination"));
    let Some(path) = destination(&app, &ext)? else {
        crate::diagnostic::record(&format!("Export {ext} | annulé"));
        return Ok(false);
    };
    let mut tmp = tempfile::NamedTempFile::new_in(
        path.parent()
            .ok_or_else(|| AppError::msg("Dossier invalide."))?,
    )?;
    crate::diagnostic::record(&format!("Export {ext} | écriture"));
    tmp.write_all(contents.as_bytes())?;
    tmp.persist(path).map_err(|e| e.error)?;
    crate::diagnostic::record(&format!("Export {ext} | terminé"));
    Ok(true)
}

#[tauri::command]
pub async fn open_project(app: tauri::AppHandle) -> AppResult<Option<String>> {
    let Some(file) = app
        .dialog()
        .file()
        .add_filter("Projet", &["stproj"])
        .blocking_pick_file()
    else {
        return Ok(None);
    };
    let path = file
        .into_path()
        .map_err(|_| AppError::msg("Projet inaccessible."))?;
    if !local(&path)
        || !path
            .extension()
            .is_some_and(|x| x.eq_ignore_ascii_case("stproj"))
        || path.metadata()?.len() > 64 * 1024 * 1024
    {
        return Err(AppError::msg(
            "Choisis un projet local .stproj de moins de 64 Mo.",
        ));
    }
    Ok(Some(std::fs::read_to_string(path)?))
}

// Le même moteur libass que l'export dessine l'image transparente à l'arrêt.
#[tauri::command]
pub async fn preview_ass(
    ass: String,
    width: u32,
    height: u32,
    time: f64,
) -> AppResult<tauri::ipc::Response> {
    if !(1..=8192).contains(&width)
        || !(1..=8192).contains(&height)
        || !time.is_finite()
        || time < 0.
        || ass.len() > 100000
    {
        return Err(AppError::msg("Dimensions ou sous-titres invalides."));
    }
    tauri::async_runtime::spawn_blocking(move || {
        let dir = tempfile::tempdir()?;
        std::fs::write(dir.path().join("preview.ass"), ass)?;
        let frame = ffmpeg::command()?
            .current_dir(dir.path())
            .args([
                "-nostdin",
                "-loglevel",
                "error",
                "-f",
                "lavfi",
                "-i",
                &format!("color=black@0:s={width}x{height},format=rgba"),
                "-vf",
                &format!(
                    "settb=1/1000,setpts={},ass=preview.ass:alpha=1,setpts=0",
                    (time * 1000.).round()
                ),
                "-frames:v",
                "1",
                "-c:v",
                "png",
                "-f",
                "image2pipe",
                "pipe:1",
            ])
            .output()?;
        if !frame.status.success() || frame.stdout.is_empty() {
            return Err(AppError::msg("Aperçu ASS indisponible."));
        }
        Ok(tauri::ipc::Response::new(frame.stdout))
    })
    .await
    .map_err(|_| AppError::msg("Aperçu interrompu."))?
}
