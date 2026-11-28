//! Tauri entry: plugin wiring, managed state, command registry (architecture §12).

mod commands;
mod error;
mod state;

use std::sync::Mutex;
use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(Mutex::new(state::Session::default()))
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&dir)?;
            let state = app.state::<state::SessionState>();
            state.lock().expect("state").app_data_dir = dir;
            // T007: mru::load + menu::install.
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::health::ping,
            commands::file::open_spec_dialog,
            commands::file::open_recent,
            commands::file::save_spec,
            commands::file::save_spec_as,
            commands::file::close_document,
            commands::recent::list_recent,
            commands::schema::get_schema,
            commands::app::exit_app,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
