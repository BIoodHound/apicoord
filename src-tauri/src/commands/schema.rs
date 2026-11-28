use crate::{
    error::{AppError, AppResult},
    state::SessionState,
};
use apicoord_core::{models::OpenApiVersion, schemas};

/// Returns the schema JSON text for `version` ("3.0" | "3.1"). Reads the `app_data_dir` copy and
/// recovers from corruption by falling back to the bundled text and restoring the copy.
#[tauri::command]
pub async fn get_schema(state: tauri::State<'_, SessionState>, version: String) -> AppResult<String> {
    let v = match version.as_str() {
        "3.0" => OpenApiVersion::V30,
        "3.1" => OpenApiVersion::V31,
        other => return Err(AppError::Internal(format!("unknown schema version {other}"))),
    };
    let dir = state
        .lock()
        .map_err(|_| AppError::Internal("session state poisoned".into()))?
        .app_data_dir
        .clone();
    if dir.as_os_str().is_empty() {
        return Ok(schemas::bundled(v).to_string());
    }
    Ok(schemas::read(&dir, v))
}
