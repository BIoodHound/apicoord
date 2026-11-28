//! Atomic file write (architecture §5.1): temp file in the same dir → sync → rename.

use crate::error::{AppError, AppResult};
use std::{fs, io, path::Path, thread, time::Duration};

const RETRIES: u32 = 5;
const RETRY_DELAY: Duration = Duration::from_millis(50);

/// Windows ERROR_ACCESS_DENIED (5), ERROR_SHARING_VIOLATION (32), ERROR_LOCK_VIOLATION (33).
fn is_lock_error(e: &io::Error) -> bool {
    cfg!(windows) && matches!(e.raw_os_error(), Some(5 | 32 | 33))
}

pub fn atomic_write(path: &Path, bytes: &[u8]) -> AppResult<()> {
    atomic_write_with(path, bytes, |from, to| fs::rename(from, to), RETRY_DELAY)
}

pub(crate) fn atomic_write_with(
    path: &Path,
    bytes: &[u8],
    mut rename: impl FnMut(&Path, &Path) -> io::Result<()>,
    delay: Duration,
) -> AppResult<()> {
    let name = path.file_name().and_then(|n| n.to_str()).unwrap_or("file");
    let tmp = path.with_file_name(format!(".{name}.apicoord-tmp-{}", std::process::id()));

    let result = (|| -> AppResult<()> {
        {
            use io::Write;
            let mut f = fs::File::create(&tmp)?;
            f.write_all(bytes)?;
            f.sync_all()?;
        }
        let mut attempt = 0;
        loop {
            match rename(&tmp, path) {
                Ok(()) => return Ok(()),
                Err(e) if is_lock_error(&e) => {
                    attempt += 1;
                    if attempt >= RETRIES {
                        return Err(AppError::Locked(format!(
                            "{name} is locked by another program. Close it and try saving again."
                        )));
                    }
                    thread::sleep(delay);
                }
                Err(e) => return Err(e.into()),
            }
        }
    })();

    if result.is_err() {
        let _ = fs::remove_file(&tmp);
    }
    result
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn writes_and_replaces() {
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join("spec.yaml");
        atomic_write(&p, b"one").unwrap();
        atomic_write(&p, b"two").unwrap();
        assert_eq!(fs::read(&p).unwrap(), b"two");
        assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 1, "no temp file left behind");
    }

    #[test]
    fn failed_rename_leaves_original_and_cleans_temp() {
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join("spec.yaml");
        fs::write(&p, b"original").unwrap();
        let err = atomic_write_with(
            &p,
            b"new",
            |_, _| Err(io::Error::from(io::ErrorKind::PermissionDenied)),
            Duration::ZERO,
        )
        .unwrap_err();
        assert!(matches!(err, AppError::IoError(_)));
        assert_eq!(fs::read(&p).unwrap(), b"original");
        assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 1);
    }

    #[cfg(windows)]
    #[test]
    fn lock_errors_retry_five_times_then_report_locked() {
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join("spec.yaml");
        fs::write(&p, b"original").unwrap();
        let mut calls = 0;
        let err = atomic_write_with(
            &p,
            b"new",
            |_, _| {
                calls += 1;
                Err(io::Error::from_raw_os_error(32))
            },
            Duration::ZERO,
        )
        .unwrap_err();
        assert!(matches!(err, AppError::Locked(_)));
        assert_eq!(calls, 5);
        assert_eq!(fs::read(&p).unwrap(), b"original");
    }

    #[cfg(windows)]
    #[test]
    fn transient_lock_then_success() {
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join("spec.yaml");
        let mut calls = 0;
        atomic_write_with(
            &p,
            b"new",
            |from, to| {
                calls += 1;
                if calls < 3 {
                    Err(io::Error::from_raw_os_error(33))
                } else {
                    fs::rename(from, to)
                }
            },
            Duration::ZERO,
        )
        .unwrap();
        assert_eq!(fs::read(&p).unwrap(), b"new");
    }
}
