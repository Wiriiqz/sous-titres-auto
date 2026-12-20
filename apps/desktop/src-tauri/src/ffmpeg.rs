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
    if cfg!(windows) {
        "ffmpeg.exe"
    } else {
        "ffmpeg"
    }
}

pub fn locate() -> AppResult<PathBuf> {
    #[cfg(any(debug_assertions, test))]
    if let Some(p) = std::env::var_os("SOUS_TITRES_FFMPEG") {
        return Ok(PathBuf::from(p));
    }
    if let Some(dir) = std::env::current_exe()
        .ok()
        .and_then(|e| e.parent().map(PathBuf::from))
    {
        let bundled = dir.join(exe_name());
        if bundled.is_file() {
            return Ok(bundled);
        }
    }
    if !cfg!(any(debug_assertions, test)) {
        return Err(AppError::msg(
            "FFmpeg est absent. Réinstalle l’application.",
        ));
    }
    let path = std::env::var_os("PATH").unwrap_or_default();
    std::env::split_paths(&path)
        .map(|d| d.join(exe_name()))
        .find(|p| p.is_file())
        .ok_or_else(|| AppError::msg("ffmpeg est introuvable. Réinstalle l'application."))
}

#[cfg(any(test, not(debug_assertions)))]
fn distribution_allowed(version: &str) -> bool {
    let Some(config) = version
        .lines()
        .find_map(|line| line.trim().strip_prefix("configuration:"))
    else {
        return false;
    };
    config
        .split_whitespace()
        .any(|flag| flag == "--enable-shared")
        && ![
            "--enable-gpl",
            "--enable-nonfree",
            "--enable-libx264",
            "--enable-libopenh264",
            "--disable-shared",
        ]
        .iter()
        .any(|flag| config.contains(flag))
}

fn process(path: &std::path::Path) -> Command {
    #[allow(unused_mut)]
    let mut cmd = Command::new(path);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000);
    }
    cmd
}

pub fn version(path: &std::path::Path) -> AppResult<String> {
    let output = process(path).arg("-version").output()?;
    if !output.status.success() {
        return Err(AppError::msg(
            "Impossible de vérifier la version de FFmpeg.",
        ));
    }
    Ok(String::from_utf8_lossy(&output.stdout).into_owned())
}

pub fn command() -> AppResult<Command> {
    let path = locate()?;
    #[cfg(any(debug_assertions, test))]
    eprintln!(
        "Attention : FFmpeg de développement sans contrôle de distribution ({})",
        path.display()
    );
    #[cfg(all(not(debug_assertions), not(test)))]
    {
        if !distribution_allowed(&version(&path)?) {
            return Err(AppError::msg(
                "FFmpeg incompatible. Réinstalle la version LGPL à bibliothèques partagées fournie avec l’application.",
            ));
        }
    }
    Ok(process(&path))
}

// Cinq minutes de PCM mono, soit environ 19 Mo, indépendamment de la durée.
const BLOCK: usize = SAMPLE_RATE * 300;

fn read_pcm(
    mut reader: impl Read,
    cancel: &AtomicBool,
    mut consume: impl FnMut(&[f32]) -> AppResult<()>,
) -> AppResult<usize> {
    let mut samples = Vec::new();
    samples
        .try_reserve_exact(BLOCK)
        .map_err(|_| AppError::msg("Mémoire insuffisante pour lire le son."))?;
    let mut buf = vec![0u8; 65536];
    let mut carry = 0;
    let mut total = 0;
    loop {
        if cancel.load(Ordering::Relaxed) {
            return Err(AppError::Cancelled);
        }
        let count = reader.read(&mut buf[carry..])?;
        if count == 0 {
            break;
        }
        let size = count + carry;
        for bytes in buf[..size].chunks_exact(4) {
            samples.push(f32::from_le_bytes([bytes[0], bytes[1], bytes[2], bytes[3]]));
            if samples.len() == BLOCK {
                consume(&samples)?;
                total += BLOCK;
                samples.clear();
            }
        }
        carry = size % 4;
        buf.copy_within(size - carry..size, 0);
    }
    if carry != 0 {
        return Err(AppError::msg("Piste audio tronquée."));
    }
    if !samples.is_empty() {
        consume(&samples)?;
    }
    Ok(total + samples.len())
}

