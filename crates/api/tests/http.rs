#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use std::sync::Arc;

use axum::Router;
use axum::body::Body;
use axum::http::{Request, StatusCode, header};
use axum::response::Response;
use feedora_api::{ApiState, RuntimeFiles};
use feedora_core::Core;
use feedora_db::{Database, repo};
use serde_json::{Value, json};
use tower::ServiceExt;

const TOKEN: &str = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
const HOST: &str = "127.0.0.1:4710";

fn state() -> ApiState {
    state_allow_writes(true)
}

/// The suite drives write endpoints, so the switch is on; the dedicated test below
/// covers the default (off) and the refusal it produces.
fn state_allow_writes(allowed: bool) -> ApiState {
    let db = Database::open_in_memory().expect("in-memory db");
    db.migrate().expect("migrate");
    seed(&db);
    let core = Core::new(Arc::new(db)).expect("core");
    core.set_agent_writes_allowed(allowed).expect("setting");
    ApiState::new(Arc::new(core), "Feedora", "0.1.0", TOKEN)
}

fn seed(db: &Database) {
    db.with_conn(|conn| {
        repo::feeds::insert(
            conn,
            &repo::NewFeed {
                id: "f1".to_string(),
                url: "https://f1.example.com/rss".to_string(),
                url_normalized: "https://f1.example.com/rss".to_string(),
                site_url: Some("https://f1.example.com".to_string()),
                title: "Source One".to_string(),
                description: None,
                icon_url: None,
                feed_type: "rss".to_string(),
                created_at: "2026-12-01T00:00:00.000Z".to_string(),
            },
        )?;
        let article_id = repo::articles::insert_or_get(
            conn,
            &repo::NewArticle {
                id: "a1".to_string(),
                url: Some("https://f1.example.com/post/1".to_string()),
                canonical_url_hash: None,
                title: "First post".to_string(),
                author: None,
                summary: Some("A short summary".to_string()),
                image_url: None,
                site_name: Some("Source One".to_string()),
                published_at: Some("2026-12-01T09:00:00.000Z".to_string()),
                first_seen_at: "2026-12-01T10:00:00.000Z".to_string(),
            },
        )?;
        repo::entries::insert(
            conn,
            &repo::NewEntry {
                id: "e1".to_string(),
                feed_id: "f1".to_string(),
                article_id,
                entry_key: "post-1".to_string(),
                fetched_at: "2026-12-01T10:00:00.000Z".to_string(),
                created_at: "2026-12-01T10:00:00.000Z".to_string(),
            },
        )?;
        Ok(())
    })
    .expect("seed");
}

fn app() -> Router {
    feedora_api::router(state())
}

fn app_allow_writes(allowed: bool) -> Router {
    feedora_api::router(state_allow_writes(allowed))
}

fn request(method: &str, path: &str) -> axum::http::request::Builder {
    Request::builder()
        .method(method)
        .uri(path)
        .header(header::HOST, HOST)
        .header(header::AUTHORIZATION, format!("Bearer {TOKEN}"))
}

async fn send(app: &Router, request: Request<Body>) -> (StatusCode, Value) {
    let response: Response = app.clone().oneshot(request).await.expect("response");
    read(response).await
}

async fn read(response: Response) -> (StatusCode, Value) {
    let status = response.status();
    let bytes = axum::body::to_bytes(response.into_body(), 4 * 1024 * 1024)
        .await
        .expect("body");
    let value = if bytes.is_empty() {
        Value::Null
    } else {
        serde_json::from_slice(&bytes)
            .unwrap_or_else(|_| Value::String(String::from_utf8_lossy(&bytes).into_owned()))
    };
    (status, value)
}

#[tokio::test]
async fn version_and_counts_are_reported() {
    let (status, body) = send(
        &app(),
        request("GET", "/api/version").body(Body::empty()).unwrap(),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["name"], "Feedora");
    assert_eq!(body["version"], "0.1.0");
    assert!(body["schemaVersion"].as_u64().unwrap() > 0);

    let (status, body) = send(
        &app(),
        request("GET", "/api/counts").body(Body::empty()).unwrap(),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["unread"], 1);
    assert_eq!(body["total"], 1);
}

