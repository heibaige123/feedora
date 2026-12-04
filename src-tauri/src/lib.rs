pub mod commands;
pub mod logging;
pub mod platform;
pub mod state;
pub mod tray;

use std::path::Path;

use tauri::Manager;
use tauri_specta::{Builder, Event, collect_commands, collect_events};

use platform::events::{
    ArticleBody, LibraryChanged, OpenSettings, RefreshProgress, TrayMarkAllRead,
};

// Only the debug build writes bindings; a release build would flag this as dead code.
#[cfg(debug_assertions)]
const BINDINGS_DIR: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../src/shared/api");

pub fn builder() -> Builder<tauri::Wry> {
    Builder::<tauri::Wry>::new()
        .commands(collect_commands![
            commands::app::app_info,
            commands::app::storage_usage,
            commands::app::storage_set_limit,
            commands::app::storage_purge,
            commands::app::agent_writes_allowed,
            commands::app::agent_writes_set_allowed,
            commands::feeds::feeds_list,
            commands::feeds::feeds_discover,
            commands::feeds::feeds_add,
            commands::feeds::feeds_refresh,
            commands::feeds::feeds_refresh_all,
            commands::feeds::feeds_remove,
            commands::feeds::feeds_icon,
            commands::taxonomy::groups_list,
            commands::taxonomy::groups_create,
            commands::taxonomy::groups_rename,
            commands::taxonomy::groups_remove,
            commands::taxonomy::feeds_set_group,
            commands::taxonomy::groups_reorder,
            commands::taxonomy::feeds_reorder,
            commands::taxonomy::tags_list,
            commands::taxonomy::feeds_set_tags,
            commands::taxonomy::tags_rename,
            commands::taxonomy::tags_remove,
            commands::transfer::opml_export,
            commands::transfer::opml_import,
            commands::articles::articles_list,
            commands::articles::article_get,
            commands::articles::articles_prefetch_bodies,
            commands::articles::article_summary_regenerate,
            commands::articles::articles_summarize,
            commands::articles::article_set_read,
            commands::articles::article_set_starred,
            commands::articles::article_set_position,
            commands::articles::articles_mark_all_read,
            commands::articles::preview_open,
            commands::articles::preview_set_bounds,
            commands::articles::preview_set_visible,
            commands::articles::preview_close,
            commands::tray::tray_configure,
            commands::tray::tray_take_mark_all_read,
        ])
        .events(collect_events![
            OpenSettings,
            TrayMarkAllRead,
            LibraryChanged,
            ArticleBody,
            RefreshProgress
        ])
        .semantic_types(semantic_config())
        .disable_serde_phases()
}

pub fn export_bindings(dir: &Path) -> Result<(), String> {
    builder()
        .export(
            specta_typescript::Typescript::default(),
            dir.join("bindings.ts"),
        )
        .map_err(|error| format!("failed to export TypeScript bindings: {error}"))
}

/// Tray + agent listener. Both are optional: a failure is logged, never fatal.
#[cfg(desktop)]
fn start_desktop_services(app: &tauri::App, core: &feedora_core::Core) {
    // One status item for the process; a failure must not keep the reader from starting.
    if let Err(error) = platform::tray::install(app.handle()) {
        tracing::warn!(%error, "menu bar icon is unavailable");
    }
    let tray_handle = app.handle().clone();
    core.observe_changes(std::sync::Arc::new(move || {
        platform::tray::request_sync(&tray_handle);
    }));
    if let Err(error) = platform::agent::start(app.handle()) {
        tracing::warn!(error = %error.user_message, "agent API is unavailable");
    }
}

#[cfg(not(desktop))]
fn start_desktop_services(_app: &tauri::App, _core: &feedora_core::Core) {}

