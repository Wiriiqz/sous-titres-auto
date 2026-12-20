//! Diagnostic strictement local. Ne jamais journaliser de requête IPC,
//! de sortie brute de FFmpeg, de texte reconnu ou de chemin de média.
mod journal;
use crate::{
    error::{AppError, AppResult},
    ffmpeg,
};
use journal::{Journal, Session};
use std::{
    backtrace::Backtrace,
    path::Path,
    process::Command,
    sync::{
        Mutex, OnceLock,
        atomic::{AtomicBool, Ordering},
    },
};
use tauri::Manager;

static LOG: OnceLock<Journal> = OnceLock::new();
static WRITE_FAILED: AtomicBool = AtomicBool::new(false);

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    previous_crash: bool,
    can_transcribe: bool,
    log_available: bool,
}

pub struct Diagnostic {
    previous_crash: bool,
    session: Mutex<Option<Session>>,
    system: String,
    ffmpeg: OnceLock<String>,
}

pub fn record(message: &str) {
    if let Some(log) = LOG.get() {
        if log.write(message).is_err() {
            WRITE_FAILED.store(true, Ordering::Relaxed)
        }
    }
}

pub fn media(operation: &'static str, video: &str) {
    // Accepte les deux séparateurs même dans les tests multiplateformes.
    let name = video.rsplit(['/', '\\']).next().unwrap_or("");
    record(&format!("{operation} | fichier : {name}"));
}

pub fn can_transcribe() -> bool {
    #[cfg(all(windows, target_arch = "x86_64"))]
    {
        std::is_x86_feature_detected!("avx2")
    }
    #[cfg(not(all(windows, target_arch = "x86_64")))]
    {
        true
    }
}

fn cpu() -> String {
    #[cfg(target_arch = "x86_64")]
    {
        use std::arch::x86_64::__cpuid;
        if __cpuid(0x80000000).eax >= 0x80000004 {
            let mut bytes = Vec::new();
            for leaf in 0x80000002..=0x80000004 {
                let r = __cpuid(leaf);
                for value in [r.eax, r.ebx, r.ecx, r.edx] {
                    bytes.extend(value.to_le_bytes())
                }
            }
            return format!(
                "{} · AVX2 {}",
                String::from_utf8_lossy(&bytes).trim_matches('\0').trim(),
                if std::is_x86_feature_detected!("avx2") {
                    "oui"
                } else {
                    "non"
                }
            );
        }
    }
    #[cfg(all(target_os = "macos", target_arch = "aarch64"))]
    if let Ok(out) = Command::new("/usr/sbin/sysctl")
        .args(["-n", "machdep.cpu.brand_string"])
        .output()
    {
        if out.status.success() {
            return String::from_utf8_lossy(&out.stdout).trim().to_owned();
        }
    }
    std::env::consts::ARCH.to_owned()
}

fn binary_path(path: &Path) -> String {
    if let Ok(app) = std::env::current_exe() {
        if path.parent() == app.parent() {
            return format!(
                "<application>/{}",
                path.file_name().unwrap_or_default().to_string_lossy()
            );
        }
    }
    // Ne pas divulguer le nom du compte, un dossier de travail ou un partage.
    let display = path.to_string_lossy().replace('\\', "/");
    if matches!(
        display.as_str(),
        "/opt/homebrew/bin/ffmpeg"
            | "/usr/local/bin/ffmpeg"
            | "/usr/bin/ffmpeg"
            | "C:/ffmpeg/bin/ffmpeg.exe"
    ) {
        return display;
    }
    // Conserver le nom du binaire pour distinguer deux builds de test.
    let file = path.file_name().unwrap_or_default().to_string_lossy();
    format!("<dossier personnalisé>/{file}")
}

fn describe_ffmpeg() -> String {
    let Ok(path) = ffmpeg::locate() else {
        return "introuvable".into();
    };
    let location = binary_path(&path);
    let version = ffmpeg::version(&path).ok().and_then(|v| {
        let token = v
            .strip_prefix("ffmpeg version ")?
            .split_whitespace()
            .next()?;
        (token.len() <= 96
            && token
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || ".-_+".contains(c)))
        .then(|| token.to_owned())
    });
    format!(
        "{location} · {}",
        version.as_deref().unwrap_or("version indisponible")
    )
}

