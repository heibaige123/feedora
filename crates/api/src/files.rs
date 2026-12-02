use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};

use feedora_shared::{AppError, AppResult};
use serde::{Deserialize, Serialize};

pub const TOKEN_FILE: &str = "token";
pub const ENDPOINT_FILE: &str = "endpoint.json";
pub const WAKE_FILE: &str = "wake";

/// The handshake between the app and a local agent, kept in one directory:
///
/// - `token` is created once, mode 0600, and never rotated (the skill reads it).
/// - `wake` is written by the agent to ask for a listener; the app compares its content.
/// - `endpoint.json` exists only while the listener is bound: `{port, version}`.
pub struct RuntimeFiles {
    dir: PathBuf,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Endpoint {
    pub port: u16,
    pub version: String,
}

impl RuntimeFiles {
    pub fn new(dir: impl Into<PathBuf>) -> Self {
        Self { dir: dir.into() }
    }

    pub fn dir(&self) -> &Path {
        &self.dir
    }

    pub fn endpoint_path(&self) -> PathBuf {
        self.dir.join(ENDPOINT_FILE)
    }

    pub fn ensure_dir(&self) -> AppResult<()> {
        if self.dir.is_dir() {
            return Ok(());
        }
        let mut builder = fs::DirBuilder::new();
        builder.recursive(true);
        #[cfg(unix)]
        {
            use std::os::unix::fs::DirBuilderExt;
            builder.mode(0o700);
        }
        builder.create(&self.dir).map_err(|source| {
            AppError::io("Could not create the agent API directory").with_source(source)
        })
    }

    /// Reads the shared token, creating it on first use.
    pub fn token(&self) -> AppResult<String> {
        let path = self.dir.join(TOKEN_FILE);
        if let Ok(existing) = fs::read_to_string(&path) {
            let trimmed = existing.trim();
            if !trimmed.is_empty() {
                return Ok(trimmed.to_string());
            }
        }
        let token = format!(
            "{}{}",
            uuid::Uuid::new_v4().simple(),
            uuid::Uuid::new_v4().simple()
        );
        write_private(&path, token.as_bytes())?;
        Ok(token)
    }

    pub fn publish(&self, endpoint: &Endpoint) -> AppResult<()> {
        let body = serde_json::to_vec(endpoint).map_err(|source| {
            AppError::internal("Could not encode the agent endpoint").with_source(source)
        })?;
        let temporary = self.dir.join(format!("{ENDPOINT_FILE}.tmp"));
        write_private(&temporary, &body)?;
        let target = self.endpoint_path();
        // Windows refuses to rename onto an existing file, so clear the stale one first.
        if fs::rename(&temporary, &target).is_err() {
            let _ = fs::remove_file(&target);
            fs::rename(&temporary, &target).map_err(|source| {
                AppError::io("Could not publish the agent endpoint").with_source(source)
            })?;
        }
        Ok(())
    }

    pub fn unpublish(&self) {
        let _ = fs::remove_file(self.endpoint_path());
    }

    /// Content of the wake marker. Agents write a fresh value (a timestamp) per run, so
    /// comparing text avoids relying on filesystem mtime granularity.
    pub fn wake_marker(&self) -> Option<String> {
        let value = fs::read_to_string(self.dir.join(WAKE_FILE)).ok()?;
        let trimmed = value.trim();
        (!trimmed.is_empty()).then(|| trimmed.to_string())
    }

    pub fn touch_wake(&self) -> AppResult<()> {
        write_private(&self.dir.join(WAKE_FILE), b"1")
    }
}

fn write_private(path: &Path, bytes: &[u8]) -> AppResult<()> {
    let mut options = fs::OpenOptions::new();
    options.write(true).create(true).truncate(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    let mut file = options.open(path).map_err(|source| {
        AppError::io("Could not write the agent API files").with_source(source)
    })?;
    file.write_all(bytes)
        .map_err(|source| AppError::io("Could not write the agent API files").with_source(source))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(name: &str) -> PathBuf {
        std::env::temp_dir().join(format!(
            "feedora-api-{name}-{}-{}",
            std::process::id(),
            uuid::Uuid::new_v4().simple()
        ))
    }

    #[test]
    fn token_is_created_once_and_reused() {
        let dir = temp_dir("token");
        let files = RuntimeFiles::new(&dir);
        files.ensure_dir().expect("dir");
        let first = files.token().expect("token");
        let second = files.token().expect("token");
        assert_eq!(first, second);
        assert_eq!(first.len(), 64);
        assert!(first.chars().all(|ch| ch.is_ascii_hexdigit()));
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn endpoint_round_trips_and_clears() {
        let dir = temp_dir("endpoint");
        let files = RuntimeFiles::new(&dir);
        files.ensure_dir().expect("dir");
        files
            .publish(&Endpoint {
                port: 4710,
                version: "0.1.0".to_string(),
            })
            .expect("publish");
        let raw = fs::read_to_string(files.endpoint_path()).expect("read endpoint");
        assert!(raw.contains("\"port\":4710"));
        assert!(!dir.join(format!("{ENDPOINT_FILE}.tmp")).exists());
        files.unpublish();
        assert!(!files.endpoint_path().exists());
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn wake_marker_ignores_blank_files() {
        let dir = temp_dir("wake");
        let files = RuntimeFiles::new(&dir);
        files.ensure_dir().expect("dir");
        assert!(files.wake_marker().is_none());
        fs::write(dir.join(WAKE_FILE), "   \n").expect("blank wake");
        assert!(files.wake_marker().is_none());
        files.touch_wake().expect("touch");
        assert_eq!(files.wake_marker().as_deref(), Some("1"));
        let _ = fs::remove_dir_all(&dir);
    }
}
