use std::io::Write;
use tauri::menu::{MenuBuilder, MenuItemBuilder, SubmenuBuilder};
fn log(line: &str) {
    let mut f = std::fs::OpenOptions::new().create(true).append(true).open(std::env::var("SPIKE_LOG").unwrap_or("spike.log".into())).unwrap();
    let _ = writeln!(f, "{}", line);
}
#[tauri::command]
fn jslog(msg: String) { log(&format!("JS {msg}")); }
fn main() {
    tauri::Builder::default()
        .setup(|app| {
            let save = MenuItemBuilder::with_id("file.save", "Save").accelerator("Ctrl+S").build(app)?;
            let open = MenuItemBuilder::with_id("file.open", "Open").accelerator("Ctrl+O").build(app)?;
            let file = SubmenuBuilder::new(app, "File").item(&open).item(&save).build()?;
            let menu = MenuBuilder::new(app).item(&file).build()?;
            app.set_menu(menu)?;
            log("READY");
            Ok(())
        })
        .on_menu_event(|_app, ev| log(&format!("MENU {}", ev.id().as_ref())))
        .invoke_handler(tauri::generate_handler![jslog])
        .run(tauri::generate_context!())
        .expect("run");
}