fn panic_text(payload: &(dyn std::any::Any + Send)) -> &str {
    // Seuls les littéraux statiques sont sûrs. Les messages formatés
    // d'un unwrap peuvent contenir le texte du projet ou un chemin complet.
    if let Some(&text) = payload.downcast_ref::<&'static str>() {
        if !text.contains(['/', '\\', '@', '\n', '\r']) {
            return text;
        }
    }
    "Message dynamique masqué pour protéger les données locales"
}

fn install_hook() {
    let previous = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        let location = info
            .location()
            .map(|loc| {
                let file = loc.file().rsplit(['/', '\\']).next().unwrap_or("?");
                format!("{file}:{}", loc.line())
            })
            .unwrap_or_else(|| "origine inconnue".into());
        record(&format!(
            "PANIQUE | {location} | {}",
            panic_text(info.payload())
        ));
        // Les chemins des sources dans la trace peuvent identifier le poste de compilation.
        let trace = Backtrace::force_capture().to_string();
        for line in trace
            .lines()
            .map(str::trim)
            .filter(|s| !s.is_empty() && !s.contains(['/', '\\', '@']))
            .take(32)
        {
            record(&format!("TRACE | {line}"));
        }
        previous(info);
    }));
}

pub fn init(app: &mut tauri::App) {
    let mut previous_crash = false;
    let mut session = None;
    if let Ok(dir) = app.path().app_log_dir() {
        let log = LOG.get_or_init(|| Journal(dir));
        if let Ok((marker, crashed)) = log.begin() {
            previous_crash = crashed;
            session = Some(marker);
        } else {
            WRITE_FAILED.store(true, Ordering::Relaxed);
        }
    }
    install_hook();
    let system = format!(
        "Sous-titres Auto {} · {} {} · processeur {}",
        app.package_info().version,
        std::env::consts::OS,
        std::env::consts::ARCH,
        cpu()
    );
    record(&format!("Démarrage | {system}"));
    if previous_crash {
        record("Arrêt inattendu de la session précédente")
    }
    if !can_transcribe() {
        record("Transcription désactivée : AVX2 absent")
    }
    app.manage(Diagnostic {
        system,
        ffmpeg: OnceLock::new(),
        previous_crash,
        session: Mutex::new(session),
    });
    // Un binaire FFmpeg lent ou défectueux ne doit pas geler la fenêtre.
    let handle = app.handle().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let ffmpeg = describe_ffmpeg();
        record(&format!("FFmpeg | {ffmpeg}"));
        let _ = handle.state::<Diagnostic>().ffmpeg.set(ffmpeg);
    });
}

pub fn finish(app: &tauri::AppHandle) {
    let Some(state) = app.try_state::<Diagnostic>() else {
        return;
    };
    record("Fermeture normale");
    if let (Ok(mut marker), Some(log)) = (state.session.lock(), LOG.get()) {
        if let Some(session) = marker.take() {
            if session.finish(log).is_err() {
                record("Erreur de fermeture du témoin de session")
            }
        }
    }
}

#[tauri::command]
pub fn startup_status(state: tauri::State<'_, Diagnostic>) -> Status {
    Status {
        previous_crash: state.previous_crash,
        can_transcribe: can_transcribe(),
        log_available: LOG.get().is_some() && !WRITE_FAILED.load(Ordering::Relaxed),
    }
}

#[tauri::command]
pub fn diagnostic_report(state: tauri::State<'_, Diagnostic>) -> String {
    let tail = LOG
        .get()
        .and_then(|log| log.tail().ok())
        .unwrap_or_else(|| "Journal inaccessible.".into());
    format!(
        "{}\nFFmpeg : {}\nJournal local (50 dernières lignes au maximum, secondes Unix)\n{}",
        state.system,
        state
            .ffmpeg
            .get()
            .map(String::as_str)
            .unwrap_or("vérification en cours"),
        tail
    )
}

