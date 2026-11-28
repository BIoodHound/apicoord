//! Path normalisation for allow-list lookups and MRU de-dup (architecture §5.4).

#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub struct NormPath(String);

impl NormPath {
    pub fn new(p: &str) -> Self {
        let mut s = if let Some(rest) = p.strip_prefix(r"\?\UNC\") {
            format!(r"\{rest}")
        } else if let Some(rest) = p.strip_prefix(r"\?\") {
            rest.to_string()
        } else {
            p.to_string()
        };
        if cfg!(windows) {
            s = s.replace('/', "\\").to_lowercase();
        }
        NormPath(s)
    }

    pub fn as_str(&self) -> &str {
        &self.0
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn strips_verbatim_prefixes() {
        assert_eq!(NormPath::new(r"\?\C:\a\b.yaml"), NormPath::new(r"C:\a\b.yaml"));
        assert_eq!(NormPath::new(r"\?\UNC\srv\share\x"), NormPath::new(r"\srv\share\x"));
    }

    #[cfg(windows)]
    #[test]
    fn windows_is_case_and_slash_insensitive() {
        assert_eq!(NormPath::new("C:/Specs/A.yaml"), NormPath::new(r"c:\specs\a.YAML"));
    }
}