/// Forwards batch-refresh steps to the window, and only to a window the reader can
/// see: `close to tray` means nobody is watching, and a hidden run must not wake the
/// webview once per feed.
fn relay_refresh_progress(app: &tauri::App, core: &feedora_core::Core) {
    let handle = app.handle().clone();
    core.observe_refresh_progress(std::sync::Arc::new(
        move |step: feedora_core::RefreshProgress| {
            let visible = handle
                .get_webview_window("main")
                .and_then(|window| window.is_visible().ok())
                .unwrap_or(false);
            if !visible {
                return;
            }
            let payload = RefreshProgress {
                feed_id: step.feed_id,
                done: step.done,
                total: step.total,
                running: step.running,
            };
            if let Err(error) = payload.emit(&handle) {
                tracing::warn!(%error, "failed to emit a refresh progress event");
            }
        },
    ));
}

/// Forwards every finished body fetch to the window. Registered on every platform,
/// unlike the tray: a mobile reader waits for the same text.
fn relay_body_events(app: &tauri::App, core: &feedora_core::Core) {
    let handle = app.handle().clone();
    core.observe_bodies(std::sync::Arc::new(
        move |event: &feedora_core::BodyEvent| {
            let payload = ArticleBody {
                article_id: event.article_id.clone(),
                stored: event.stored,
            };
            if let Err(error) = payload.emit(&handle) {
                tracing::warn!(%error, "failed to emit a body event");
            }
        },
    ));
}

fn semantic_config() -> specta_typescript::semantic::Configuration {
    specta_typescript::semantic::Configuration::empty().enable_lossless_floats()
}

/// The plugins every build registers.
///
/// The HTTP plugin answers renderer requests only for URLs its capability allows; the
/// capability grants none, so today every call is refused. Two settings keep that
/// boundary honest: `scopeRedirects` (tauri.conf.json) also scopes every redirect hop,
/// and the Cargo features leave out the cookie jar and the system proxy.
fn with_plugins(builder: tauri::Builder<tauri::Wry>) -> tauri::Builder<tauri::Wry> {
    builder
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_http::init())
}

pub fn run() {
    #[cfg(debug_assertions)]
    let _ = tracing_subscriber::fmt()
        .with_max_level(tracing::Level::INFO)
        .try_init();

    let builder = builder();

    // jieba parses its ~5 MB dictionary on first use; paying that inside the first
    // article open would show up as a stalled reader.
    std::thread::spawn(feedora_summary::warm_up);

    #[cfg(debug_assertions)]
    if let Err(error) = export_bindings(Path::new(BINDINGS_DIR)) {
        tracing::warn!(%error, "failed to export TypeScript bindings");
    }

    let shell = with_plugins(tauri::Builder::default());

    #[expect(
        clippy::expect_used,
        reason = "there is nothing left to do when the event loop fails"
    )]
    shell
        .invoke_handler(builder.invoke_handler())
        .setup(move |app| {
            if let Some(guard) = logging::install(app.handle()) {
                // Managed state lives as long as the app, so the writer thread is flushed
                // and joined on the way out instead of being killed mid-batch.
                app.manage(guard);
            }
            tracing::info!(
                version = env!("CARGO_PKG_VERSION"),
                os = std::env::consts::OS,
                "starting Feedora"
            );
            builder.mount_events(app);
            platform::window::create(app.handle())?;
            let state = state::init(app.handle())?;
            let core = std::sync::Arc::clone(&state.core);
            app.manage(state);
            relay_body_events(app, &core);
            relay_refresh_progress(app, &core);
            start_desktop_services(app, &core);
            platform::menu::install(app.handle())?;
            Ok(())
        })
        .on_menu_event(|app, event| {
            if event.id().as_ref() == platform::menu::SETTINGS_MENU_ID
                && let Err(error) = OpenSettings.emit(app)
            {
                tracing::warn!(%error, "failed to emit settings event");
            }
        })
        .build(tauri::generate_context!())
        .expect("Tauri event loop exited unexpectedly")
        .run(|app, event| {
            // A hidden window (close-to-tray) is invisible to the dock; clicking the
            // dock icon asks the app to reopen itself.
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Reopen {
                has_visible_windows: false,
                ..
            } = event
            {
                platform::tray::show_main_window(app);
            }
            #[cfg(not(target_os = "macos"))]
            let _ = (app, event);
        });
}
