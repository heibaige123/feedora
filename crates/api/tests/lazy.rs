#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use std::sync::Arc;
use std::time::{Duration, Instant};

use feedora_api::{ApiConfig, ApiServer, RuntimeFiles};
use feedora_core::Core;
use feedora_db::Database;

fn temp_dir() -> std::path::PathBuf {
    std::env::temp_dir().join(format!(
        "feedora-api-lazy-{}-{}",
        std::process::id(),
        uuid::Uuid::new_v4().simple()
    ))
}

fn core() -> Arc<Core> {
    let db = Database::open_in_memory().expect("in-memory db");
    db.migrate().expect("migrate");
    Arc::new(Core::new(Arc::new(db)).expect("core"))
}

fn config(dir: &std::path::Path) -> ApiConfig {
    let mut config = ApiConfig::new(dir);
    config.port = 0;
    config.idle = Duration::from_millis(300);
    config.poll = Duration::from_millis(20);
    config
}

fn published_port(path: &std::path::Path) -> u16 {
    let endpoint: serde_json::Value =
        serde_json::from_str(&std::fs::read_to_string(path).expect("endpoint"))
            .expect("endpoint json");
    u16::try_from(endpoint["port"].as_u64().expect("port")).expect("u16 port")
}

#[tokio::test]
async fn the_listener_opens_on_wake_and_closes_when_idle() {
    let dir = temp_dir();
    let server = ApiServer::start(config(&dir), core(), "Feedora", "0.1.0").expect("server");
    let endpoint_path = server.endpoint_path();
    let files = RuntimeFiles::new(&dir);
    let task = tokio::spawn(server.run());

    assert!(!endpoint_path.exists(), "must stay closed until woken");
    tokio::time::sleep(Duration::from_millis(80)).await;
    assert!(
        !endpoint_path.exists(),
        "an old wake marker must not open the port"
    );

    // Agents wake the app by writing this marker; the app never writes it itself.
    std::fs::write(dir.join("wake"), "1").expect("wake");
    wait_until(Duration::from_secs(5), || endpoint_path.exists()).await;
    let port = published_port(&endpoint_path);
    let token = files.token().expect("token");
    assert_eq!(token.len(), 64);

    let response = http_get(port, "/api/version", &token).await;
    assert!(response.starts_with("HTTP/1.1 200"), "{response}");
    let anonymous = http_get(port, "/api/version", "wrong").await;
    assert!(anonymous.starts_with("HTTP/1.1 401"), "{anonymous}");

    wait_until(Duration::from_secs(5), || !endpoint_path.exists()).await;
    task.abort();
    let _ = std::fs::remove_dir_all(&dir);
}

#[tokio::test]
async fn a_stale_endpoint_is_cleared_on_start() {
    let dir = temp_dir();
    let files = RuntimeFiles::new(&dir);
    files.ensure_dir().expect("dir");
    files
        .publish(&feedora_api::Endpoint {
            port: 4710,
            version: "0.0.1".to_string(),
        })
        .expect("stale endpoint");

    let server = ApiServer::start(config(&dir), core(), "Feedora", "0.1.0").expect("server");

    assert!(
        !server.endpoint_path().exists(),
        "a crash leaves an endpoint that points at a dead port"
    );
    let _ = std::fs::remove_dir_all(&dir);
}

#[tokio::test]
async fn a_taken_port_falls_back_to_a_free_one() {
    let dir = temp_dir();
    let blocker = tokio::net::TcpListener::bind(("127.0.0.1", 0))
        .await
        .expect("blocker");
    let taken = blocker.local_addr().expect("blocker addr").port();

    let mut config = config(&dir);
    config.port = taken;
    let server = ApiServer::start(config, core(), "Feedora", "0.1.0").expect("server");
    let endpoint_path = server.endpoint_path();
    let files = RuntimeFiles::new(&dir);
    let task = tokio::spawn(server.run());

    // `run` seeds its comparison from the marker it finds on the first tick.
    tokio::time::sleep(Duration::from_millis(80)).await;
    // Agents wake the app by writing this marker; the app never writes it itself.
    std::fs::write(dir.join("wake"), "1").expect("wake");
    wait_until(Duration::from_secs(5), || endpoint_path.exists()).await;
    let port = published_port(&endpoint_path);
    assert_ne!(port, taken, "the published endpoint must be the real port");

    let response = http_get(port, "/api/version", &files.token().expect("token")).await;
    assert!(response.starts_with("HTTP/1.1 200"), "{response}");

    task.abort();
    drop(blocker);
    let _ = std::fs::remove_dir_all(&dir);
}

async fn http_get(port: u16, path: &str, token: &str) -> String {
    use tokio::io::{AsyncReadExt, AsyncWriteExt};

    let mut stream = tokio::net::TcpStream::connect(("127.0.0.1", port))
        .await
        .expect("connect");
    let request = format!(
        "GET {path} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nAuthorization: Bearer {token}\r\nConnection: close\r\n\r\n"
    );
    stream.write_all(request.as_bytes()).await.expect("write");
    let mut response = String::new();
    stream.read_to_string(&mut response).await.expect("read");
    response
}

async fn wait_until(deadline: Duration, mut ready: impl FnMut() -> bool) {
    let started = Instant::now();
    while started.elapsed() < deadline {
        if ready() {
            return;
        }
        tokio::time::sleep(Duration::from_millis(20)).await;
    }
    panic!("condition did not become true within {deadline:?}");
}
