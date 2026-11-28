//! `exit_app`: called by the webview after the dirty guard passes.

#[tauri::command]
pub async fn exit_app(app: tauri::AppHandle) -> Result<(), crate::error::AppError> {
    app.exit(0);
    Ok(())
}
