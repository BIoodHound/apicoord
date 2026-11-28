//! Cheap OpenAPI version sniff: first 200 lines, no YAML parse (architecture §5.4).
//! Equivalent to the regex `^\s*["']?openapi["']?\s*:\s*["']?(3\.[01])\.`

use crate::models::OpenApiVersion;

const QUOTES: [char; 2] = ['"', '\''];

pub fn openapi_version(text: &str) -> Option<OpenApiVersion> {
    text.lines().take(200).find_map(line_version)
}

fn line_version(line: &str) -> Option<OpenApiVersion> {
    let s = line.trim_start();
    let s = s.strip_prefix(QUOTES).unwrap_or(s);
    let s = s.strip_prefix("openapi")?;
    let s = s.strip_prefix(QUOTES).unwrap_or(s);
    let s = s.trim_start().strip_prefix(':')?.trim_start();
    let s = s.strip_prefix(QUOTES).unwrap_or(s);
    if s.starts_with("3.0.") {
        Some(OpenApiVersion::V30)
    } else if s.starts_with("3.1.") {
        Some(OpenApiVersion::V31)
    } else {
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use OpenApiVersion::*;

    #[test]
    fn yaml_and_json_forms() {
        assert_eq!(openapi_version("openapi: 3.0.3\ninfo: {}"), Some(V30));
        assert_eq!(openapi_version("openapi: '3.1.0'"), Some(V31));
        assert_eq!(openapi_version("{\n  \"openapi\": \"3.1.0\",\n}"), Some(V31));
        assert_eq!(openapi_version("# c\n\nopenapi : \"3.0.0\""), Some(V30));
    }

    #[test]
    fn non_matches() {
        assert_eq!(openapi_version("swagger: '2.0'"), None);
        assert_eq!(openapi_version("openapi: 4.0.0"), None);
        assert_eq!(openapi_version("  - openapi: 3.1.0"), None);
        assert_eq!(openapi_version(""), None);
        let late = format!("{}openapi: 3.1.0", "x: 1\n".repeat(200));
        assert_eq!(openapi_version(&late), None);
    }
}
