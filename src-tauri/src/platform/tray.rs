//! The menu-bar status item. Builds it once, then updates the title, tooltip and
//! menu in place.
//!
//! The count is read from SQLite here, never pushed in from the UI, so the badge
//! cannot drift from the database. The UI only supplies preferences and copy
//! (`tray_configure`). Anything that writes articles calls [`request_sync`] once, and
//! the debounce turns a refresh burst into a single `count(*)`.

use std::sync::atomic::{AtomicBool, Ordering};

use parking_lot::{Mutex, MutexGuard};
use std::time::Duration;

use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager};
use tauri_specta::Event;

use crate::platform::events::{LibraryChanged, TrayMarkAllRead};
use crate::state::AppState;
use crate::tray::{Render, TrayClick, TrayConfig, render};

/// One status item for the whole app; it is never rebuilt while running.
pub const TRAY_ID: &str = "feedora";

const UNREAD_ID: &str = "tray-unread";
const OPEN_ID: &str = "tray-open";
const REFRESH_ID: &str = "tray-refresh";
const MARK_ALL_ID: &str = "tray-mark-all-read";
const QUIT_ID: &str = "tray-quit";

/// Coalesces the burst of writes a refresh produces into one database read.
const SYNC_DEBOUNCE: Duration = Duration::from_millis(150);

struct MenuItems {
    unread: MenuItem<tauri::Wry>,
    open: MenuItem<tauri::Wry>,
    refresh: MenuItem<tauri::Wry>,
    mark_all: MenuItem<tauri::Wry>,
    quit: MenuItem<tauri::Wry>,
}

struct Inner {
    config: TrayConfig,
    unread: i32,
    applied: Render,
    pending_mark_all: bool,
}

pub struct TrayState {
    inner: Mutex<Inner>,
    items: MenuItems,
    scheduled: AtomicBool,
}

/// The subset of the render that has to be pushed to AppKit/GTK.
struct Change {
    title: Option<Option<String>>,
    tooltip: Option<String>,
    visible: Option<bool>,
    click: Option<TrayClick>,
    unread_text: Option<String>,
    mark_all_enabled: Option<bool>,
}

impl TrayState {
    fn new(config: TrayConfig, items: MenuItems) -> Self {
        let applied = render(&config, 0);
        Self {
            inner: Mutex::new(Inner {
                config,
                unread: 0,
                applied,
                pending_mark_all: false,
            }),
            items,
            scheduled: AtomicBool::new(false),
        }
    }

    fn lock(&self) -> MutexGuard<'_, Inner> {
        self.inner.lock()
    }

    fn set_config(&self, config: TrayConfig) {
        self.lock().config = config;
    }

    fn set_unread(&self, unread: i32) {
        self.lock().unread = unread;
    }

    fn current_unread(&self) -> i32 {
        self.lock().unread
    }

    fn config(&self) -> TrayConfig {
        self.lock().config.clone()
    }

    /// Replaces the applied snapshot and reports only what changed.
    fn take_change(&self) -> Change {
        let mut inner = self.lock();
        let next = render(&inner.config, inner.unread);
        let change = Change {
            title: (next.title != inner.applied.title).then(|| next.title.clone()),
            tooltip: (next.tooltip != inner.applied.tooltip).then(|| next.tooltip.clone()),
            visible: (next.visible != inner.applied.visible).then_some(next.visible),
            click: (next.click != inner.applied.click).then_some(next.click),
            unread_text: (next.unread_text != inner.applied.unread_text)
                .then(|| next.unread_text.clone()),
            mark_all_enabled: (next.mark_all_enabled != inner.applied.mark_all_enabled)
                .then_some(next.mark_all_enabled),
        };
        inner.applied = next;
        change
    }

    fn mark_pending_mark_all(&self) {
        self.lock().pending_mark_all = true;
    }

    fn take_pending_mark_all(&self) -> bool {
        std::mem::take(&mut self.lock().pending_mark_all)
    }
}

