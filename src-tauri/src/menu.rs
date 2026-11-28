//! Native File menu (architecture §5.2). Items never act on files themselves: they emit
//! `menu://action` and the webview's dirty guard decides what happens.
//!
//! The menu is rebuilt from `Session` whenever the recent list or open/closed state changes, which
//! keeps Save / Save As / Close enablement driven from Rust only.

use crate::state::Session;
use apicoord_core::{
    models::{MenuAction, MenuEvent},
    mru::MAX_RECENT as MAX_RECENT_FOR_MENU,
};
use tauri::{
    menu::{Menu, MenuItemBuilder, PredefinedMenuItem, SubmenuBuilder},
    AppHandle, Runtime,
};

pub const ID_OPEN: &str = "file.open";
pub const ID_SAVE: &str = "file.save";
pub const ID_SAVE_AS: &str = "file.save-as";
pub const ID_CLOSE: &str = "file.close";
pub const ID_EXIT: &str = "file.exit";
const ID_RECENT_PREFIX: &str = "file.recent.";

/// What a menu item id means, before any session lookup.
#[derive(Debug, PartialEq, Eq)]
pub enum Parsed {
    Simple(MenuAction),
    Recent(usize),
}

pub fn parse_id(id: &str) -> Option<Parsed> {
    Some(match id {
        ID_OPEN => Parsed::Simple(MenuAction::Open),
        ID_SAVE => Parsed::Simple(MenuAction::Save),
        ID_SAVE_AS => Parsed::Simple(MenuAction::SaveAs),
        ID_CLOSE => Parsed::Simple(MenuAction::Close),
        ID_EXIT => Parsed::Simple(MenuAction::Exit),
        other => {
            let n: usize = other.strip_prefix(ID_RECENT_PREFIX)?.parse().ok()?;
            if n >= MAX_RECENT_FOR_MENU {
                return None;
            }
            Parsed::Recent(n)
        }
    })
}

/// Maps an activated menu id to the event for the webview. A recent item resolves its path from
/// the session, so a stale index yields `None`.
pub fn to_event(id: &str, session: &Session) -> Option<MenuEvent> {
    match parse_id(id)? {
        Parsed::Simple(action) => Some(MenuEvent { action, path: None }),
        Parsed::Recent(n) => {
            let entry = session.recent.get(n)?;
            Some(MenuEvent { action: MenuAction::Recent, path: Some(entry.path.clone()) })
        }
    }
}

pub fn build<R: Runtime>(app: &AppHandle<R>, session: &Session) -> tauri::Result<Menu<R>> {
    let has_doc = session.current.is_some();

    let mut recent = SubmenuBuilder::new(app, "Recent").enabled(!session.recent.is_empty());
    for (i, e) in session.recent.iter().take(MAX_RECENT_FOR_MENU).enumerate() {
        let label = format!("{} {}", i + 1, e.file_name);
        recent = recent.item(&MenuItemBuilder::new(label).id(format!("{ID_RECENT_PREFIX}{i}")).build(app)?);
    }
    let recent = recent.build()?;

    // No accelerators: spike (a) could not show that menu accelerators fire while Monaco has focus, so
    // architecture §7 gives each key to Monaco's `addCommand` and the menu only displays the key text.
    let item = |id: &str, label: &str, enabled: bool| {
        MenuItemBuilder::new(label).id(id).enabled(enabled).build(app)
    };

    let file = SubmenuBuilder::new(app, "File")
        .item(&item(ID_OPEN, "Open…	Ctrl+O", true)?)
        .item(&recent)
        .separator()
        .item(&item(ID_SAVE, "Save	Ctrl+S", has_doc)?)
        .item(&item(ID_SAVE_AS, "Save As…	Ctrl+Shift+S", has_doc)?)
        .separator()
        .item(&item(ID_CLOSE, "Close	Ctrl+W", has_doc)?)
        // A normal item, not PredefinedMenuItem::quit, so the dirty guard can intercept it.
        .item(&item(ID_EXIT, "Exit", true)?)
        .build()?;

    let edit = SubmenuBuilder::new(app, "Edit")
        .item(&PredefinedMenuItem::undo(app, None)?)
        .item(&PredefinedMenuItem::redo(app, None)?)
        .separator()
        .item(&PredefinedMenuItem::cut(app, None)?)
        .item(&PredefinedMenuItem::copy(app, None)?)
        .item(&PredefinedMenuItem::paste(app, None)?)
        .item(&PredefinedMenuItem::select_all(app, None)?)
        .build()?;

    Menu::with_items(app, &[&file, &edit])
}

/// Rebuilds and installs the menu from the current session.
pub fn refresh<R: Runtime>(app: &AppHandle<R>, session: &Session) {
    match build(app, session) {
        Ok(menu) => {
            if let Err(e) = app.set_menu(menu) {
                tracing::warn!(error = %e, "set_menu failed");
            }
        }
        Err(e) => tracing::warn!(error = %e, "menu build failed"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use apicoord_core::models::RecentEntry;

    fn session_with(n: usize) -> Session {
        let mut s = Session::default();
        for i in 0..n {
            s.recent.push(RecentEntry {
                path: format!("/s/f{i}.yaml"),
                file_name: format!("f{i}.yaml"),
                last_opened: i as u64,
            });
        }
        s
    }

    #[test]
    fn parses_simple_and_recent_ids() {
        assert_eq!(parse_id("file.open"), Some(Parsed::Simple(MenuAction::Open)));
        assert_eq!(parse_id("file.save-as"), Some(Parsed::Simple(MenuAction::SaveAs)));
        assert_eq!(parse_id("file.exit"), Some(Parsed::Simple(MenuAction::Exit)));
        assert_eq!(parse_id("file.recent.4"), Some(Parsed::Recent(4)));
        assert_eq!(parse_id("file.recent.5"), None);
        assert_eq!(parse_id("file.recent.x"), None);
        assert_eq!(parse_id("nope"), None);
    }

    #[test]
    fn recent_event_carries_path_from_session() {
        let s = session_with(2);
        let ev = to_event("file.recent.1", &s).unwrap();
        assert_eq!(ev.action, MenuAction::Recent);
        assert_eq!(ev.path.as_deref(), Some("/s/f1.yaml"));
        assert!(to_event("file.recent.3", &s).is_none(), "stale index");
        assert!(to_event("file.open", &s).unwrap().path.is_none());
    }
}
