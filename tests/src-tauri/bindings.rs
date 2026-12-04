#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use std::fs;
use std::path::PathBuf;

const COMMITTED: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../src/shared/api/bindings.ts");

fn generate() -> String {
    let dir = tempfile::tempdir().expect("temp dir");
    feedora_app_lib::export_bindings(dir.path()).expect("export TypeScript bindings");
    fs::read_to_string(dir.path().join("bindings.ts")).expect("read generated bindings")
}

#[test]
fn committed_bindings_match_rust_definitions() {
    let generated = generate();

    if std::env::var_os("UPDATE_BINDINGS").is_some() {
        fs::write(PathBuf::from(COMMITTED), &generated).expect("write bindings.ts");
        return;
    }

    let committed = fs::read_to_string(COMMITTED).expect("read src/shared/api/bindings.ts");
    assert_eq!(
        committed, generated,
        "src/shared/api/bindings.ts does not match the Rust definitions; run UPDATE_BINDINGS=1 cargo test -p feedora-app --test bindings to regenerate"
    );
}
