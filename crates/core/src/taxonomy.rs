use feedora_db::repo;
use feedora_shared::{AppError, AppResult, new_id, now_utc_iso};

use crate::Core;
use crate::types::{CategorySummary, TagRef, TagSummary};

const MAX_NAME_CHARS: usize = 24;

const MAX_TAGS_PER_FEED: usize = 12;

impl Core {
    pub fn list_categories(&self) -> AppResult<Vec<CategorySummary>> {
        let (categories, counts) = self.db.with_conn(|conn| {
            Ok((
                repo::categories::list(conn)?,
                repo::categories::unread_summaries(conn)?,
            ))
        })?;

        let by_id: std::collections::HashMap<&str, repo::categories::UnreadSummary> = counts
            .iter()
            .map(|(id, summary)| (id.as_str(), *summary))
            .collect();

        Ok(categories
            .into_iter()
            .map(|category| {
                let summary = by_id.get(category.id.as_str()).copied().unwrap_or(
                    repo::categories::UnreadSummary {
                        unread: 0,
                        feed_count: 0,
                    },
                );
                CategorySummary {
                    id: category.id,
                    name: category.name,
                    unread: summary.unread,
                    feed_count: summary.feed_count,
                }
            })
            .collect())
    }

    pub fn create_category(&self, name: &str) -> AppResult<CategorySummary> {
        let name = normalize_name(name, "Group name")?;
        let now = now_utc_iso();

        self.db.with_conn(|conn| {
            if repo::categories::find_by_name(conn, &name)?.is_some() {
                return Err(AppError::invalid_input(
                    "A group with that name already exists",
                ));
            }
            repo::categories::insert(conn, &new_id(), &name, &now)?;
            Ok(())
        })?;

        self.list_categories()?
            .into_iter()
            .find(|category| category.name.eq_ignore_ascii_case(&name))
            .ok_or_else(|| AppError::internal("The group could not be read back after creation"))
    }

    pub fn rename_category(&self, category_id: &str, name: &str) -> AppResult<()> {
        let name = normalize_name(name, "Group name")?;
        let now = now_utc_iso();

        self.db.with_conn(|conn| {
            if let Some(existing) = repo::categories::find_by_name(conn, &name)?
                && existing.id != category_id
            {
                return Err(AppError::invalid_input(
                    "A group with that name already exists",
                ));
            }
            if repo::categories::rename(conn, category_id, &name, &now)? == 0 {
                return Err(AppError::not_found("This group no longer exists"));
            }
            Ok(())
        })
    }

    pub fn delete_category(&self, category_id: &str) -> AppResult<()> {
        let removed = self
            .db
            .with_conn(|conn| repo::categories::delete(conn, category_id))?;
        if removed == 0 {
            return Err(AppError::not_found("This group no longer exists"));
        }
        Ok(())
    }

    pub fn set_feed_category(&self, feed_id: &str, category_id: Option<&str>) -> AppResult<()> {
        let now = now_utc_iso();
        self.db.with_conn(|conn| {
            if let Some(category_id) = category_id
                && repo::categories::get(conn, category_id)?.is_none()
            {
                return Err(AppError::not_found("This group no longer exists"));
            }
            if repo::categories::set_feed_category(conn, feed_id, category_id, &now)? == 0 {
                return Err(AppError::not_found("This feed no longer exists"));
            }
            Ok(())
        })
    }

    pub fn list_tags(&self) -> AppResult<Vec<TagSummary>> {
        let (tags, counts) = self
            .db
            .with_conn(|conn| Ok((repo::tags::list(conn)?, repo::tags::unread_summaries(conn)?)))?;

        let by_id: std::collections::HashMap<&str, repo::categories::UnreadSummary> = counts
            .iter()
            .map(|(id, summary)| (id.as_str(), *summary))
            .collect();
        Ok(tags
            .into_iter()
            .map(|tag| {
                let summary = by_id.get(tag.id.as_str()).copied().unwrap_or(
                    repo::categories::UnreadSummary {
                        unread: 0,
                        feed_count: 0,
                    },
                );
                TagSummary {
                    id: tag.id,
                    name: tag.name,
                    unread: summary.unread,
                    feed_count: summary.feed_count,
                }
            })
            .collect())
    }

    pub fn set_feed_tags(&self, feed_id: &str, names: &[String]) -> AppResult<Vec<TagRef>> {
        let mut normalized: Vec<String> = Vec::new();
        for name in names {
            let name = normalize_name(name, "Tag name")?;
            if !normalized
                .iter()
                .any(|seen| seen.eq_ignore_ascii_case(&name))
            {
                normalized.push(name);
            }
        }
        if normalized.len() > MAX_TAGS_PER_FEED {
            return Err(AppError::invalid_input(format!(
                "A feed can have at most {MAX_TAGS_PER_FEED} tags"
            )));
        }

        let now = now_utc_iso();
        self.db.with_conn(|conn| {
            if repo::feeds::get(conn, feed_id)?.is_none() {
                return Err(AppError::not_found("This feed no longer exists"));
            }
            // One transaction: the delete-then-insert below would otherwise leave the
            // feed with no tags at all if the process died between the two halves.
            let tx = conn.unchecked_transaction().map_err(|source| {
                AppError::database("Could not start a database transaction").with_source(source)
            })?;
            let mut ids = Vec::with_capacity(normalized.len());
            for name in &normalized {
                ids.push(repo::tags::ensure(&tx, &new_id(), name, &now)?.id);
            }
            repo::tags::set_feed_tags(&tx, feed_id, &ids, &now)?;
            repo::tags::prune_orphans(&tx)?;
            tx.commit().map_err(|source| {
                AppError::database("Could not commit the database transaction").with_source(source)
            })
        })?;

        self.feed_tags(feed_id)
    }

