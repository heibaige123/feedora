use std::sync::Arc;

use feedora_api::{ApiConfig, ApiServer};
use feedora_shared::{AppError, AppResult};
use tauri::Manager;

use crate::state::AppState;

/// Overrides the loopback port for the agent API; 0 asks the OS for a free one.
const PORT_ENV: &str = "FEEDORA_API_PORT";

/// Arms the lazily-opened loopback API. Nothing listens until an agent leaves a wake marker in
/// `~/.feedora/wake`, so a desktop session that no agent talks to exposes no port at all.
pub fn start(app: &tauri::AppHandle) -> AppResult<()> {
    let state = app.state::<AppState>();
    let home = app
        .path()
        .home_dir()
        .map_err(|error| AppError::io("Could not locate the home directory").with_source(error))?;

    let mut config = ApiConfig::new(home.join(".feedora"));
    if let Some(port) = port_override() {
        config.port = port;
    }

    let server = ApiServer::start(
        config,
        Arc::clone(&state.core),
        "Feedora",
        app.package_info().version.to_string(),
    )?;
    let endpoint = server.endpoint_path();
    tauri::async_runtime::spawn(server.run());
    tracing::info!(
        endpoint = %endpoint.display(),
        "agent API armed; the listener opens on wake"
    );
    Ok(())
}

fn port_override() -> Option<u16> {
    std::env::var(PORT_ENV).ok()?.trim().parse().ok()
}