fn build_menu(
    app: &AppHandle,
    config: &TrayConfig,
) -> tauri::Result<(Menu<tauri::Wry>, MenuItems)> {
    let unread = MenuItem::with_id(
        app,
        UNREAD_ID,
        render(config, 0).unread_text,
        false,
        None::<&str>,
    )?;
    let open = MenuItem::with_id(app, OPEN_ID, &config.labels.open, true, None::<&str>)?;
    let refresh = MenuItem::with_id(app, REFRESH_ID, &config.labels.refresh, true, None::<&str>)?;
    let mark_all = MenuItem::with_id(
        app,
        MARK_ALL_ID,
        &config.labels.mark_all_read,
        false,
        None::<&str>,
    )?;
    let quit = MenuItem::with_id(app, QUIT_ID, &config.labels.quit, true, None::<&str>)?;
    let separator = PredefinedMenuItem::separator(app)?;
    let menu = Menu::with_items(
        app,
        &[&unread, &separator, &open, &refresh, &mark_all, &quit],
    )?;
    Ok((
        menu,
        MenuItems {
            unread,
            open,
            refresh,
            mark_all,
            quit,
        },
    ))
}

/// Builds the status item once and reads the initial count from the database.
pub fn install(app: &AppHandle) -> tauri::Result<()> {
    if app.tray_by_id(TRAY_ID).is_some() {
        return Ok(());
    }
    let config = TrayConfig::default();
    let (menu, items) = build_menu(app, &config)?;
    let icon = tauri::image::Image::from_bytes(include_bytes!("../../icons/tray-icon.png"))?;

    let builder = TrayIconBuilder::with_id(TRAY_ID)
        .icon(icon)
        .tooltip(render(&config, 0).tooltip)
        .menu(&menu)
        .show_menu_on_left_click(config.click == TrayClick::Menu)
        .on_menu_event(on_menu_event)
        .on_tray_icon_event(on_icon_event);
    builder.build(app)?;

    app.manage(TrayState::new(config, items));
    sync_now(app);
    tracing::info!(
        unread = app.state::<TrayState>().current_unread(),
        "status item installed"
    );
    Ok(())
}

/// Applies new preferences and labels; the count is unchanged, so no database read.
pub fn configure(app: &AppHandle, config: TrayConfig) {
    let Some(state) = app.try_state::<TrayState>() else {
        return;
    };
    state.set_config(config);
    let config = state.config();
    tracing::info!(
        show_icon = config.show_icon,
        show_unread = config.show_unread,
        click = ?config.click,
        "menu bar preferences applied"
    );
    // The item handles are immutable; only their text changes with the locale.
    warn_on(
        state.items.open.set_text(&config.labels.open),
        "localize open",
    );
    warn_on(
        state.items.refresh.set_text(&config.labels.refresh),
        "localize refresh",
    );
    warn_on(
        state.items.mark_all.set_text(&config.labels.mark_all_read),
        "localize mark-all",
    );
    warn_on(
        state.items.quit.set_text(&config.labels.quit),
        "localize quit",
    );
    apply(app, &state);
}

/// True while the tray is visible: closing the window then hides it instead of
/// destroying it, so the next tray click returns to the same session.
pub fn hides_on_close(app: &AppHandle) -> bool {
    app.try_state::<TrayState>()
        .is_some_and(|state| state.lock().config.show_icon)
}

pub fn take_pending_mark_all(app: &AppHandle) -> bool {
    app.try_state::<TrayState>()
        .is_some_and(|state| state.take_pending_mark_all())
}

/// Schedules one count after the current burst of database writes settles.
pub fn request_sync(app: &AppHandle) {
    let Some(state) = app.try_state::<TrayState>() else {
        return;
    };
    if state.scheduled.swap(true, Ordering::AcqRel) {
        return;
    }
    let app = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        std::thread::sleep(SYNC_DEBOUNCE);
        sync_now(&app);
        // Cleared *after* the count, not before: a write that lands while the query
        // runs has to schedule another pass, or the badge stays one behind until
        // something else changes.
        if let Some(state) = app.try_state::<TrayState>() {
            state.scheduled.store(false, Ordering::Release);
        }
    });
}

