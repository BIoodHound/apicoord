//! Pure logic for APICoord: no tauri dependency, no network.
//! File I/O, text codec, EOL, MRU and version sniffing land in T006-T008.

pub mod error;
pub mod models;
pub mod paths;
pub mod schemas;
