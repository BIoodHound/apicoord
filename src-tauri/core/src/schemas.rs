//! Bundled OpenAPI JSON Schemas, compiled into the binary and mirrored into
//! `app_data_dir/schemas/` (architecture §4, §10). No network.

use crate::{error::AppResult, fsx, models::OpenApiVersion};
use std::{fs, path::Path};

pub const OAS_30: &str = include_str!("../schemas/oas-3.0.json");
pub const OAS_31: &str = include_str!("../schemas/oas-3.1.json");

const DIR: &str = "schemas";

pub fn bundled(version: OpenApiVersion) -> &'static str {
    match version {
        OpenApiVersion::V30 => OAS_30,
        OpenApiVersion::V31 => OAS_31,
    }
}

fn file_name(version: OpenApiVersion) -> &'static str {
    match version {
        OpenApiVersion::V30 => "oas-3.0.json",
        OpenApiVersion::V31 => "oas-3.1.json",
    }
}

fn is_valid_json(text: &str) -> bool {
    serde_json::from_str::<serde_json::Value>(text).is_ok()
}

/// Copies any missing schema into `dir/schemas/`.
pub fn ensure_copied(dir: &Path) -> AppResult<()> {
    let sdir = dir.join(DIR);
    fs::create_dir_all(&sdir)?;
    for v in [OpenApiVersion::V30, OpenApiVersion::V31] {
        let p = sdir.join(file_name(v));
        if !p.exists() {
            fsx::atomic_write(&p, bundled(v).as_bytes())?;
        }
    }
    Ok(())
}

/// Reads the on-disk copy. If it is missing, unreadable or not valid JSON, returns the bundled
/// text and rewrites the copy (best effort), so validation always works.
pub fn read(dir: &Path, version: OpenApiVersion) -> String {
    let p = dir.join(DIR).join(file_name(version));
    match fs::read_to_string(&p) {
        Ok(t) if is_valid_json(&t) => t,
        _ => {
            let _ = fs::create_dir_all(dir.join(DIR));
            let _ = fsx::atomic_write(&p, bundled(version).as_bytes());
            bundled(version).to_string()
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use OpenApiVersion::*;

    #[test]
    fn bundled_schemas_are_valid_json() {
        assert!(is_valid_json(OAS_30) && is_valid_json(OAS_31));
    }

    #[test]
    fn copies_on_first_run_without_overwriting() {
        let dir = tempfile::tempdir().unwrap();
        ensure_copied(dir.path()).unwrap();
        let p31 = dir.path().join("schemas/oas-3.1.json");
        assert_eq!(fs::read_to_string(&p31).unwrap(), OAS_31);
        fs::write(&p31, b"{\"custom\":true}").unwrap();
        ensure_copied(dir.path()).unwrap();
        assert_eq!(fs::read_to_string(&p31).unwrap(), "{\"custom\":true}");
    }

    #[test]
    fn corrupt_or_missing_copy_falls_back_and_is_restored() {
        let dir = tempfile::tempdir().unwrap();
        ensure_copied(dir.path()).unwrap();
        let p30 = dir.path().join("schemas/oas-3.0.json");
        fs::write(&p30, b"{broken").unwrap();
        assert_eq!(read(dir.path(), V30), OAS_30);
        assert_eq!(fs::read_to_string(&p30).unwrap(), OAS_30);

        fs::remove_dir_all(dir.path().join("schemas")).unwrap();
        assert_eq!(read(dir.path(), V31), OAS_31);
        assert_eq!(fs::read_to_string(dir.path().join("schemas/oas-3.1.json")).unwrap(), OAS_31);
    }

    #[test]
    fn vendored_schemas_declare_expected_dialects() {
        // Sanity check only. The sha256 pins from architecture §9.5 are still to be asserted by a QA test.
        assert!(OAS_30.contains("draft-04"));
        assert!(OAS_31.contains("2020-12"));
    }
}
