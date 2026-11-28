//! File commands (architecture §5.1). Thin: lock state briefly, call core, show dialogs, emit.
//! The session lock is never held across a dialog or disk I/O.

use crate::{
    error::{AppError, AppResult},
    state::{CurrentDoc, Session, SessionState},
};
use apicoord_core::{
    doc, fsx,
    models::{OpenedSpec, RecentEntry, SaveResult},
    mru,
    paths::NormPath,
};
use std::{
    fs,
    io::ErrorKind,
    path::{Path, PathBuf},
    sync::MutexGuard,
    time::{SystemTime, UNIX_EPOCH},
};
use tauri::{AppHandle, Emitter, State};
use tauri_plugin_dialog::DialogExt;

pub const RECENT_CHANGED: &str = "recent://changed";

fn now_ms() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

fn lock(state: &SessionState) -> AppResult<MutexGuard<'_, Session>> {
    state.lock().map_err(|_| AppError::Internal("session state poisoned".into()))
}

fn read_error(path: &Path, e: std::io::Error) -> AppError {
    if e.kind() == ErrorKind::NotFound {
        AppError::NotFound(format!("{} no longer exists.", mru::file_name_of(&path.to_string_lossy())))
    } else {
        AppError::IoError(format!("Couldn't read {}: {e}", mru::file_name_of(&path.to_string_lossy())))
    }
}

/// Records `path` as issued + most recent, persists the list and tells the webview.
fn register_path(app: &AppHandle, s: &mut Session, path: &str) -> Vec<RecentEntry> {
    s.issued.insert(NormPath::new(path));
    mru::touch(&mut s.recent, path, now_ms());
    persist_and_notify(app, s)
}

fn persist_and_notify(app: &AppHandle, s: &Session) -> Vec<RecentEntry> {
    if !s.app_data_dir.as_os_str().is_empty() {
        if let Err(e) = mru::save(&s.app_data_dir, &s.recent) {
            tracing::warn!(code = ?e, "recent list not persisted");
        }
    }
    let _ = app.emit(RECENT_CHANGED, &s.recent);
    crate::menu::refresh(app, s);
    s.recent.clone()
}

/// Loads `path` and, only on success, replaces the current document.
fn load_path(app: &AppHandle, state: &SessionState, path: &Path) -> AppResult<OpenedSpec> {
    let bytes = fs::read(path).map_err(|e| read_error(path, e))?;
    let d = doc::open_bytes(&bytes)?;
    let path_str = path.to_string_lossy().into_owned();
    let spec = OpenedSpec {
        path: path_str.clone(),
        file_name: mru::file_name_of(&path_str),
        text: d.text,
        encoding: d.encoding,
        has_bom: d.has_bom,
        eol: d.eol,
        mixed_eol: d.mixed_eol,
        openapi_version: d.openapi_version,
    };
    let mut s = lock(state)?;
    s.current = Some(CurrentDoc {
        path: path.to_path_buf(),
        original_bytes: bytes,
        encoding: d.encoding,
        has_bom: d.has_bom,
        eol: d.eol,
        mixed_eol: d.mixed_eol,
    });
    register_path(app, &mut s, &path_str);
    Ok(spec)
}

#[tauri::command]
pub async fn open_spec_dialog(app: AppHandle, state: State<'_, SessionState>) -> AppResult<Option<OpenedSpec>> {
    let picked = app
        .dialog()
        .file()
        .add_filter("OpenAPI spec", &["yaml", "yml", "json"])
        .add_filter("All files", &["*"])
        .blocking_pick_file();
    let Some(picked) = picked else { return Ok(None) };
    let path = picked.into_path().map_err(|e| AppError::IoError(e.to_string()))?;
    load_path(&app, &state, &path).map(Some)
}

