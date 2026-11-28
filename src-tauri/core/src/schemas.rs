//! Bundled OpenAPI JSON Schemas, compiled into the binary.

pub const OAS_30: &str = include_str!("../schemas/oas-3.0.json");
pub const OAS_31: &str = include_str!("../schemas/oas-3.1.json");

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bundled_schemas_are_valid_json() {
        for s in [OAS_30, OAS_31] {
            serde_json::from_str::<serde_json::Value>(s).expect("valid json");
        }
    }
}
