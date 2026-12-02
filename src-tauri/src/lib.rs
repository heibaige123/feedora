pub mod commands;
pub mod logging;
pub mod platform;
pub mod state;

use std::path::Path;

use tauri::Manager;
use tauri_specta::{Builder, Event, collect_commands, collect_events};

use platform::events::OpenSettings;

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
            commands::transfer::backup_create,
            commands::articles::articles_list,
            commands::articles::article_get,
            commands::articles::article_set_read,
            commands::articles::article_set_starred,
            commands::articles::articles_mark_all_read,
            commands::articles::preview_open,
            commands::articles::preview_set_bounds,
            commands::articles::preview_set_visible,
            commands::articles::preview_close,
        ])
        .events(collect_events![OpenSettings])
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

fn semantic_config() -> specta_typescript::semantic::Configuration {
    specta_typescript::semantic::Configuration::empty().enable_lossless_floats()
}

pub fn run() {
    #[cfg(debug_assertions)]
    let _ = tracing_subscriber::fmt()
        .with_max_level(tracing::Level::INFO)
        .try_init();

    let builder = builder();

    #[cfg(debug_assertions)]
    if let Err(error) = export_bindings(Path::new(BINDINGS_DIR)) {
        tracing::warn!(%error, "failed to export TypeScript bindings");
    }

    let shell = tauri::Builder::default().plugin(tauri_plugin_opener::init());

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
            app.manage(state);
            #[cfg(desktop)]
            if let Err(error) = platform::agent::start(app.handle()) {
                tracing::warn!(error = %error.user_message, "agent API is unavailable");
            }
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
        .run(tauri::generate_context!())
        .expect("Tauri event loop exited unexpectedly");
}
