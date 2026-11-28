//! Managed session state (architecture §4, §12).

use apicoord_core::{
    models::{Eol, RecentEntry, TextEncoding},
    paths::NormPath,
};
use std::{collections::HashSet, path::PathBuf, sync::Mutex};

pub struct CurrentDoc {
    pub path: PathBuf,
    pub original_bytes: Vec<u8>,
    pub encoding: TextEncoding,
    pub has_bom: bool,
    pub eol: Eol,
    pub mixed_eol: bool,
}

#[derive(Default)]
pub struct Session {
    pub current: Option<CurrentDoc>,
    pub issued: HashSet<NormPath>,
    pub recent: Vec<RecentEntry>,
    pub app_data_dir: PathBuf,
}

pub type SessionState = Mutex<Session>;
