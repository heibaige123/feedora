#![deny(unsafe_code)]

mod auth;
mod error;
mod extract;
mod files;
mod routes;
mod runtime;

pub use error::ApiError;
pub use files::{Endpoint, RuntimeFiles};
pub use routes::router;
pub use runtime::{ApiConfig, ApiServer};

use std::sync::Arc;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::Instant;

use feedora_core::Core;

/// Everything a handler needs: the domain services, the identity we report, and the
/// liveness counters the lazy listener uses to decide when to close the socket.
#[derive(Clone)]
pub struct ApiState {
    pub core: Arc<Core>,
    pub name: &'static str,
    pub version: Arc<str>,
    pub token: Arc<str>,
    started: Instant,
    last_request_ms: Arc<AtomicU64>,
}

impl ApiState {
    pub fn new(
        core: Arc<Core>,
        name: &'static str,
        version: impl Into<String>,
        token: impl Into<String>,
    ) -> Self {
        Self {
            core,
            name,
            version: Arc::from(version.into()),
            token: Arc::from(token.into()),
            started: Instant::now(),
            last_request_ms: Arc::new(AtomicU64::new(0)),
        }
    }

    /// Called by the guard for every authenticated request; the lazy loop reads it.
    pub fn touch(&self) {
        self.last_request_ms
            .store(self.elapsed_ms(), Ordering::Relaxed);
    }

    pub fn idle_millis(&self) -> u64 {
        self.elapsed_ms()
            .saturating_sub(self.last_request_ms.load(Ordering::Relaxed))
    }

    fn elapsed_ms(&self) -> u64 {
        u64::try_from(self.started.elapsed().as_millis()).unwrap_or(u64::MAX)
    }
}
