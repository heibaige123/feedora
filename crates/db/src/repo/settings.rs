use feedora_shared::{AppResult, now_utc_iso};
use rusqlite::{Connection, OptionalExtension, params};

use super::db_error;

pub fn get(conn: &Connection, key: &str) -> AppResult<Option<String>> {
    conn.query_row(
        "SELECT value FROM app_settings WHERE key = ?1",
        [key],
        |row| row.get(0),
    )
    .optional()
    .map_err(db_error)
}

pub fn set(conn: &Connection, key: &str, value: &str) -> AppResult<()> {
    conn.execute(
        "INSERT INTO app_settings (key, value, updated_at) VALUES (?1, ?2, ?3)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
        params![key, value, now_utc_iso()],
    )
    .map_err(db_error)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::repo::test_db;

    #[test]
    fn reads_back_what_it_wrote() {
        let db = test_db();
        db.with_conn(|conn| {
            assert_eq!(get(conn, "storage_limit_bytes")?, None);
            set(conn, "storage_limit_bytes", "1")?;
            set(conn, "storage_limit_bytes", "209715200")?;
            assert_eq!(
                get(conn, "storage_limit_bytes")?.as_deref(),
                Some("209715200")
            );
            Ok(())
        })
        .expect("settings round trip");
    }
}
