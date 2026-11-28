use crate::error::{AppError, AppResult};

/// Skeleton: returns the bundled schema text. T008 adds the app_data_dir copy and recovery.
#[tauri::command]
pub async fn get_schema(version: String) -> AppResult<String> {
    match version.as_str() {
        "3.0" => Ok(apicoord_core::schemas::OAS_30.to_string()),
        "3.1" => Ok(apicoord_core::schemas::OAS_31.to_string()),
        v => Err(AppError::Internal(format!("unknown schema version {v}"))),
    }
}
