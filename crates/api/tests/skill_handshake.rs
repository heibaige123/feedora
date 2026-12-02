#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use std::path::PathBuf;
use std::process::Command;
use std::sync::Arc;

use feedora_api::{ApiConfig, ApiServer};
use feedora_core::Core;
use feedora_db::Database;

#[tokio::test]
async fn the_python_skill_wakes_and_reads() {
    let dir = std::env::temp_dir().join(format!(
        "feedora-skill-{}-{}",
        std::process::id(),
        uuid::Uuid::new_v4().simple()
    ));
    let db = Database::open_in_memory().expect("db");
    db.migrate().expect("migrate");
    let core = Arc::new(Core::new(Arc::new(db)).expect("core"));
    let mut config = ApiConfig::new(&dir);
    config.port = 0;
    let server = ApiServer::start(config, core, "Feedora", "9.9.9").expect("server");
    let task = tokio::spawn(server.run());

    let script = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../../skills/feedora-assistant/scripts/feedora_api.py");
    let probe = Command::new("python3").arg("--version").output();
    if probe.map(|output| !output.status.success()).unwrap_or(true) {
        eprintln!("skipping: python3 is not available");
        task.abort();
        let _ = std::fs::remove_dir_all(&dir);
        return;
    }

    let home = dir.clone();
    let output = tokio::task::spawn_blocking(move || {
        Command::new("python3")
            .arg(&script)
            .arg("get")
            .arg("/api/version")
            .env("FEEDORA_HOME", &home)
            .output()
    })
    .await
    .expect("join")
    .expect("python3 available");

    assert!(
        output.status.success(),
        "stderr: {}",
        String::from_utf8_lossy(&output.stderr)
    );
    let stdout = String::from_utf8_lossy(&output.stdout);
    assert!(stdout.contains("\"version\": \"9.9.9\""), "{stdout}");
    task.abort();
    let _ = std::fs::remove_dir_all(&dir);
}
