use crate::{
    error::{AppError, AppResult},
    ffmpeg, project,
};
use std::{
    io::{BufRead, BufReader},
    path::Path,
    process::Stdio,
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, Ordering},
    },
    time::Duration,
};
use tauri::Emitter;

#[derive(Default)]
pub struct ExportState(Mutex<Option<Arc<AtomicBool>>>);

#[tauri::command]
pub fn cancel_export(state: tauri::State<'_, ExportState>) {
    if let Ok(guard) = state.0.lock() {
        if let Some(flag) = guard.as_ref() {
            flag.store(true, Ordering::Relaxed)
        }
    }
}

#[derive(serde::Deserialize)]
pub struct Job {
    input: String,
    ass: String,
    duration: f64,
}

fn percent(line: &str, duration: f64) -> Option<u8> {
    let micros = line.strip_prefix("out_time_us=")?.parse::<u64>().ok()?;
    Some((micros as f64 / 10000. / duration).min(99.) as u8)
}

fn encode(
    job: Job,
    output: &Path,
    cancel: &AtomicBool,
    progress: impl Fn(u8) + Send + 'static,
) -> AppResult<()> {
    let source = Path::new(&job.input);
    if !project::local(source)
        || !source.is_file()
        || !job.duration.is_finite()
        || job.duration <= 0.
    {
        return Err(AppError::msg("Vidéo locale ou durée invalide."));
    }
    if output.exists() && std::fs::canonicalize(source)? == std::fs::canonicalize(output)? {
        return Err(AppError::msg(
            "Choisis un nom différent de la vidéo originale.",
        ));
    }
    let dir = tempfile::tempdir()?;
    std::fs::write(dir.path().join("captions.ass"), job.ass)?;
    let tmp = tempfile::Builder::new()
        .suffix(".mp4")
        .tempfile_in(
            output
                .parent()
                .ok_or_else(|| AppError::msg("Dossier inaccessible."))?,
        )?
        .into_temp_path();
    let encoder = if cfg!(target_os = "macos") {
        "h264_videotoolbox"
    } else {
        "h264_mf"
    };
    let mut cmd = ffmpeg::command()?;
    cmd.current_dir(dir.path())
        .args([
            "-nostdin",
            "-loglevel",
            "error",
            "-nostats",
            "-progress",
            "pipe:1",
            "-protocol_whitelist",
            "file",
            "-i",
        ])
        .arg(source)
        .args([
            "-map",
            "0:v:0",
            "-map",
            "0:a:0?",
            "-vf",
            "pad=ceil(iw/2)*2:ceil(ih/2)*2,ass=captions.ass",
            "-pix_fmt",
            "yuv420p",
            "-c:v",
            encoder,
            "-b:v",
            "8000k",
            "-c:a",
            "aac",
            "-movflags",
            "+faststart",
            "-y",
        ])
        .arg(&tmp)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());
    if cancel.load(Ordering::Relaxed) {
        return Err(AppError::Cancelled);
    }
    let mut child = cmd.spawn()?;
    let Some(pipe) = child.stdout.take() else {
        let _ = child.kill();
        let _ = child.wait();
        return Err(AppError::msg("Progression indisponible."));
    };
    let reader = std::thread::Builder::new().spawn(move || {
        for line in BufReader::new(pipe).lines().map_while(Result::ok) {
            if let Some(p) = percent(&line, job.duration) {
                progress(p)
            }
        }
        progress
    });
    let reader = match reader {
        Ok(reader) => reader,
        Err(e) => {
            let _ = child.kill();
            let _ = child.wait();
            return Err(e.into());
        }
    };
    let status = loop {
        if cancel.load(Ordering::Relaxed) {
            let _ = child.kill();
            let _ = child.wait();
            let _ = reader.join();
            return Err(AppError::Cancelled);
        }
        if let Some(status) = child.try_wait()? {
            break status;
        }
        std::thread::sleep(Duration::from_millis(100));
    };
    let report = reader
        .join()
        .map_err(|_| AppError::msg("Suivi d’export interrompu."))?;
    if !status.success() || tmp.metadata()?.len() == 0 {
        return Err(AppError::msg(format!(
            "Échec de l’export MP4. Vérifie l’espace libre, le filtre ASS et l’encodeur système {encoder}."
        )));
    }
    if cancel.load(Ordering::Relaxed) {
        return Err(AppError::Cancelled);
    }
    tmp.persist(output).map_err(|e| e.error)?;
    report(100);
    Ok(())
}

#[tauri::command]
pub async fn export_mp4(
    app: tauri::AppHandle,
    state: tauri::State<'_, ExportState>,
    job: Job,
) -> AppResult<bool> {
    let flag = Arc::new(AtomicBool::new(false));
    {
        let mut active = state
            .0
            .lock()
            .map_err(|_| AppError::msg("Export indisponible."))?;
        if active.is_some() {
            return Err(AppError::msg("Un export est déjà en cours."));
        }
        *active = Some(flag.clone());
    }
    let result = tauri::async_runtime::spawn_blocking(move || {
        let Some(output) = project::destination(&app, "mp4")? else {
            return Ok(false);
        };
        encode(job, &output, &flag, move |p| {
            let _ = app.emit("export-progress", p);
        })?;
        Ok(true)
    })
    .await;
    if let Ok(mut active) = state.0.lock() {
        *active = None
    }
    result.map_err(|_| AppError::msg("Export interrompu."))?
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn progress_waits_for_commit() {
        assert_eq!(percent("out_time_us=500000", 1.), Some(50));
        assert_eq!(percent("out_time_us=1000000", 1.), Some(99));
        assert_eq!(percent("out_time_us=N/A", 1.), None);
    }
    #[test]
    fn real_export_when_configured() {
        let Ok(input) = std::env::var("EXPORT_TEST_VIDEO") else {
            return;
        };
        let dir = tempfile::tempdir().unwrap();
        let target = dir.path().join("l'été.mp4");
        let job = || Job {
            input: input.clone(),
            ass: std::fs::read_to_string(std::env::var("EXPORT_TEST_ASS").unwrap()).unwrap(),
            duration: 310.,
        };
        let stop = AtomicBool::new(true);
        assert!(matches!(
            encode(job(), &target, &stop, |_| {}),
            Err(AppError::Cancelled)
        ));
        assert!(!target.exists());
        stop.store(false, Ordering::Relaxed);
        encode(job(), &target, &stop, |_| {}).unwrap();
        assert!(target.metadata().unwrap().len() > 1024);
    }
}
