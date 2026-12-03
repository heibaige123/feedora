use feedora_shared::AppResult;
use tauri::AppHandle;

use crate::tray::TrayConfig;

/// Applies the menu-bar preferences the UI persisted. A no-op on mobile, where there
/// is no status item but the preferences still exist in the shared renderer store.
#[tauri::command]
#[specta::specta]
pub fn tray_configure(app: AppHandle, config: TrayConfig) -> AppResult<()> {
    let config = config.validated()?;
    #[cfg(desktop)]
    crate::platform::tray::configure(&app, config);
    #[cfg(not(desktop))]
    let _ = (app, config);
    Ok(())
}

/// Consumes a mark-all request that arrived while the window was being rebuilt.
#[tauri::command]
#[specta::specta]
pub fn tray_take_mark_all_read(app: AppHandle) -> bool {
    #[cfg(desktop)]
    let pending = crate::platform::tray::take_pending_mark_all(&app);
    #[cfg(not(desktop))]
    let pending = {
        let _ = app;
        false
    };
    pending
}
