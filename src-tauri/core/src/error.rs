//! IPC error shape. Serialises as `{"code":"locked","message":"..."}` (architecture §5.3).

#[derive(Debug, thiserror::Error, serde::Serialize)]
#[serde(tag = "code", content = "message", rename_all = "snake_case")]
pub enum AppError {
    #[error("{0}")]
    UnsupportedEncoding(String),
    #[error("{0}")]
    NotIssued(String),
    #[error("{0}")]
    NotFound(String),
    #[error("{0}")]
    NoDocument(String),
    #[error("{0}")]
    Locked(String),
    #[error("{0}")]
    IoError(String),
    #[error("{0}")]
    Internal(String),
}

pub type AppResult<T> = Result<T, AppError>;

impl From<std::io::Error> for AppError {
    fn from(e: std::io::Error) -> Self {
        AppError::IoError(e.to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn serialises_as_code_and_message() {
        let v = serde_json::to_value(AppError::Locked("busy".into())).unwrap();
        assert_eq!(v, serde_json::json!({"code": "locked", "message": "busy"}));
        let v = serde_json::to_value(AppError::UnsupportedEncoding("x".into())).unwrap();
        assert_eq!(v["code"], "unsupported_encoding");
    }
}