    pub fn delete_tag(&self, tag_id: &str) -> AppResult<()> {
        let removed = self.db.with_conn(|conn| repo::tags::delete(conn, tag_id))?;
        if removed == 0 {
            return Err(AppError::not_found("This tag no longer exists"));
        }
        Ok(())
    }

    pub(crate) fn feed_tags(&self, feed_id: &str) -> AppResult<Vec<TagRef>> {
        let links = self.db.with_conn(repo::tags::links)?;
        Ok(links
            .into_iter()
            .filter(|(linked_feed, _)| linked_feed == feed_id)
            .map(|(_, tag)| TagRef {
                id: tag.id,
                name: tag.name,
            })
            .collect())
    }
}

impl Core {
    pub fn reorder_categories(&self, ids: &[String]) -> AppResult<()> {
        let now = now_utc_iso();
        self.db.with_conn(|conn| {
            let existing = repo::categories::list(conn)?;
            ensure_same_set(
                "Group",
                ids,
                &existing
                    .iter()
                    .map(|row| row.id.clone())
                    .collect::<Vec<_>>(),
            )?;
            // One transaction, so an interrupted drag never leaves half a new order.
            let tx = conn.unchecked_transaction().map_err(|source| {
                AppError::database("Could not start a database transaction").with_source(source)
            })?;
            for (index, id) in ids.iter().enumerate() {
                let order = i64::try_from(index).unwrap_or(0) + 1;
                repo::categories::set_sort_order(&tx, id, order, &now)?;
            }
            tx.commit().map_err(|source| {
                AppError::database("Could not commit the database transaction").with_source(source)
            })
        })
    }

    pub fn reorder_feeds(&self, ids: &[String]) -> AppResult<()> {
        let now = now_utc_iso();
        self.db.with_conn(|conn| {
            let existing = repo::feeds::list(conn)?;
            ensure_same_set(
                "Feed",
                ids,
                &existing
                    .iter()
                    .map(|row| row.id.clone())
                    .collect::<Vec<_>>(),
            )?;
            let tx = conn.unchecked_transaction().map_err(|source| {
                AppError::database("Could not start a database transaction").with_source(source)
            })?;
            for (index, id) in ids.iter().enumerate() {
                let order = i64::try_from(index).unwrap_or(0) + 1;
                repo::feeds::set_sort_order(&tx, id, order, &now)?;
            }
            tx.commit().map_err(|source| {
                AppError::database("Could not commit the database transaction").with_source(source)
            })
        })
    }

    pub fn rename_tag(&self, tag_id: &str, name: &str) -> AppResult<()> {
        let name = normalize_name(name, "Tag name")?;
        let now = now_utc_iso();
        self.db.with_conn(|conn| {
            if repo::tags::get(conn, tag_id)?.is_none() {
                return Err(AppError::not_found("This tag no longer exists"));
            }
            if let Some(existing) = repo::tags::find_by_name(conn, &name)?
                && existing.id != tag_id
            {
                return Err(AppError::invalid_input(
                    "A tag with that name already exists",
                ));
            }
            repo::tags::rename(conn, tag_id, &name, &now)?;
            Ok(())
        })
    }
}

fn ensure_same_set(label: &str, requested: &[String], existing: &[String]) -> AppResult<()> {
    if requested.len() != existing.len()
        || !requested
            .iter()
            .all(|id| existing.iter().any(|known| known == id))
    {
        return Err(AppError::invalid_input(format!(
            "{label} list changed — refresh and reorder again"
        )));
    }
    Ok(())
}

fn normalize_name(input: &str, label: &str) -> AppResult<String> {
    let name = input.split_whitespace().collect::<Vec<_>>().join(" ");
    if name.is_empty() {
        return Err(AppError::invalid_input(format!("{label} cannot be empty")));
    }
    if name.chars().count() > MAX_NAME_CHARS {
        return Err(AppError::invalid_input(format!(
            "{label} can be at most {MAX_NAME_CHARS} characters"
        )));
    }
    Ok(name)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn name_is_trimmed_and_collapsed() {
        assert_eq!(
            normalize_name("  Frontend   Engineering  ", "Group name").expect("valid"),
            "Frontend Engineering"
        );
        assert_eq!(normalize_name("Rust", "Tag name").expect("valid"), "Rust");
    }

    #[test]
    fn blank_and_overlong_names_are_rejected() {
        assert!(normalize_name("   ", "Group name").is_err());
        assert!(normalize_name(&"x".repeat(MAX_NAME_CHARS + 1), "Group name").is_err());
    }
}
