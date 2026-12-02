pub const SETTINGS_MENU_ID: &str = "settings";

#[cfg(debug_assertions)]
pub const DEVTOOLS_MENU_ID: &str = "devtools";

pub fn install(app: &tauri::AppHandle) -> tauri::Result<()> {
    #[cfg(target_os = "macos")]
    install_macos(app)?;

    #[cfg(not(target_os = "macos"))]
    let _ = app;

    Ok(())
}

#[cfg(target_os = "macos")]
fn install_macos(app: &tauri::AppHandle) -> tauri::Result<()> {
    use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};

    let menu = Menu::default(app)?;
    let settings = MenuItem::with_id(
        app,
        SETTINGS_MENU_ID,
        "Settings…",
        true,
        Some("CmdOrCtrl+,"),
    )?;
    #[cfg(debug_assertions)]
    let devtools = MenuItem::with_id(
        app,
        DEVTOOLS_MENU_ID,
        "Developer Tools",
        true,
        Some("CmdOrCtrl+Alt+I"),
    )?;

    let items = menu.items()?;
    if let Some(app_menu) = items.first().and_then(|item| item.as_submenu()) {
        app_menu.insert(&settings, 2)?;
        #[cfg(debug_assertions)]
        app_menu.insert(&devtools, 3)?;
        app_menu.insert(
            &PredefinedMenuItem::separator(app)?,
            #[cfg(debug_assertions)]
            4,
            #[cfg(not(debug_assertions))]
            3,
        )?;
    }

    app.set_menu(menu)?;
    Ok(())
}
