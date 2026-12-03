#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use feedora_app_lib::commands::ensure_id;
use feedora_app_lib::commands::feeds::validate_url;
use feedora_app_lib::tray::TrayConfig;

#[test]
fn accepts_generated_ids() {
    assert!(ensure_id("5f1c2b3a-0000-4000-8000-000000000000", "id").is_ok());
    assert!(ensure_id("f1", "id").is_ok());
}

#[test]
fn rejects_empty_and_injection_payloads() {
    assert!(ensure_id("", "id").is_err());
    assert!(ensure_id("'; DROP TABLE feeds; --", "id").is_err());
    assert!(ensure_id("id with space", "id").is_err());
}

#[test]
fn rejects_overlong_ids() {
    assert!(ensure_id(&"a".repeat(65), "id").is_err());
}

#[test]
fn url_must_be_non_empty_and_bounded() {
    assert!(validate_url("   ").is_err());
    assert!(validate_url(&"https://e.com/".repeat(200)).is_err());
    assert_eq!(
        validate_url(" https://e.com/feed ").expect("should pass"),
        "https://e.com/feed"
    );
}

#[test]
fn tray_labels_must_be_bounded_and_non_empty() {
    assert!(TrayConfig::default().validated().is_ok());

    let blank = TrayConfig {
        labels: feedora_app_lib::tray::TrayLabels {
            open: "   ".into(),
            ..TrayConfig::default().labels
        },
        ..TrayConfig::default()
    };
    assert!(blank.validated().is_err());

    let overlong = TrayConfig {
        labels: feedora_app_lib::tray::TrayLabels {
            quit: "q".repeat(161),
            ..TrayConfig::default().labels
        },
        ..TrayConfig::default()
    };
    assert!(overlong.validated().is_err());
}