#[tokio::test]
async fn missing_or_wrong_token_is_unauthorized() {
    let app = app();
    let anonymous = Request::builder()
        .uri("/api/feeds")
        .header(header::HOST, HOST)
        .body(Body::empty())
        .unwrap();
    let (status, body) = send(&app, anonymous).await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);
    assert_eq!(body["code"], "invalid_input");

    let wrong = Request::builder()
        .uri("/api/feeds")
        .header(header::HOST, HOST)
        .header(header::AUTHORIZATION, "Bearer not-the-token")
        .body(Body::empty())
        .unwrap();
    assert_eq!(send(&app, wrong).await.0, StatusCode::UNAUTHORIZED);
}

#[tokio::test]
async fn browser_and_foreign_hosts_are_forbidden() {
    let app = app();
    let cross_origin = Request::builder()
        .uri("/api/feeds")
        .header(header::HOST, HOST)
        .header(header::AUTHORIZATION, format!("Bearer {TOKEN}"))
        .header(header::ORIGIN, "https://attacker.example")
        .body(Body::empty())
        .unwrap();
    assert_eq!(send(&app, cross_origin).await.0, StatusCode::FORBIDDEN);

    let foreign_host = Request::builder()
        .uri("/api/feeds")
        .header(header::HOST, "192.168.1.9:4710")
        .header(header::AUTHORIZATION, format!("Bearer {TOKEN}"))
        .body(Body::empty())
        .unwrap();
    assert_eq!(send(&app, foreign_host).await.0, StatusCode::FORBIDDEN);
}

#[tokio::test]
async fn feeds_are_listed_and_removable() {
    let app = app();
    let (status, body) = send(
        &app,
        request("GET", "/api/feeds").body(Body::empty()).unwrap(),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body[0]["title"], "Source One");
    assert_eq!(body[0]["unread"], 1);

    let (status, _) = send(
        &app,
        request("DELETE", "/api/feeds/f1")
            .body(Body::empty())
            .unwrap(),
    )
    .await;
    assert_eq!(status, StatusCode::NO_CONTENT);
    let (_, body) = send(
        &app,
        request("GET", "/api/feeds").body(Body::empty()).unwrap(),
    )
    .await;
    assert!(body.as_array().unwrap().is_empty());
}

#[tokio::test]
async fn unknown_fields_and_bad_ids_are_rejected() {
    let app = app();
    let typo = request("POST", "/api/feeds")
        .header(header::CONTENT_TYPE, "application/json")
        .body(Body::from(
            json!({ "urlx": "https://example.com" }).to_string(),
        ))
        .unwrap();
    let (status, body) = send(&app, typo).await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(body["code"], "invalid_input");

    let injection = request("DELETE", "/api/feeds/%27%20OR%201=1%20--")
        .body(Body::empty())
        .unwrap();
    assert_eq!(send(&app, injection).await.0, StatusCode::BAD_REQUEST);
}

