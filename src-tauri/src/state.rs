use std::path::PathBuf;
use std::sync::Arc;

use feedora_core::Core;
use feedora_db::Database;
use feedora_shared::{AppError, AppResult};
use tauri::Manager;

pub struct AppState {
    pub core: Arc<Core>,
    pub db: Arc<Database>,
    pub db_path: PathBuf,
}

pub fn init(app: &tauri::AppHandle) -> AppResult<AppState> {
    let data_dir = app.path().app_data_dir().map_err(|error| {
        AppError::io("Could not locate the app data directory").with_source(error)
    })?;
    let db_path = data_dir.join("feedora.db");

    let db = Arc::new(Database::open(&db_path)?);
    let before = db.schema_version()?;
    if before > 0 && before < feedora_db::LATEST_VERSION {
        let copy = data_dir.join(format!("feedora.db.v{before}-pre-upgrade"));
        match db.snapshot(&copy) {
            Ok(()) => tracing::info!(path = %copy.display(), "saved a pre-upgrade copy"),
            Err(error) => tracing::warn!(
                error = %error.message,
                "could not save a pre-upgrade copy; migrating anyway"
            ),
        }
    }
    let schema_version = db.migrate()?;
    tracing::info!(
        db_path = %db_path.display(),
        schema_version,
        "database opened and migrated to the current version"
    );

    let core = Arc::new(Core::new(Arc::clone(&db))?.with_icon_dir(data_dir.join("icons")));
    match core.prune_logs(50) {
        Ok(0) => {}
        Ok(removed) => tracing::info!(removed, "pruned expired fetch logs"),
        Err(error) => tracing::warn!(error = %error.message, "Could not prune fetch logs"),
    }

    Ok(AppState { core, db, db_path })
}
