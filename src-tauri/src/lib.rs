//! Tauri entry: plugin wiring, managed state, command registry (architecture §12).

mod commands;
mod error;
mod menu;
mod state;

use std::sync::Mutex;
use tauri::{Emitter, Manager};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(Mutex::new(state::Session::default()))
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&dir)?;
            let recent = apicoord_core::mru::load(&dir); // corrupt → empty
            let state = app.state::<state::SessionState>();
            let mut s = state.lock().expect("state");
            // Recent entries are allow-listed for open_recent.
            s.issued.extend(recent.iter().map(|e| apicoord_core::paths::NormPath::new(&e.path)));
            s.recent = recent;
            s.app_data_dir = dir.clone();
            menu::refresh(app.handle(), &s);
            drop(s);
            // First run copies the bundled schemas; get_schema recovers if this fails.
            if let Err(e) = apicoord_core::schemas::ensure_copied(&dir) {
                tracing::warn!(code = ?e, "schema copy failed; using bundled schemas");
            }
            Ok(())
        })
        .on_menu_event(|app, ev| {
            let state = app.state::<state::SessionState>();
            let event = match state.lock() {
                Ok(s) => menu::to_event(ev.id().as_ref(), &s),
                Err(_) => None,
            };
            if let Some(e) = event {
                let _ = app.emit("menu://action", e);
            }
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
