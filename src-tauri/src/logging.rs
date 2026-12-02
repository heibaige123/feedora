use std::path::{Path, PathBuf};

use tauri::{AppHandle, Manager};
use tracing_appender::non_blocking::WorkerGuard;
use tracing_appender::rolling::{RollingFileAppender, Rotation};

const DIR: &str = "logs";
const PREFIX: &str = "feedora";
const SUFFIX: &str = "log";
const KEEP_FILES: usize = 5;

/// A release build has no console (`windows_subsystem = "windows"` hides stderr too), so a
/// rotating file in the app data directory is the only place a warning survives.
///
/// The returned guard owns the writer thread: dropping it closes the channel and flushes the
/// remaining lines, which is why the caller keeps it in managed state.
pub fn install(app: &AppHandle) -> Option<WorkerGuard> {
    // A debug build already installed a terminal subscriber in `run`.
    if tracing::dispatcher::has_been_set() {
        return None;
    }
    let dir: PathBuf = app.path().app_data_dir().ok()?.join(DIR);
    install_in(&dir)
}

fn install_in(dir: &Path) -> Option<WorkerGuard> {
    let file = RollingFileAppender::builder()
        .rotation(Rotation::DAILY)
        .filename_prefix(PREFIX)
        .filename_suffix(SUFFIX)
        .max_log_files(KEEP_FILES)
        .build(dir)
        .ok()?;
    let (writer, guard) = tracing_appender::non_blocking(file);
    tracing_subscriber::fmt()
        .with_max_level(tracing::Level::INFO)
        .with_ansi(false)
        .with_writer(writer)
        .try_init()
        .ok()?;
    Some(guard)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn writes_a_daily_file() {
        let dir = std::env::temp_dir().join(format!("feedora-logs-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);

        let guard = install_in(&dir).expect("the test process installs the only subscriber");
        tracing::info!("hello from the log test");
        drop(guard);

        let mut names: Vec<String> = std::fs::read_dir(&dir)
            .expect("log directory exists")
            .filter_map(|entry| entry.ok()?.file_name().into_string().ok())
            .collect();
        names.sort();

        assert_eq!(names.len(), 1, "{names:?}");
        let name = &names[0];
        assert!(name.starts_with("feedora."), "{name}");
        assert!(name.ends_with(".log"), "{name}");
        let body = std::fs::read_to_string(dir.join(name)).expect("log file is readable");
        assert!(body.contains("hello from the log test"), "{body}");
    }
}
