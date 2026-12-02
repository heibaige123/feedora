use std::net::{Ipv4Addr, SocketAddr};
use std::path::PathBuf;
use std::sync::Arc;
use std::time::Duration;

use feedora_core::Core;
use feedora_shared::AppResult;
use tokio::net::TcpListener;
use tokio::sync::watch;
use tokio::task::JoinHandle;

use crate::ApiState;
use crate::files::{Endpoint, RuntimeFiles};
use crate::routes;

pub const DEFAULT_PORT: u16 = 4710;
pub const DEFAULT_IDLE: Duration = Duration::from_secs(15 * 60);
pub const DEFAULT_POLL: Duration = Duration::from_millis(400);

pub struct ApiConfig {
    pub dir: PathBuf,
    pub port: u16,
    pub idle: Duration,
    pub poll: Duration,
}

impl ApiConfig {
    pub fn new(dir: impl Into<PathBuf>) -> Self {
        Self {
            dir: dir.into(),
            port: DEFAULT_PORT,
            idle: DEFAULT_IDLE,
            poll: DEFAULT_POLL,
        }
    }
}

/// Lazily opened loopback listener.
///
/// A desktop app that always binds a port is reachable by every local process; here the
/// socket only exists after an agent drops a wake marker and closes again after
/// [`ApiConfig::idle`] without a request. The token still guards every call.
pub struct ApiServer {
    config: ApiConfig,
    files: RuntimeFiles,
    state: ApiState,
}

struct Running {
    stop: watch::Sender<bool>,
    task: JoinHandle<()>,
}

impl ApiServer {
    pub fn start(
        config: ApiConfig,
        core: Arc<Core>,
        name: &'static str,
        version: impl Into<String>,
    ) -> AppResult<Self> {
        let files = RuntimeFiles::new(config.dir.clone());
        files.ensure_dir()?;
        // A crash or a hard kill skips the idle shutdown, leaving an endpoint that points at a
        // port nobody listens on any more; agents read this file before probing.
        files.unpublish();
        let token = files.token()?;
        let state = ApiState::new(core, name, version, token);
        Ok(Self {
            config,
            files,
            state,
        })
    }

    /// Where the skill looks for `{port, version}` once the listener is up.
    pub fn endpoint_path(&self) -> PathBuf {
        self.files.endpoint_path()
    }

    pub async fn run(self) {
        let mut last_wake = self.files.wake_marker();
        let mut running: Option<Running> = None;
        loop {
            running = self.tick(running, &mut last_wake).await;
            tokio::time::sleep(self.config.poll).await;
        }
    }

    async fn tick(
        &self,
        mut running: Option<Running>,
        last_wake: &mut Option<String>,
    ) -> Option<Running> {
        if let Some(handle) = running.take() {
            if self.state.idle_millis() >= millis(self.config.idle) {
                handle.stop().await;
                self.files.unpublish();
                return None;
            }
            return Some(handle);
        }

        let marker = self.files.wake_marker();
        if marker.is_none() || marker == *last_wake {
            return None;
        }
        *last_wake = marker;
        match self.open().await {
            Ok(handle) => Some(handle),
            Err(error) => {
                tracing::warn!(
                    error = %error.user_message,
                    "could not open the agent API listener"
                );
                None
            }
        }
    }

    async fn open(&self) -> AppResult<Running> {
        let listener = self.bind().await?;
        let address = listener.local_addr().map_err(|source| {
            feedora_shared::AppError::io("Could not read the agent API address").with_source(source)
        })?;
        self.files.publish(&Endpoint {
            port: address.port(),
            version: self.state.version.to_string(),
        })?;
        self.state.touch();
        tracing::info!(port = address.port(), "agent API listening");

        let (stop, mut stopped) = watch::channel(false);
        let app = routes::router(self.state.clone());
        let task = tokio::spawn(async move {
            let served = axum::serve(listener, app)
                .with_graceful_shutdown(async move {
                    let _ = stopped.wait_for(|stop| *stop).await;
                })
                .await;
            if let Err(error) = served {
                tracing::warn!(%error, "agent API listener stopped");
            }
        });
        Ok(Running { stop, task })
    }

    /// Falls back to an ephemeral port when the default one is taken, so a second editor
    /// window (or MrRSS on 1234) never blocks the skill.
    async fn bind(&self) -> AppResult<TcpListener> {
        let preferred = SocketAddr::from((Ipv4Addr::LOCALHOST, self.config.port));
        let taken = match TcpListener::bind(preferred).await {
            Ok(listener) => return Ok(listener),
            Err(error) => error,
        };
        // The published endpoint carries the real port, so a silent move is harmless for agents;
        // the warning exists for whoever set `FEEDORA_API_PORT` and expects it to be honoured.
        tracing::warn!(
            port = self.config.port,
            error = %taken,
            "agent API port is unavailable; asking the OS for a free one"
        );
        TcpListener::bind(SocketAddr::from((Ipv4Addr::LOCALHOST, 0)))
            .await
            .map_err(|source| {
                feedora_shared::AppError::io("Could not bind the agent API port")
                    .with_source(source)
            })
    }
}

impl Running {
    async fn stop(self) {
        let _ = self.stop.send(true);
        let _ = self.task.await;
    }
}

fn millis(duration: Duration) -> u64 {
    u64::try_from(duration.as_millis()).unwrap_or(u64::MAX)
}
