//! Most-recently-used list, persisted as `recent.json` (architecture §10).

use crate::{
    error::{AppError, AppResult},
    fsx,
    models::RecentEntry,
    paths::NormPath,
};
use std::{fs, path::Path};

pub const MAX_RECENT: usize = 5;
const FILE: &str = "recent.json";

/// Missing or corrupt file → empty list.
pub fn load(dir: &Path) -> Vec<RecentEntry> {
    fs::read(dir.join(FILE))
        .ok()
        .and_then(|b| serde_json::from_slice::<Vec<RecentEntry>>(&b).ok())
        .map(|mut v| {
            v.truncate(MAX_RECENT);
            v
        })
        .unwrap_or_default()
}

pub fn save(dir: &Path, list: &[RecentEntry]) -> AppResult<()> {
    let json = serde_json::to_vec_pretty(list).map_err(|e| AppError::Internal(e.to_string()))?;
    fsx::atomic_write(&dir.join(FILE), &json)
}

pub fn file_name_of(path: &str) -> String {
    Path::new(path)
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or(path)
        .to_string()
}

/// Move-to-front with de-dup on normalised path; capped at `MAX_RECENT`.
pub fn touch(list: &mut Vec<RecentEntry>, path: &str, now_ms: u64) {
    let key = NormPath::new(path);
    list.retain(|e| NormPath::new(&e.path) != key);
    list.insert(
        0,
        RecentEntry { path: path.to_string(), file_name: file_name_of(path), last_opened: now_ms },
    );
    list.truncate(MAX_RECENT);
}

pub fn remove(list: &mut Vec<RecentEntry>, path: &str) {
    let key = NormPath::new(path);
    list.retain(|e| NormPath::new(&e.path) != key);
}

#[cfg(test)]
mod tests {
    use super::*;

    fn names(l: &[RecentEntry]) -> Vec<&str> {
        l.iter().map(|e| e.file_name.as_str()).collect()
    }

    #[test]
    fn touch_moves_to_front_dedups_and_caps() {
        let mut l = vec![];
        for i in 0..7 {
            touch(&mut l, &format!("/s/f{i}.yaml"), i);
        }
        assert_eq!(l.len(), MAX_RECENT);
        assert_eq!(l[0].file_name, "f6.yaml");
        touch(&mut l, "/s/f4.yaml", 99);
        assert_eq!(names(&l), ["f4.yaml", "f6.yaml", "f5.yaml", "f3.yaml", "f2.yaml"]);
        assert_eq!(l[0].last_opened, 99);
    }

    #[test]
    fn persists_and_recovers_from_corruption() {
        let dir = tempfile::tempdir().unwrap();
        assert!(load(dir.path()).is_empty());
        let mut l = vec![];
        touch(&mut l, "/s/a.yaml", 1);
        save(dir.path(), &l).unwrap();
        assert_eq!(load(dir.path()), l);
        fs::write(dir.path().join(FILE), b"{not json").unwrap();
        assert!(load(dir.path()).is_empty());
    }

    #[test]
    fn remove_drops_entry() {
        let mut l = vec![];
        touch(&mut l, "/s/a.yaml", 1);
        remove(&mut l, "/s/a.yaml");
        assert!(l.is_empty());
    }
}
