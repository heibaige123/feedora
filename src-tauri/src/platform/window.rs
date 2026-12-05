#[cfg(desktop)]
use tauri::Manager;
#[cfg(target_os = "macos")]
use tauri::utils::TitleBarStyle;
#[cfg(target_os = "macos")]
use tauri::utils::config::LogicalPosition;
use tauri::utils::config::WindowConfig;
use tauri::webview::WebviewWindowBuilder;
use tauri::{AppHandle, WebviewUrl, WebviewWindow};
use tauri_plugin_opener::open_url;

// wry measures y from the top of a container whose height excludes the buttons,
// so 24 matches AppKit's default top inset; each +1 moves the lights down 1pt.
#[cfg(target_os = "macos")]
const TRAFFIC_LIGHT: LogicalPosition = LogicalPosition { x: 18.0, y: 24.0 };

#[cfg(target_os = "macos")]
fn hide_title_bar(config: WindowConfig) -> WindowConfig {
    WindowConfig {
        title_bar_style: TitleBarStyle::Overlay,
        hidden_title: true,
        traffic_light_position: Some(TRAFFIC_LIGHT),
        ..config
    }
}

fn is_app_url(url: &tauri::Url) -> bool {
    match url.scheme() {
        "tauri" | "blob" | "data" | "about" | "asset" => true,
        "http" | "https" => is_dev_server(url),
        _ => false,
    }
}

fn is_dev_server(url: &tauri::Url) -> bool {
    url.host_str() == Some("localhost") && url.port() == Some(1420)
}

fn window_config() -> WindowConfig {
    WindowConfig {
        label: "main".to_string(),
        title: "Feedora".to_string(),
        width: 1280.0,
        height: 820.0,
        min_width: Some(360.0),
        min_height: Some(520.0),
        maximized: true,
        url: WebviewUrl::App("index.html".into()),
        ..Default::default()
    }
}

pub fn create(app: &AppHandle) -> tauri::Result<WebviewWindow> {
    let config = window_config();
    #[cfg(target_os = "macos")]
    let config = hide_title_bar(config);

    let window = WebviewWindowBuilder::from_config(app, &config)?
        // A backstop, not the path a reader's click takes: the body's links are opened
        // by the renderer (`readerLinks.ts`), because a click inside a sandboxed `blob:`
        // body never reaches this hook. What it still catches is any other navigation
        // that would replace the app with a page.
        .on_navigation(|url| {
            if is_app_url(url) {
                return true;
            }
            if matches!(url.scheme(), "http" | "https") {
                let _ = open_url(url.as_str(), None::<&str>);
            }
            false
        })
        .build()?;
    park_on_close(&window);
    Ok(window)
}

/// With a visible menu-bar icon the window is the session's view, not the app: the
/// close button hides it so the next tray click returns to the same list and reader.
/// Without the icon (or on mobile) the platform default applies unchanged.
fn park_on_close(window: &WebviewWindow) {
    let target = window.clone();
    window.on_window_event(move |event| {
        let tauri::WindowEvent::CloseRequested { api, .. } = event else {
            return;
        };
        #[cfg(desktop)]
        if crate::platform::tray::hides_on_close(target.app_handle()) {
            api.prevent_close();
            let _ = target.hide();
        }
        #[cfg(not(desktop))]
        {
            let _ = (api, &target);
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn opens_filling_the_screen() {
        assert!(window_config().maximized);
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn macos_hides_the_system_title_bar() {
        let config = hide_title_bar(WindowConfig::default());

        assert_eq!(config.title_bar_style, TitleBarStyle::Overlay);
        assert!(config.hidden_title);
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn macos_insets_the_traffic_lights() {
        let config = hide_title_bar(WindowConfig::default());

        assert_eq!(config.traffic_light_position, Some(TRAFFIC_LIGHT));
    }
}
