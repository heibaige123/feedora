use serde::Serialize;

#[derive(Clone, Serialize, specta::Type, tauri_specta::Event)]
#[tauri_specta(event_name = "feedora://open-settings")]
pub struct OpenSettings;

/// The tray asked to mark everything read. Rust does not write on its own: the
/// window owns the confirmation, so the request travels as an event.
#[derive(Clone, Serialize, specta::Type, tauri_specta::Event)]
#[tauri_specta(event_name = "feedora://tray-mark-all-read")]
pub struct TrayMarkAllRead;

/// The tray refreshed feeds outside the UI's request; the window reloads so its
/// list and counts come from the database again.
#[derive(Clone, Serialize, specta::Type, tauri_specta::Event)]
#[tauri_specta(event_name = "feedora://library-changed")]
pub struct LibraryChanged;

/// A background body fetch finished. The detail already reached the window with
/// `bodyPending`, which is what lets the reader paint the excerpt instead of a
/// skeleton; this event is how the stored text (or the failure) catches up.
#[derive(Clone, Serialize, specta::Type, tauri_specta::Event)]
#[tauri_specta(event_name = "feedora://article-body")]
#[serde(rename_all = "camelCase")]
pub struct ArticleBody {
    pub article_id: String,
    /// False when the fetch failed: the reader stops waiting and shows the excerpt.
    pub stored: bool,
}
