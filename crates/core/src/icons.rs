use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime};

use feedora_feed::{IconLookup, SiteIcon, sniff_image_mime};
use feedora_shared::{AppError, AppResult, encode_base64};

use crate::Core;

const ICON_TTL: Duration = Duration::from_secs(30 * 24 * 60 * 60);
const MISS_TTL: Duration = Duration::from_secs(24 * 60 * 60);

fn safe_name(feed_id: &str) -> Option<&str> {
    let valid = !feed_id.is_empty()
        && feed_id.len() <= 64
        && feed_id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_');
    valid.then_some(feed_id)
}

pub fn data_url(icon: &SiteIcon) -> String {
    format!("data:{};base64,{}", icon.mime, encode_base64(&icon.bytes))
}

#[derive(Debug, Clone)]
pub struct IconCache {
    dir: PathBuf,
}

impl IconCache {
    pub fn new(dir: impl Into<PathBuf>) -> Self {
        Self { dir: dir.into() }
    }

    /// Where the icons live: the data panel counts this directory, because a library
    /// that is 40 MB of icons and 160 MB of pages is not 160 MB.
    pub fn dir(&self) -> &Path {
        &self.dir
    }

    fn icon_path(&self, feed_id: &str) -> Option<PathBuf> {
        safe_name(feed_id).map(|name| self.dir.join(format!("{name}.img")))
    }

    fn miss_path(&self, feed_id: &str) -> Option<PathBuf> {
        safe_name(feed_id).map(|name| self.dir.join(format!("{name}.miss")))
    }

    pub fn read(&self, feed_id: &str) -> Option<SiteIcon> {
        let path = self.icon_path(feed_id)?;
        if !fresh(&path, ICON_TTL) {
            let _ = std::fs::remove_file(&path);
            return None;
        }
        let bytes = std::fs::read(&path).ok()?;
        let mime = sniff_image_mime(&bytes)?;
        Some(SiteIcon { bytes, mime })
    }

    pub fn has_miss(&self, feed_id: &str) -> bool {
        self.miss_path(feed_id)
            .is_some_and(|path| fresh(&path, MISS_TTL))
    }

    pub fn store(&self, feed_id: &str, icon: &SiteIcon) {
        let Some(path) = self.icon_path(feed_id) else {
            return;
        };
        if let Err(error) = write_atomic(&path, &icon.bytes) {
            tracing::debug!(path = %path.display(), error = %error, "failed to write icon cache");
            return;
        }
        if let Some(miss) = self.miss_path(feed_id) {
            let _ = std::fs::remove_file(miss);
        }
    }

    pub fn store_miss(&self, feed_id: &str) {
        let Some(path) = self.miss_path(feed_id) else {
            return;
        };
        if let Err(error) = write_atomic(&path, b"") {
            tracing::debug!(path = %path.display(), error = %error, "failed to write icon miss marker");
        }
    }

    pub fn remove(&self, feed_id: &str) {
        for path in [self.icon_path(feed_id), self.miss_path(feed_id)]
            .into_iter()
            .flatten()
        {
            let _ = std::fs::remove_file(path);
        }
    }
}

fn write_atomic(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let temp = path.with_extension("tmp");
    std::fs::write(&temp, bytes)?;
    std::fs::rename(&temp, path)
}

fn fresh(path: &Path, ttl: Duration) -> bool {
    let Ok(metadata) = std::fs::metadata(path) else {
        return false;
    };
    metadata
        .modified()
        .ok()
        .and_then(|modified| SystemTime::now().duration_since(modified).ok())
        .is_some_and(|age| age < ttl)
}

