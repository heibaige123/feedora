use std::sync::Arc;

use crate::Core;
use crate::types::RefreshProgress;

/// "A batch refresh moved on". Called from the worker that finished a feed, so the
/// listener must be cheap and must not touch the database — it turns one step into one
/// webview event, or drops it.
pub type RefreshListener = Arc<dyn Fn(RefreshProgress) + Send + Sync>;

impl Core {
    /// Registers the shell's progress sink. Core owns when a feed starts and finishes;
    /// whether anyone is watching (a tray-hidden window emits nothing) is the shell's
    /// business, not this callback's.
    pub fn observe_refresh_progress(&self, listener: RefreshListener) {
        *self
            .on_refresh
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner()) = Some(listener);
    }

    pub(crate) fn notify_refresh(&self, progress: RefreshProgress) {
        let listener = self
            .on_refresh
            .lock()
            .ok()
            .and_then(|registered| registered.clone());
        if let Some(listener) = listener {
            listener(progress);
        }
    }
}
