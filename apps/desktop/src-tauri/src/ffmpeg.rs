//! Accès à ffmpeg. En production, ffmpeg est embarqué à côté de l'exécutable
//! (sidecar Tauri). En développement, on prend celui du PATH ou la variable
//! d'environnement SOUS_TITRES_FFMPEG.

use std::io::Read;
use std::path::PathBuf;
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};

use crate::error::{AppError, AppResult};

pub const SAMPLE_RATE: usize = 16_000;

fn exe_name() -> &'static str {
    if cfg!(windows) { "ffmpeg.exe" } else { "ffmpeg" }
}

pub fn locate() -> AppResult<PathBuf> {
    if let Some(p) = std::env::var_os("SOUS_TITRES_FFMPEG") {
        return Ok(PathBuf::from(p));
    }
    if let Some(dir) = std::env::current_exe().ok().and_then(|e| e.parent().map(PathBuf::from)) {
        let bundled = dir.join(exe_name());
        if bundled.is_file() {
            return Ok(bundled);
        }
    }
    let path = std::env::var_os("PATH").unwrap_or_default();
    std::env::split_paths(&path)
        .map(|d| d.join(exe_name()))
        .find(|p| p.is_file())
        .ok_or_else(|| AppError::msg("ffmpeg est introuvable. Réinstalle l'application."))
}

pub fn command() -> AppResult<Command> {
    #[allow(unused_mut)]
    let mut cmd = Command::new(locate()?);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    Ok(cmd)
}

/// Décode la piste audio d'une vidéo en PCM mono 16 kHz (format attendu par Whisper).
pub fn extract_audio(video: &str, cancel: &AtomicBool) -> AppResult<Vec<f32>> {
    let mut child = command()?
        .args(["-nostdin", "-hide_banner", "-loglevel", "error", "-i"])
        .arg(video)
        .args(["-vn", "-ac", "1", "-ar", &SAMPLE_RATE.to_string(), "-f", "f32le", "-"])
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()?;

    let mut stdout = child.stdout.take().expect("stdout est piped");
    let mut stderr = child.stderr.take().expect("stderr est piped");
    // Lire stderr dans un fil séparé pour éviter un blocage si ffmpeg écrit beaucoup.
    let err_reader = std::thread::spawn(move || {
        let mut s = String::new();
        let _ = stderr.read_to_string(&mut s);
        s
    });

    let mut bytes = Vec::new();
    let mut buf = vec![0u8; 1 << 16];
    loop {
        if cancel.load(Ordering::Relaxed) {
            let _ = child.kill();
            let _ = child.wait();
            return Err(AppError::Cancelled);
        }
        let n = stdout.read(&mut buf)?;
        if n == 0 {
            break;
        }
        bytes.extend_from_slice(&buf[..n]);
    }
    let status = child.wait()?;
    let stderr = err_reader.join().unwrap_or_default();
    if !status.success() {
        return Err(AppError::msg(format!(
            "Impossible de lire l'audio de la vidéo. {}",
            stderr.lines().last().unwrap_or("")
        )));
    }
    if bytes.is_empty() {
        return Err(AppError::msg("Cette vidéo ne contient pas de piste audio."));
    }
    Ok(bytes
        .chunks_exact(4)
        .map(|c| f32::from_le_bytes([c[0], c[1], c[2], c[3]]))
        .collect())
}
