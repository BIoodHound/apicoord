//! Pure logic for APICoord: no tauri dependency, no network.

pub mod schemas;

#[cfg(test)]
mod tests {
    #[test]
    fn core_builds() {
        assert_eq!(2 + 2, 4);
    }
}
