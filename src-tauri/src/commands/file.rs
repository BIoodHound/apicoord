//! File commands: skeletons. Implemented in T006 / T007.

use crate::error::{AppError, AppResult};
use apicoord_core::models::{OpenedSpec, SaveResult};

fn todo<T>(name: &str) -> AppResult<T> {
    Err(AppError::Internal(format!("{name} not implemented")))
}

#[tauri::command]
pub async fn open_spec_dialog() -> AppResult<Option<OpenedSpec>> {
    todo("open_spec_dialog")
}

#[tauri::command]
pub async fn open_recent(path: String) -> AppResult<OpenedSpec> {
    let _ = path;
    todo("open_recent")
}

#[tauri::command]
pub async fn save_spec(text: String, clean: bool) -> AppResult<SaveResult> {
    let _ = (text, clean);
    todo("save_spec")
}

#[tauri::command]
pub async fn save_spec_as(text: String, clean: bool) -> AppResult<Option<SaveResult>> {
    let _ = (text, clean);
    todo("save_spec_as")
}

#[tauri::command]
pub async fn close_document() -> AppResult<()> {
    Ok(())
}
