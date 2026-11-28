use crate::{error::AppResult, state::SessionState};
use apicoord_core::models::RecentEntry;

#[tauri::command]
pub async fn list_recent(state: tauri::State<'_, SessionState>) -> AppResult<Vec<RecentEntry>> {
    let s = state.lock().map_err(|_| crate::error::AppError::Internal("state poisoned".into()))?;
    Ok(s.recent.clone())
}
