use serde::Serialize;
use thiserror::Error;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, specta::Type)]
#[serde(rename_all = "snake_case")]
pub enum AppErrorCode {
    InvalidInput,
    NotFound,
    Conflict,
    Network,
    Parse,
    Database,
    Io,
    Internal,
}

impl AppErrorCode {
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::InvalidInput => "invalid_input",
            Self::NotFound => "not_found",
            Self::Conflict => "conflict",
            Self::Network => "network",
            Self::Parse => "parse",
            Self::Database => "database",
            Self::Io => "io",
            Self::Internal => "internal",
        }
    }
}

#[derive(Debug, Error, Serialize, specta::Type)]
#[error("{code:?}: {message}")]
pub struct AppError {
    pub code: AppErrorCode,
    #[serde(skip)]
    #[specta(skip)]
    pub message: String,
    #[serde(rename = "userMessage")]
    pub user_message: String,
    #[source]
    #[serde(skip)]
    #[specta(skip)]
    pub source: Option<Box<dyn std::error::Error + Send + Sync + 'static>>,
}

pub type AppResult<T> = Result<T, AppError>;

impl AppError {
    pub fn new(code: AppErrorCode, user_message: impl Into<String>) -> Self {
        let user_message = user_message.into();
        Self {
            code,
            message: user_message.clone(),
            user_message,
            source: None,
        }
    }

    pub fn with_source(mut self, source: impl std::error::Error + Send + Sync + 'static) -> Self {
        self.message = format!("{}: {source}", self.user_message);
        self.source = Some(Box::new(source));
        self
    }

    pub fn invalid_input(user_message: impl Into<String>) -> Self {
        Self::new(AppErrorCode::InvalidInput, user_message)
    }

    pub fn not_found(user_message: impl Into<String>) -> Self {
        Self::new(AppErrorCode::NotFound, user_message)
    }

    pub fn conflict(user_message: impl Into<String>) -> Self {
        Self::new(AppErrorCode::Conflict, user_message)
    }

    pub fn network(user_message: impl Into<String>) -> Self {
        Self::new(AppErrorCode::Network, user_message)
    }

    pub fn parse(user_message: impl Into<String>) -> Self {
        Self::new(AppErrorCode::Parse, user_message)
    }

    pub fn database(user_message: impl Into<String>) -> Self {
        Self::new(AppErrorCode::Database, user_message)
    }

    pub fn io(user_message: impl Into<String>) -> Self {
        Self::new(AppErrorCode::Io, user_message)
    }

    pub fn internal(user_message: impl Into<String>) -> Self {
        Self::new(AppErrorCode::Internal, user_message)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn as_str_matches_serde_output() {
        for code in [
            AppErrorCode::InvalidInput,
            AppErrorCode::NotFound,
            AppErrorCode::Conflict,
            AppErrorCode::Network,
            AppErrorCode::Parse,
            AppErrorCode::Database,
            AppErrorCode::Io,
            AppErrorCode::Internal,
        ] {
            let json = serde_json::to_string(&code).expect("serialize");
            assert_eq!(json, format!("\"{}\"", code.as_str()), "{code:?}");
        }
    }

    #[test]
    fn serializes_only_code_and_user_message() {
        let err = AppError::invalid_input("Feed URL is not a valid http(s) URL");
        let json = serde_json::to_string(&err).expect("serialize");
        assert_eq!(
            json,
            r#"{"code":"invalid_input","userMessage":"Feed URL is not a valid http(s) URL"}"#
        );
    }

    #[test]
    fn source_is_kept_for_logs_but_not_serialized() {
        let io = std::io::Error::other("disk full");
        let err = AppError::io("Failed to write the database").with_source(io);
        assert!(err.source.is_some());
        assert!(err.message.contains("disk full"));
        assert!(
            !serde_json::to_string(&err)
                .expect("serialize")
                .contains("disk full")
        );
    }
}