#[tauri::command]
pub async fn open_recent(app: AppHandle, state: State<'_, SessionState>, path: String) -> AppResult<OpenedSpec> {
    if !lock(&state)?.issued.contains(&NormPath::new(&path)) {
        return Err(AppError::NotIssued("That file isn't in the recent list.".into()));
    }
    let result = load_path(&app, &state, &PathBuf::from(&path));
    if let Err(AppError::NotFound(_)) = &result {
        let mut s = lock(&state)?;
        mru::remove(&mut s.recent, &path);
        persist_and_notify(&app, &s);
    }
    result
}

struct Snapshot {
    path: PathBuf,
    original: Vec<u8>,
    encoding: apicoord_core::models::TextEncoding,
    has_bom: bool,
    eol: apicoord_core::models::Eol,
    mixed: bool,
}

fn snapshot(state: &SessionState) -> AppResult<Snapshot> {
    let s = lock(state)?;
    let c = s.current.as_ref().ok_or_else(|| AppError::NoDocument("No document is open.".into()))?;
    Ok(Snapshot {
        path: c.path.clone(),
        original: c.original_bytes.clone(),
        encoding: c.encoding,
        has_bom: c.has_bom,
        eol: c.eol,
        mixed: c.mixed_eol,
    })
}

fn result_for(path: &Path, snap: &Snapshot, wrote: bool, eol_normalised: bool) -> SaveResult {
    let p = path.to_string_lossy().into_owned();
    SaveResult {
        file_name: mru::file_name_of(&p),
        path: p,
        encoding: snap.encoding,
        has_bom: snap.has_bom,
        eol: snap.eol,
        wrote,
        eol_normalised,
    }
}

#[tauri::command]
pub async fn save_spec(state: State<'_, SessionState>, text: String, clean: bool) -> AppResult<SaveResult> {
    let snap = snapshot(&state)?;
    let (bytes, wrote) = if clean {
        // Unedited: skip the write if the file on disk still has exactly these bytes.
        let unchanged = fs::read(&snap.path).map(|b| b == snap.original).unwrap_or(false);
        (snap.original.clone(), !unchanged)
    } else {
        (doc::encode_edited(&text, snap.encoding, snap.has_bom, snap.eol), true)
    };
    if wrote {
        fsx::atomic_write(&snap.path, &bytes)?;
    }
    let eol_normalised = !clean && snap.mixed;
    if !clean {
        let mut s = lock(&state)?;
        if let Some(c) = s.current.as_mut() {
            c.original_bytes = bytes;
            c.mixed_eol = false;
        }
    }
    Ok(result_for(&snap.path, &snap, wrote, eol_normalised))
}

#[tauri::command]
pub async fn save_spec_as(
    app: AppHandle,
    state: State<'_, SessionState>,
    text: String,
    clean: bool,
) -> AppResult<Option<SaveResult>> {
    let snap = snapshot(&state)?;
    let default_name = mru::file_name_of(&snap.path.to_string_lossy());
    let picked = app
        .dialog()
        .file()
        .set_file_name(default_name)
        .add_filter("OpenAPI spec", &["yaml", "yml", "json"])
        .blocking_save_file();
    let Some(picked) = picked else { return Ok(None) };
    let new_path = picked.into_path().map_err(|e| AppError::IoError(e.to_string()))?;

    let bytes = if clean {
        snap.original.clone()
    } else {
        doc::encode_edited(&text, snap.encoding, snap.has_bom, snap.eol)
    };
    fsx::atomic_write(&new_path, &bytes)?;

    let mut s = lock(&state)?;
    if let Some(c) = s.current.as_mut() {
        c.path = new_path.clone();
        c.original_bytes = bytes;
        if !clean {
            c.mixed_eol = false;
        }
    }
    register_path(&app, &mut s, &new_path.to_string_lossy());
    Ok(Some(result_for(&new_path, &snap, true, !clean && snap.mixed)))
}

#[tauri::command]
pub async fn close_document(app: AppHandle, state: State<'_, SessionState>) -> AppResult<()> {
    let mut s = lock(&state)?;
    s.current = None;
    crate::menu::refresh(&app, &s); // disables Save / Save As / Close
    Ok(())
}
