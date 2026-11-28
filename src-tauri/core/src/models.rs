//! Boundary types (architecture §5.3). Mirrored in `src/ipc/types.ts`.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum TextEncoding {
    #[serde(rename = "utf-8")]
    Utf8,
    #[serde(rename = "utf-16le")]
    Utf16Le,
    #[serde(rename = "utf-16be")]
    Utf16Be,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum Eol {
    #[default]
    Lf,
    Crlf,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum OpenApiVersion {
    #[serde(rename = "3.0")]
    V30,
    #[serde(rename = "3.1")]
    V31,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OpenedSpec {
    pub path: String,
    pub file_name: String,
    pub text: String,
    pub encoding: TextEncoding,
    pub has_bom: bool,
    pub eol: Eol,
    pub mixed_eol: bool,
    pub openapi_version: Option<OpenApiVersion>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveResult {
    pub path: String,
    pub file_name: String,
    pub encoding: TextEncoding,
    pub has_bom: bool,
    pub eol: Eol,
    pub wrote: bool,
    pub eol_normalised: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecentEntry {
    pub path: String,
    pub file_name: String,
    pub last_opened: u64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum MenuAction {
    Open,
    Save,
    SaveAs,
    Close,
    Recent,
    Exit,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MenuEvent {
    pub action: MenuAction,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub path: Option<String>,
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn enum_spellings_match_contract() {
        assert_eq!(serde_json::to_value(TextEncoding::Utf16Le).unwrap(), json!("utf-16le"));
        assert_eq!(serde_json::to_value(Eol::Crlf).unwrap(), json!("crlf"));
        assert_eq!(serde_json::to_value(OpenApiVersion::V31).unwrap(), json!("3.1"));
        assert_eq!(serde_json::to_value(MenuAction::SaveAs).unwrap(), json!("save-as"));
    }

    #[test]
    fn structs_are_camel_case() {
        let r = RecentEntry { path: "a".into(), file_name: "a".into(), last_opened: 1 };
        let v = serde_json::to_value(r).unwrap();
        assert!(v.get("fileName").is_some() && v.get("lastOpened").is_some());
        let e = MenuEvent { action: MenuAction::Open, path: None };
        assert_eq!(serde_json::to_value(e).unwrap(), json!({"action": "open"}));
    }
}
