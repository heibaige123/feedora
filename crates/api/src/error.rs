use axum::Json;
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use feedora_shared::{AppError, AppErrorCode};
use serde_json::json;

/// HTTP face of [`AppError`]. The shape is stable for the skill: `{code, message}` where
/// `message` is the English `user_message` the UI would show (`AGENTS.md` §4).
pub struct ApiError {
    pub status: StatusCode,
    pub code: &'static str,
    pub message: String,
}

impl ApiError {
    pub fn unauthorized() -> Self {
        Self {
            status: StatusCode::UNAUTHORIZED,
            code: AppErrorCode::InvalidInput.as_str(),
            message: "Missing or invalid agent token".to_string(),
        }
    }

    pub fn forbidden(message: impl Into<String>) -> Self {
        Self {
            status: StatusCode::FORBIDDEN,
            code: AppErrorCode::InvalidInput.as_str(),
            message: message.into(),
        }
    }

    pub fn invalid_input(message: impl Into<String>) -> Self {
        Self {
            status: StatusCode::BAD_REQUEST,
            code: AppErrorCode::InvalidInput.as_str(),
            message: message.into(),
        }
    }

    pub fn not_found() -> Self {
        Self {
            status: StatusCode::NOT_FOUND,
            code: AppErrorCode::NotFound.as_str(),
            message: "No route matches this path".to_string(),
        }
    }
}

impl From<AppError> for ApiError {
    fn from(error: AppError) -> Self {
        let status = match error.code {
            AppErrorCode::InvalidInput => StatusCode::BAD_REQUEST,
            AppErrorCode::NotFound => StatusCode::NOT_FOUND,
            AppErrorCode::Conflict => StatusCode::CONFLICT,
            AppErrorCode::Network => StatusCode::BAD_GATEWAY,
            AppErrorCode::Parse => StatusCode::UNPROCESSABLE_ENTITY,
            AppErrorCode::Database | AppErrorCode::Io | AppErrorCode::Internal => {
                tracing::warn!(code = error.code.as_str(), "agent API request failed");
                StatusCode::INTERNAL_SERVER_ERROR
            }
        };
        Self {
            status,
            code: error.code.as_str(),
            message: error.user_message,
        }
    }
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        let mut response = (
            self.status,
            Json(json!({ "code": self.code, "message": self.message })),
        )
            .into_response();
        if self.status == StatusCode::UNAUTHORIZED {
            response.headers_mut().insert(
                axum::http::header::WWW_AUTHENTICATE,
                axum::http::HeaderValue::from_static("Bearer"),
            );
        }
        response
    }
}