#[tauri::command]
pub fn open_logs() -> AppResult<()> {
    let path = &LOG
        .get()
        .ok_or_else(|| AppError::msg("Journal inaccessible."))?
        .0;
    #[cfg(windows)]
    let mut opener = Command::new(
        Path::new(&std::env::var_os("SystemRoot").unwrap_or_else(|| "C:\\Windows".into()))
            .join("explorer.exe"),
    );
    #[cfg(target_os = "macos")]
    let mut opener = Command::new("/usr/bin/open");
    #[cfg(not(any(windows, target_os = "macos")))]
    let mut opener = Command::new("xdg-open");
    let mut child = opener.arg(path).spawn()?;
    std::thread::spawn(move || {
        let _ = child.wait();
    });
    Ok(())
}

#[derive(serde::Deserialize)]
pub enum InterfaceError {
    Script,
    Promesse,
    Lecture,
    Projet,
    Export,
    PressePapier,
    Interface,
    Progression,
}

#[tauri::command]
pub fn report_ui_error(kind: InterfaceError) {
    record(match kind {
        InterfaceError::Script => "Erreur d’exécution JavaScript",
        InterfaceError::Promesse => "Erreur asynchrone de l’interface",
        InterfaceError::Lecture => "Erreur de lecture vidéo",
        InterfaceError::Projet => "Erreur d’ouverture ou d’enregistrement du projet",
        InterfaceError::Export => "Erreur de préparation de l’export",
        InterfaceError::PressePapier => "Erreur de copie du diagnostic",
        InterfaceError::Interface => "Erreur d’affichage de l’interface",
        InterfaceError::Progression => "Erreur de suivi de la progression",
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn private_details_are_not_logged() {
        assert_eq!(panic_text(&"Erreur interne"), "Erreur interne");
        assert!(!panic_text(&String::from("mon sous-titre privé")).contains("privé"));
        assert!(!binary_path(Path::new("/Users/alice/Documents/secret/ffmpeg")).contains("alice"));
    }

    #[test]
    fn interrupted_subprocess() {
        // Le hook est global : l'isoler du moteur de tests et des autres tests.
        let Some(dir) = std::env::var_os("DIAGNOSTIC_TEST_DIR") else {
            return;
        };
        let log = LOG.get_or_init(|| Journal(dir.into()));
        let (_session, _) = log.begin().unwrap();
        install_hook();
        media("Transcription", r"C:\Users\alice\Films\essai.mp4");
        if std::env::var_os("DIAGNOSTIC_TEST_ABRUPT").is_some() {
            // Aucun déroulement de pile, aucune exécution du panic hook.
            std::process::exit(19);
        }
        panic!("panique de contrôle");
    }

    #[test]
    fn abrupt_process_exit_is_detected_without_panic_hook() {
        let dir = tempfile::tempdir().unwrap();
        let child = Command::new(std::env::current_exe().unwrap())
            .args(["--exact", "diagnostic::tests::interrupted_subprocess"])
            .env("DIAGNOSTIC_TEST_DIR", dir.path())
            .env("DIAGNOSTIC_TEST_ABRUPT", "1")
            .output()
            .unwrap();
        assert_eq!(child.status.code(), Some(19));
        let journal = Journal(dir.path().into());
        let (session, abnormal) = journal.begin().unwrap();
        assert!(abnormal);
        assert!(journal.tail().unwrap().ends_with("essai.mp4"));
        session.finish(&journal).unwrap();
    }

    #[test]
    fn panic_hook_writes_trace_and_leaves_marker() {
        let dir = tempfile::tempdir().unwrap();
        let child = Command::new(std::env::current_exe().unwrap())
            .args(["--exact", "diagnostic::tests::interrupted_subprocess"])
            .env("DIAGNOSTIC_TEST_DIR", dir.path())
            .output()
            .unwrap();
        assert!(!child.status.success());
        let journal = Journal(dir.path().into());
        let log = journal.tail().unwrap();
        assert!(log.contains("panique de contrôle") && log.contains("TRACE |"));
        assert!(log.contains("essai.mp4") && !log.contains("alice"));
        let (session, abnormal) = journal.begin().unwrap();
        assert!(abnormal);
        session.finish(&journal).unwrap();
    }
}