fn sync_now(app: &AppHandle) {
    let Some(state) = app.try_state::<TrayState>() else {
        return;
    };
    let unread = match app.try_state::<AppState>() {
        Some(app_state) => match app_state.core.counts() {
            Ok(counts) => counts.unread,
            Err(error) => {
                // A failed count must never look like an empty library.
                tracing::warn!(
                    error = %error.message,
                    "could not count unread articles for the tray; keeping the last value"
                );
                state.current_unread()
            }
        },
        None => state.current_unread(),
    };
    state.set_unread(unread);
    apply(app, &state);
}

fn apply(app: &AppHandle, state: &TrayState) {
    let Some(tray) = app.tray_by_id(TRAY_ID) else {
        return;
    };
    let change = state.take_change();
    #[cfg(target_os = "macos")]
    if let Some(title) = change.title {
        warn_on(tray.set_title(title), "set the menu bar count");
    }
    #[cfg(not(target_os = "macos"))]
    let _ = change.title;
    if let Some(tooltip) = change.tooltip {
        warn_on(tray.set_tooltip(Some(tooltip)), "set the tray tooltip");
    }
    if let Some(visible) = change.visible {
        warn_on(tray.set_visible(visible), "toggle the tray icon");
    }
    if let Some(click) = change.click {
        warn_on(
            tray.set_show_menu_on_left_click(click == TrayClick::Menu),
            "change the tray click behaviour",
        );
    }
    if let Some(text) = change.unread_text {
        warn_on(
            state.items.unread.set_text(text),
            "update the unread menu item",
        );
    }
    if let Some(enabled) = change.mark_all_enabled {
        warn_on(
            state.items.mark_all.set_enabled(enabled),
            "toggle the mark-all menu item",
        );
    }
}

fn on_menu_event(app: &AppHandle, event: tauri::menu::MenuEvent) {
    match event.id().as_ref() {
        OPEN_ID => show_main_window(app),
        REFRESH_ID => refresh_all(app),
        MARK_ALL_ID => request_mark_all(app),
        QUIT_ID => app.exit(0),
        _ => {}
    }
}

fn on_icon_event(tray: &tauri::tray::TrayIcon, event: TrayIconEvent) {
    let TrayIconEvent::Click {
        button: MouseButton::Left,
        button_state: MouseButtonState::Up,
        ..
    } = event
    else {
        return;
    };
    let app = tray.app_handle();
    let opens_window = app
        .try_state::<TrayState>()
        .is_some_and(|state| state.lock().config.click == TrayClick::Window);
    if opens_window {
        show_main_window(app);
    }
}

pub fn show_main_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
        return;
    }
    if let Err(error) = crate::platform::window::create(app) {
        tracing::warn!(%error, "could not create the main window from the tray");
    }
}

/// Refreshes through the same core service the IPC command uses, then tells the
/// window to reload. A failed fetch is a per-feed status, never a zeroed count.
fn refresh_all(app: &AppHandle) {
    let core = app.state::<AppState>().core.clone();
    let handle = app.clone();
    tauri::async_runtime::spawn(async move {
        if let Err(error) = core.refresh_all().await {
            tracing::warn!(error = %error.message, "tray refresh failed");
        }
        if let Err(error) = LibraryChanged.emit(&handle) {
            tracing::warn!(%error, "could not notify the window about the tray refresh");
        }
    });
}

/// Mark-all is destructive, so the UI owns the confirmation. Rust only asks.
fn request_mark_all(app: &AppHandle) {
    let existed = app.get_webview_window("main").is_some();
    if !existed && let Some(state) = app.try_state::<TrayState>() {
        // A fresh window cannot hear the event yet; it picks it up on mount.
        state.mark_pending_mark_all();
    }
    show_main_window(app);
    if let Err(error) = TrayMarkAllRead.emit(app) {
        tracing::warn!(%error, "could not ask the window to confirm mark-all-read");
    }
}

/// A status item that cannot be updated should say so once, not fail silently.
fn warn_on(result: tauri::Result<()>, action: &str) {
    if let Err(error) = result {
        tracing::warn!(%error, action, "tray update failed");
    }
}
