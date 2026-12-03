//! Tray data model: the preferences the UI pushes down and the pure mapping from
//! `(config, unread)` to what the status item shows.
//!
//! Kept free of OS glue so it compiles on mobile (where the tray command is a no-op)
//! and so the title/tooltip rules are unit-tested without an event loop. The status
//! item itself lives in `platform::tray`.

use feedora_shared::{AppError, AppResult};
use serde::Deserialize;

/// What the menu bar icon does on a left click.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, specta::Type)]
#[serde(rename_all = "snake_case")]
pub enum TrayClick {
    /// Drop the menu down (the macOS convention).
    Menu,
    /// Bring the main window forward; the menu stays on right click.
    Window,
}

/// Every visible string of the tray, localized by the UI.
#[derive(Debug, Clone, Deserialize, specta::Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct TrayLabels {
    pub unread: String,
    pub empty: String,
    pub open: String,
    pub refresh: String,
    pub mark_all_read: String,
    pub quit: String,
    pub tooltip: String,
}

impl TrayLabels {
    fn all(&self) -> [&str; 7] {
        [
            &self.unread,
            &self.empty,
            &self.open,
            &self.refresh,
            &self.mark_all_read,
            &self.quit,
            &self.tooltip,
        ]
    }
}

/// Preferences the UI pushes down; they are persisted in the renderer, not in SQLite.
#[derive(Debug, Clone, Deserialize, specta::Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct TrayConfig {
    pub show_icon: bool,
    pub show_unread: bool,
    pub show_zero: bool,
    pub click: TrayClick,
    pub labels: TrayLabels,
}

impl Default for TrayConfig {
    fn default() -> Self {
        Self {
            show_icon: true,
            show_unread: true,
            show_zero: false,
            click: TrayClick::Menu,
            labels: TrayLabels {
                unread: "{count} unread".to_string(),
                empty: "No unread articles".to_string(),
                open: "Open Feedora".to_string(),
                refresh: "Refresh All Feeds".to_string(),
                mark_all_read: "Mark All as Read".to_string(),
                quit: "Quit Feedora".to_string(),
                tooltip: "Feedora · {count} unread".to_string(),
            },
        }
    }
}

impl TrayConfig {
    /// Labels come from the renderer, so they are untrusted: bounded and non-empty.
    pub fn validated(self) -> AppResult<Self> {
        for label in self.labels.all() {
            let length = label.chars().count();
            if label.trim().is_empty() || length > 160 {
                return Err(AppError::invalid_input(
                    "Tray labels must be between 1 and 160 characters",
                ));
            }
        }
        Ok(self)
    }
}

/// Everything the status item renders, so an unchanged count writes nothing.
#[derive(Clone, PartialEq)]
pub struct Render {
    pub title: Option<String>,
    pub tooltip: String,
    pub unread_text: String,
    pub mark_all_enabled: bool,
    pub visible: bool,
    pub click: TrayClick,
}

pub fn render(config: &TrayConfig, unread: i32) -> Render {
    Render {
        title: title_text(config, unread),
        tooltip: tooltip_text(config, unread),
        unread_text: unread_text(config, unread),
        mark_all_enabled: unread > 0,
        visible: config.show_icon,
        click: config.click,
    }
}

/// macOS draws this right of the icon. Windows has no title, so it is ignored there;
/// Linux panels may or may not render it.
fn title_text(config: &TrayConfig, unread: i32) -> Option<String> {
    (config.show_unread && (unread > 0 || config.show_zero)).then(|| unread.to_string())
}

fn tooltip_text(config: &TrayConfig, unread: i32) -> String {
    config
        .labels
        .tooltip
        .replace("{count}", &unread.to_string())
}

fn unread_text(config: &TrayConfig, unread: i32) -> String {
    if unread > 0 {
        config.labels.unread.replace("{count}", &unread.to_string())
    } else {
        config.labels.empty.clone()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn config() -> TrayConfig {
        TrayConfig::default()
    }

    #[test]
    fn shows_the_count_when_unread_and_hides_it_at_zero() {
        assert_eq!(title_text(&config(), 12).as_deref(), Some("12"));
        assert_eq!(title_text(&config(), 0), None);
    }

    #[test]
    fn zero_is_opt_in() {
        let zero = TrayConfig {
            show_zero: true,
            ..config()
        };
        assert_eq!(title_text(&zero, 0).as_deref(), Some("0"));
    }

    #[test]
    fn the_count_can_be_hidden_while_the_icon_stays() {
        let hidden = TrayConfig {
            show_unread: false,
            show_zero: true,
            ..config()
        };
        assert_eq!(title_text(&hidden, 12), None);
        assert!(hidden.show_icon);
    }

    #[test]
    fn tooltip_keeps_the_app_name_and_the_count() {
        assert_eq!(tooltip_text(&config(), 128), "Feedora · 128 unread");
        assert_eq!(tooltip_text(&config(), 0), "Feedora · 0 unread");
    }

    #[test]
    fn menu_header_swaps_the_empty_copy() {
        assert_eq!(unread_text(&config(), 3), "3 unread");
        assert_eq!(unread_text(&config(), 0), "No unread articles");
    }

    #[test]
    fn mark_all_is_disabled_with_nothing_to_mark() {
        assert!(!render(&config(), 0).mark_all_enabled);
        assert!(render(&config(), 1).mark_all_enabled);
    }

    #[test]
    fn rejects_blank_labels() {
        let mut blank = config();
        blank.labels.open = "  ".to_string();
        assert!(blank.validated().is_err());
    }

    #[test]
    fn rejects_overlong_labels() {
        let mut long = config();
        long.labels.quit = "q".repeat(161);
        assert!(long.validated().is_err());
    }
}
