use feedora_shared::{AppError, AppResult, now_utc_iso, sha256_hex};
use rusqlite::{Connection, OptionalExtension, params};

use crate::db_error;

pub const LATEST_VERSION: u32 = 5;

/// A step SQL cannot express. SQLite has no gzip, so `002` declares every body it
/// copies as `plain` and this hook re-encodes them in Rust — inside the migration's
/// own transaction, so a crash halfway leaves neither the version row nor a
/// half-converted table behind.
type After = fn(&Connection) -> AppResult<()>;

struct Migration {
    version: u32,
    name: &'static str,
    sql: &'static str,
    after: Option<After>,
}

const MIGRATIONS: &[Migration] = &[
    Migration {
        version: 1,
        name: "init",
        sql: include_str!("../migrations/001_init.sql"),
        after: None,
    },
    Migration {
        version: 2,
        name: "compress_bodies",
        sql: include_str!("../migrations/002_compress_bodies.sql"),
        after: Some(compress_bodies),
    },
    Migration {
        version: 3,
        name: "evicted_entries",
        sql: include_str!("../migrations/003_evicted_entries.sql"),
        after: None,
    },
    Migration {
        version: 4,
        name: "reading_position",
        sql: include_str!("../migrations/004_reading_position.sql"),
        after: None,
    },
    Migration {
        version: 5,
        name: "drop_feeds_due_index",
        sql: include_str!("../migrations/005_drop_feeds_due_index.sql"),
        after: None,
    },
];

fn compress_bodies(conn: &Connection) -> AppResult<()> {
    crate::content::backfill(conn).map(|_| ())
}

// A changed migration file is fatal: SQLite would silently skip it and leave a
// schema that cannot be reproduced from the repository.
pub fn migrate(conn: &Connection) -> AppResult<u32> {
    ensure_bookkeeping(conn)?;

    for migration in MIGRATIONS {
        let expected = sha256_hex(migration.sql);
        match applied_checksum(conn, migration.version)? {
            Some(recorded) if recorded == expected => continue,
            Some(_) => {
                return Err(AppError::database(
                    "A migration file changed after it was applied — refusing to start",
                ));
            }
            None => apply(conn, migration, &expected)?,
        }
    }

    Ok(LATEST_VERSION)
}

fn ensure_bookkeeping(conn: &Connection) -> AppResult<()> {
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS schema_migrations (
           version    INTEGER PRIMARY KEY,
           name       TEXT NOT NULL,
           checksum   TEXT NOT NULL,
           applied_at TEXT NOT NULL
         );",
    )
    .map_err(db_error("Could not create the migration table"))
}

fn applied_checksum(conn: &Connection, version: u32) -> AppResult<Option<String>> {
    conn.query_row(
        "SELECT checksum FROM schema_migrations WHERE version = ?1",
        params![i64::from(version)],
        |row| row.get::<_, String>(0),
    )
    .optional()
    .map_err(db_error("Could not read migration records"))
}

fn apply(conn: &Connection, migration: &Migration, checksum: &str) -> AppResult<()> {
    let tx = conn
        .unchecked_transaction()
        .map_err(db_error("Could not start the migration transaction"))?;
    tx.execute_batch(migration.sql)
        .map_err(db_error("Migration SQL failed"))?;
    if let Some(after) = migration.after {
        after(&tx)?;
    }
    tx.execute(
        "INSERT INTO schema_migrations (version, name, checksum, applied_at)
         VALUES (?1, ?2, ?3, ?4)",
        params![
            i64::from(migration.version),
            migration.name,
            checksum,
            now_utc_iso()
        ],
    )
    .map_err(db_error("Could not write the migration record"))?;
    tx.commit()
        .map_err(db_error("Could not commit the migration transaction"))?;

    tracing::info!(
        version = migration.version,
        name = migration.name,
        "database migration applied"
    );
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn latest_version_matches_migration_list() {
        let last = MIGRATIONS
            .last()
            .expect("The migration list cannot be empty");
        assert_eq!(last.version, LATEST_VERSION);
    }

    #[test]
    fn versions_are_contiguous_from_one() {
        for (index, migration) in MIGRATIONS.iter().enumerate() {
            assert_eq!(migration.version, index as u32 + 1);
        }
    }
}
