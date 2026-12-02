use serde::Serialize;

#[derive(Clone, Serialize, specta::Type, tauri_specta::Event)]
#[tauri_specta(event_name = "feedora://open-settings")]
pub struct OpenSettings;
