use std::{
    fs::{self, File, OpenOptions, TryLockError},
    io::{self, Write},
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};

const FILES: usize = 5;
const LIMIT: u64 = 1_000_000;

pub(super) struct Journal(pub PathBuf);

// Un verrou de fichier fonctionne aussi entre deux instances de l'application.
// Chaque acquisition a son propre descripteur, libéré même en cas d'erreur.
impl Journal {
    fn lock(&self) -> io::Result<File> {
        let file = OpenOptions::new()
            .create(true)
            .truncate(false)
            .read(true)
            .write(true)
            .open(self.0.join(".journal.lock"))?;
        file.lock()?;
        Ok(file)
    }

    fn path(&self, n: usize) -> PathBuf {
        self.0.join(if n == 0 {
            "application.log".into()
        } else {
            format!("application.{n}.log")
        })
    }

    fn rotate(&self) -> io::Result<()> {
        for i in (0..FILES - 1).rev() {
            match fs::rename(self.path(i), self.path(i + 1)) {
                Err(e) if e.kind() == io::ErrorKind::NotFound => (),
                other => other?,
            }
        }
        Ok(())
    }

    pub fn write(&self, message: &str) -> io::Result<()> {
        let now = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default();
        let mut line = format!("[{}.{:03}] ", now.as_secs(), now.subsec_millis());
        line.extend(
            message
                .chars()
                .take(16384)
                .map(|c| if c.is_control() { ' ' } else { c }),
        );
        line.push('\n');
        let _lock = self.lock()?;
        let path = self.path(0);
        if path.try_exists()? && path.metadata()?.len() + line.len() as u64 > LIMIT {
            self.rotate()?;
        }
        let mut file = OpenOptions::new().create(true).append(true).open(path)?;
        file.write_all(line.as_bytes())?;
        // Pas de tampon applicatif perdu en cas d'arrêt natif brutal.
        file.sync_data()
    }

    pub fn tail(&self) -> io::Result<String> {
        let _lock = self.lock()?;
        let mut lines = Vec::new();
        for i in 0..FILES {
            let path = self.path(i);
            if !path.try_exists()? {
                continue;
            }
            let bytes = fs::read(path)?;
            let content = String::from_utf8_lossy(&bytes);
            lines.extend(
                content
                    .lines()
                    .rev()
                    .take(50 - lines.len())
                    .map(str::to_owned),
            );
            if lines.len() == 50 {
                break;
            }
        }
        lines.reverse();
        Ok(lines.join("\n"))
    }

    pub fn begin(&self) -> io::Result<(Session, bool)> {
        fs::create_dir_all(&self.0)?;
        let _lock = self.lock()?;
        let mut previous = false;
        // Un témoin verrouillé appartient à une fenêtre encore vivante.
        // L'OS libère le verrou même après SIGILL, abort ou arrêt forcé.
        for entry in fs::read_dir(&self.0)? {
            let entry = entry?;
            if !entry.file_type()?.is_file() || !is_marker(&entry.path()) {
                continue;
            }
            let marker = OpenOptions::new()
                .read(true)
                .write(true)
                .open(entry.path())?;
            match marker.try_lock() {
                Ok(()) => {
                    drop(marker);
                    fs::remove_file(entry.path())?;
                    previous = true;
                }
                Err(TryLockError::WouldBlock) => (),
                Err(TryLockError::Error(e)) => return Err(e),
            }
        }
        let path = self
            .0
            .join(format!(".session-{}.pending", std::process::id()));
        let handle = File::create_new(&path)?;
        handle.lock()?;
        handle.sync_all()?;
        Ok((Session { path, handle }, previous))
    }
}

fn is_marker(path: &Path) -> bool {
    path.file_name()
        .and_then(|n| n.to_str())
        .and_then(|n| n.strip_prefix(".session-"))
        .and_then(|n| n.strip_suffix(".pending"))
        .is_some_and(|id| id.parse::<u32>().is_ok())
}

pub(super) struct Session {
    path: PathBuf,
    handle: File,
}
impl Session {
    // Ne jamais effacer depuis Drop : une panique peut dérouler la pile.
    pub fn finish(self, journal: &Journal) -> io::Result<()> {
        let _lock = journal.lock()?;
        drop(self.handle);
        fs::remove_file(self.path)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn rotation_bounds_bytes_and_retains_latest_five() {
        let dir = tempfile::tempdir().unwrap();
        let log = Journal(dir.path().into());
        for i in 0..8 {
            let f = File::create(log.path(0)).unwrap();
            f.set_len(LIMIT - 1).unwrap();
            drop(f);
            log.write(&format!("été {i}")).unwrap();
            assert!(
                fs::read_to_string(log.path(0))
                    .unwrap()
                    .ends_with(&format!("été {i}\n"))
            );
        }
        assert_eq!(
            fs::read_dir(dir.path())
                .unwrap()
                .flatten()
                .filter(|e| e.path().extension().is_some_and(|x| x == "log"))
                .count(),
            FILES
        );
        for i in 0..FILES {
            assert!(log.path(i).metadata().unwrap().len() <= LIMIT)
        }
        assert!(!log.path(5).exists());
    }
    #[test]
    fn tail_spans_files_in_order() {
        let dir = tempfile::tempdir().unwrap();
        let log = Journal(dir.path().into());
        fs::write(
            log.path(1),
            (1..60).map(|i| format!("{i}\n")).collect::<String>(),
        )
        .unwrap();
        fs::write(log.path(0), "60\n61\n").unwrap();
        let tail = log.tail().unwrap();
        assert_eq!(tail.lines().count(), 50);
        assert!(tail.starts_with("12\n") && tail.ends_with("\n61"));
    }
    #[test]
    fn abnormal_shutdown_reported_once_and_normal_exit_clears_marker() {
        let dir = tempfile::tempdir().unwrap();
        let log = Journal(dir.path().into());
        let (first, previous) = log.begin().unwrap();
        assert!(!previous);
        drop(first);
        let (second, previous) = log.begin().unwrap();
        assert!(previous);
        second.finish(&log).unwrap();
        let (third, previous) = log.begin().unwrap();
        assert!(!previous);
        third.finish(&log).unwrap();
    }
    #[test]
    fn another_live_process_is_not_a_crash() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join(".session-0.pending");
        let live = File::create_new(&path).unwrap();
        live.lock().unwrap();
        let log = Journal(dir.path().into());
        let (session, previous) = log.begin().unwrap();
        assert!(!previous && path.exists());
        session.finish(&log).unwrap();
    }
}