fn decode_error(stderr: &str) -> AppError {
    if stderr.contains("matches no streams") || stderr.contains("does not contain any stream") {
        AppError::msg("Cette vidéo ne contient pas de piste audio.")
    } else {
        AppError::msg(
            "Piste audio illisible. Vérifie le fichier ou convertis-le en MP4 avec audio AAC.",
        )
    }
}

pub fn stream_audio(
    video: &str,
    cancel: &AtomicBool,
    consume: impl FnMut(&[f32]) -> AppResult<()>,
) -> AppResult<f64> {
    if !std::path::Path::new(video).is_absolute()
        || video.starts_with(r"\\")
        || video.starts_with("//")
    {
        return Err(AppError::msg("Sélectionne un fichier vidéo local."));
    }
    crate::diagnostic::record("Transcription | lancement du décodeur audio FFmpeg");
    let mut child = command()?
        .args([
            "-nostdin",
            "-hide_banner",
            "-loglevel",
            "error",
            "-protocol_whitelist",
            "file",
            "-i",
        ])
        .arg(video)
        .args([
            "-map",
            "0:a:0",
            "-vn",
            "-ac",
            "1",
            "-ar",
            &SAMPLE_RATE.to_string(),
            "-f",
            "f32le",
            "-",
        ])
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()?;
    let mut stderr = child
        .stderr
        .take()
        .ok_or_else(|| AppError::msg("Impossible de lire le diagnostic audio."))?;
    let err_reader = std::thread::Builder::new().spawn(move || {
        let mut bytes = Vec::new();
        let _ = (&mut stderr).take(8192).read_to_end(&mut bytes);
        let _ = std::io::copy(&mut stderr, &mut std::io::sink());
        String::from_utf8_lossy(&bytes).into_owned()
    });
    let result = match (child.stdout.take(), &err_reader) {
        (Some(reader), Ok(_)) => read_pcm(reader, cancel, consume),
        _ => Err(AppError::msg("Impossible de démarrer la lecture audio.")),
    };
    if result.is_err() {
        let _ = child.kill();
    }
    let status = child.wait()?;
    let total = result?;
    let stderr = err_reader
        .ok()
        .and_then(|t| t.join().ok())
        .unwrap_or_default();
    if !status.success() {
        crate::diagnostic::record(&format!("Erreur de décodage FFmpeg | {status}"));
        return Err(decode_error(&stderr));
    }
    if total == 0 {
        return Err(AppError::msg(
            "Cette vidéo ne contient aucun son à transcrire.",
        ));
    }
    Ok(total as f64 / SAMPLE_RATE as f64)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn production_configuration() {
        let ok =
            "ffmpeg version 8\r\nconfiguration: --enable-shared --disable-libx264 --enable-libass";
        assert!(distribution_allowed(ok));
        for flag in [
            "--enable-gpl",
            "--enable-nonfree",
            "--enable-libx264",
            "--enable-libopenh264",
            "--disable-shared",
        ] {
            assert!(!distribution_allowed(&format!("{ok} {flag}")));
        }
        assert!(!distribution_allowed("configuration: --enable-static"));
        assert!(!distribution_allowed(""));
    }
    #[test]
    fn two_hours_bounded() {
        let mut blocks = 0;
        let n = 7200 * SAMPLE_RATE;
        let total = read_pcm(
            std::io::repeat(0).take((n * 4) as u64),
            &AtomicBool::new(false),
            |buf| {
                assert_eq!(buf.len(), BLOCK);
                blocks += 1;
                Ok(())
            },
        )
        .unwrap();
        assert_eq!((total, blocks), (n, 24));
    }
    #[test]
    fn media_errors() {
        assert!(
            decode_error("Stream map '0:a:0' matches no streams.")
                .to_string()
                .contains("pas de piste")
        );
        assert!(
            decode_error("Unknown codec")
                .to_string()
                .contains("illisible")
        );
        assert!(read_pcm(&[0u8; 3][..], &AtomicBool::new(false), |_| Ok(())).is_err());
        assert!(
            stream_audio(
                "https://example.com/a.mp4",
                &AtomicBool::new(false),
                |_| Ok(())
            )
            .is_err()
        );
    }
}