#[tokio::test]
async fn taxonomy_round_trip() {
    let app = app();
    let create = request("POST", "/api/groups")
        .header(header::CONTENT_TYPE, "application/json")
        .body(Body::from(json!({ "name": "Tech" }).to_string()))
        .unwrap();
    let (status, group) = send(&app, create).await;
    assert_eq!(status, StatusCode::CREATED);
    let group_id = group["id"].as_str().unwrap().to_string();

    let assign = request("POST", "/api/feeds/f1/group")
        .header(header::CONTENT_TYPE, "application/json")
        .body(Body::from(json!({ "groupId": group_id }).to_string()))
        .unwrap();
    assert_eq!(send(&app, assign).await.0, StatusCode::NO_CONTENT);

    let (_, groups) = send(
        &app,
        request("GET", "/api/groups").body(Body::empty()).unwrap(),
    )
    .await;
    assert_eq!(groups[0]["feedCount"], 1);

    let tags = request("POST", "/api/feeds/f1/tags")
        .header(header::CONTENT_TYPE, "application/json")
        .body(Body::from(json!({ "names": ["rust", "web"] }).to_string()))
        .unwrap();
    let (status, tags) = send(&app, tags).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(tags.as_array().unwrap().len(), 2);

    let (status, all_tags) = send(
        &app,
        request("GET", "/api/tags").body(Body::empty()).unwrap(),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(all_tags.as_array().unwrap().len(), 2);
}

#[tokio::test]
async fn articles_are_filtered_and_marked() {
    let app = app();
    let (status, body) = send(
        &app,
        request("GET", "/api/articles?view=unread&feedId=f1&limit=10")
            .body(Body::empty())
            .unwrap(),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["items"][0]["title"], "First post");
    assert_eq!(body["counts"]["unread"], 1);

    let read = request("POST", "/api/articles/a1/read")
        .header(header::CONTENT_TYPE, "application/json")
        .body(Body::from(json!({ "value": true }).to_string()))
        .unwrap();
    assert_eq!(send(&app, read).await.0, StatusCode::NO_CONTENT);

    let (_, body) = send(
        &app,
        request("GET", "/api/articles").body(Body::empty()).unwrap(),
    )
    .await;
    assert_eq!(body["items"][0]["isRead"], true);

    let mark = request("POST", "/api/articles/mark-all-read")
        .header(header::CONTENT_TYPE, "application/json")
        .body(Body::from(
            json!({ "feedId": "f1", "categoryId": null, "tagIds": [] }).to_string(),
        ))
        .unwrap();
    let (status, body) = send(&app, mark).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["changed"], 0);

    // The scope fields are required: a partial body is a client error, not a
    // silent "whole library".
    let partial = request("POST", "/api/articles/mark-all-read")
        .header(header::CONTENT_TYPE, "application/json")
        .body(Body::from(json!({ "feedId": "f1" }).to_string()))
        .unwrap();
    let (status, _) = send(&app, partial).await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
}

#[tokio::test]
async fn opml_round_trip() {
    let app = app();
    let (status, body) = send(
        &app,
        request("GET", "/api/opml").body(Body::empty()).unwrap(),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    let xml = body.as_str().expect("xml body").to_string();
    assert!(xml.contains("Source One"), "{xml}");

    let import = request("POST", "/api/opml")
        .header(header::CONTENT_TYPE, "text/xml")
        .body(Body::from(xml))
        .unwrap();
    let (status, summary) = send(&app, import).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(summary["skipped"], 1);
}

#[tokio::test]
async fn unknown_routes_return_json_errors() {
    let (status, body) = send(
        &app(),
        request("GET", "/api/nope").body(Body::empty()).unwrap(),
    )
    .await;
    assert_eq!(status, StatusCode::NOT_FOUND);
    assert_eq!(body["code"], "not_found");
}

#[tokio::test]
async fn index_describes_the_surface() {
    let (status, body) = send(&app(), request("GET", "/api").body(Body::empty()).unwrap()).await;
    assert_eq!(status, StatusCode::OK);
    assert!(body["endpoints"].as_array().unwrap().len() > 10);
}

#[test]
fn runtime_files_live_under_the_configured_dir() {
    let dir = tempfile::tempdir().expect("temp dir");
    let files = RuntimeFiles::new(dir.path());
    assert_eq!(files.endpoint_path(), dir.path().join("endpoint.json"));
}

#[tokio::test]
async fn writes_are_off_until_the_reader_allows_them() {
    let app = app_allow_writes(false);
    let (status, body) = send(
        &app,
        request("DELETE", "/api/feeds/f1")
            .body(Body::empty())
            .unwrap(),
    )
    .await;
    assert_eq!(status, StatusCode::FORBIDDEN);
    assert!(
        body["message"]
            .as_str()
            .unwrap_or_default()
            .contains("turned off"),
        "{body}"
    );

    // The token is checked first, so an unauthenticated caller cannot probe the switch.
    let anonymous = Request::builder()
        .method("DELETE")
        .uri("/api/feeds/f1")
        .header(header::HOST, HOST)
        .body(Body::empty())
        .unwrap();
    assert_eq!(send(&app, anonymous).await.0, StatusCode::UNAUTHORIZED);

    // Reading is unaffected, and the index says why a write would fail.
    let (status, _) = send(
        &app,
        request("GET", "/api/feeds").body(Body::empty()).unwrap(),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    let (_, index) = send(&app, request("GET", "/api").body(Body::empty()).unwrap()).await;
    assert_eq!(index["writesEnabled"], false);
}