impl Core {
    pub async fn feed_icon(&self, feed_id: &str) -> AppResult<Option<String>> {
        let feed = self
            .db
            .with_conn(|conn| feedora_db::repo::feeds::get(conn, feed_id))?
            .ok_or_else(|| AppError::not_found("This feed no longer exists"))?;

        if let Some(cache) = &self.icons {
            if let Some(icon) = cache.read(feed_id) {
                return Ok(Some(data_url(&icon)));
            }
            if cache.has_miss(feed_id) {
                return Ok(None);
            }
        }

        let icon = feedora_feed::fetch_site_icon(
            &self.http,
            feed.icon_url.as_deref(),
            feed.site_url.as_deref(),
            &feed.url,
        )
        .await;

        match icon {
            IconLookup::Found(icon) => {
                if let Some(cache) = &self.icons {
                    cache.store(feed_id, &icon);
                }
                Ok(Some(data_url(&icon)))
            }
            IconLookup::Absent => {
                if let Some(cache) = &self.icons {
                    cache.store_miss(feed_id);
                }
                Ok(None)
            }
            // A dead network says nothing about the site: remembering a miss here
            // would hide the icon for a day.
            IconLookup::Unavailable => Ok(None),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const PNG: &[u8] = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR";

    fn temp_dir(name: &str) -> PathBuf {
        std::env::temp_dir().join(format!(
            "feedora-icons-{name}-{}-{}",
            std::process::id(),
            SystemTime::now()
                .duration_since(SystemTime::UNIX_EPOCH)
                .expect("system time before UNIX epoch")
                .as_nanos()
        ))
    }

    fn icon() -> SiteIcon {
        SiteIcon {
            bytes: PNG.to_vec(),
            mime: "image/png",
        }
    }

    #[test]
    fn stores_and_reads_back() {
        let dir = temp_dir("roundtrip");
        let cache = IconCache::new(&dir);
        assert!(cache.read("feed-1").is_none());

        cache.store("feed-1", &icon());
        assert_eq!(cache.read("feed-1"), Some(icon()));

        std::fs::remove_dir_all(&dir).expect("remove temp dir");
    }

    #[test]
    fn miss_marker_short_circuits_until_it_is_cleared() {
        let dir = temp_dir("miss");
        let cache = IconCache::new(&dir);
        cache.store_miss("feed-2");
        assert!(cache.has_miss("feed-2"));

        cache.store("feed-2", &icon());
        assert!(!cache.has_miss("feed-2"));
        assert_eq!(cache.read("feed-2"), Some(icon()));

        std::fs::remove_dir_all(&dir).expect("remove temp dir");
    }

    #[test]
    fn expired_entries_are_dropped() {
        let dir = temp_dir("ttl");
        let cache = IconCache::new(&dir);
        cache.store("feed-3", &icon());

        let path = dir.join("feed-3.img");
        let old = SystemTime::now() - ICON_TTL - Duration::from_secs(60);
        std::fs::File::options()
            .write(true)
            .open(&path)
            .expect("open cache file")
            .set_modified(old)
            .expect("rewrite mtime");

        assert!(cache.read("feed-3").is_none());
        assert!(!path.exists(), "expired file should be pruned");

        std::fs::remove_dir_all(&dir).expect("remove temp dir");
    }

    #[test]
    fn remove_clears_both_files() {
        let dir = temp_dir("remove");
        let cache = IconCache::new(&dir);
        cache.store("feed-4", &icon());
        cache.remove("feed-4");
        assert!(cache.read("feed-4").is_none());
        assert!(!cache.has_miss("feed-4"));

        std::fs::remove_dir_all(&dir).expect("remove temp dir");
    }

    #[test]
    fn rejects_ids_that_could_escape_the_directory() {
        assert!(safe_name("../../etc/passwd").is_none());
        assert!(safe_name("").is_none());
        assert!(safe_name("a/b").is_none());
        assert!(safe_name(&"a".repeat(65)).is_none());
        assert_eq!(safe_name("2f1c9a44-7b3e"), Some("2f1c9a44-7b3e"));

        let dir = temp_dir("unsafe");
        let cache = IconCache::new(&dir);
        cache.store("../oops", &icon());
        cache.store_miss("../oops");
        cache.remove("../oops");
        assert!(!dir.exists(), "invalid id must not create files");
    }

    #[test]
    fn data_url_carries_the_sniffed_mime() {
        let url = data_url(&icon());
        assert!(url.starts_with("data:image/png;base64,"), "{url}");
        assert_eq!(url, "data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==");
    }
}
