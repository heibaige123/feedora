use axum::extract::{Request, State};
use axum::http::{HeaderMap, header};
use axum::middleware::Next;
use axum::response::{IntoResponse, Response};

use subtle::ConstantTimeEq;

use crate::ApiState;
use crate::error::ApiError;

/// Agent writes are off unless the reader turned them on in settings
/// (`AGENTS.md` §6: "read-only by default").
///
/// The guard below sits inside [`guard`], so an unauthenticated caller never learns
/// the setting, and every accepted write leaves one line in the rotating log file —
/// the audit trail this app has instead of a second database.
pub async fn write_guard(State(state): State<ApiState>, request: Request, next: Next) -> Response {
    let method = request.method().clone();
    if method == axum::http::Method::GET || method == axum::http::Method::HEAD {
        return next.run(request).await;
    }
    match state.core.agent_writes_allowed() {
        Ok(true) => {
            tracing::info!(
                %method,
                path = %request.uri().path(),
                "agent write accepted"
            );
            next.run(request).await
        }
        Ok(false) => ApiError::forbidden(
            "Agent writes are turned off — allow them in Feedora's settings first",
        )
        .into_response(),
        Err(error) => ApiError::from(error).into_response(),
    }
}

/// Three checks, in this order, for every request:
/// 1. the `Host` header must name loopback (a hostile DNS name cannot reach us);
/// 2. a browser-sent `Origin`, or `Sec-Fetch-Site: cross-site`, is refused — a web page that
///    resolves `localhost` to us still cannot read the library, even with the token;
/// 3. `Authorization: Bearer <token>` must match the token file in `~/.feedora`.
pub async fn guard(State(state): State<ApiState>, request: Request, next: Next) -> Response {
    if let Err(error) = authorize(&state, request.headers()) {
        return error.into_response();
    }
    state.touch();
    next.run(request).await
}

fn authorize(state: &ApiState, headers: &HeaderMap) -> Result<(), ApiError> {
    let host = header_str(headers, header::HOST);
    if !is_loopback_host(host) {
        return Err(ApiError::forbidden(
            "Agent API requests must address a loopback host",
        ));
    }
    if headers.contains_key(header::ORIGIN)
        || header_str(headers, "sec-fetch-site").eq_ignore_ascii_case("cross-site")
    {
        return Err(ApiError::forbidden(
            "Browser requests are not allowed to use the agent API",
        ));
    }
    let bearer = header_str(headers, header::AUTHORIZATION);
    let Some(token) = bearer.strip_prefix("Bearer ") else {
        return Err(ApiError::unauthorized());
    };
    if !constant_time_eq(token.trim(), &state.token) {
        return Err(ApiError::unauthorized());
    }
    Ok(())
}

fn header_str(headers: &HeaderMap, name: impl axum::http::header::AsHeaderName) -> &str {
    headers
        .get(name)
        .and_then(|value| value.to_str().ok())
        .unwrap_or_default()
}

fn is_loopback_host(value: &str) -> bool {
    let host = if let Some(rest) = value.strip_prefix('[') {
        rest.split(']').next().unwrap_or_default()
    } else {
        value.rsplit_once(':').map_or(value, |(host, _)| host)
    };
    host.eq_ignore_ascii_case("localhost") || host == "::1" || host.starts_with("127.")
}

/// Token comparison without early-exit on the first differing byte. The length is
/// compared first because `ct_eq` on slices of different lengths still leaks which
/// side was shorter; a wrong-length token is refused on that length alone.
fn constant_time_eq(left: &str, right: &str) -> bool {
    let (left, right) = (left.as_bytes(), right.as_bytes());
    left.len() == right.len() && bool::from(left.ct_eq(right))
}

#[cfg(test)]
mod tests {
    use super::{constant_time_eq, is_loopback_host};

    #[test]
    fn loopback_hosts_include_port_and_ipv6() {
        for host in [
            "127.0.0.1:4710",
            "127.0.0.1",
            "localhost:4710",
            "LOCALHOST",
            "[::1]:4710",
        ] {
            assert!(is_loopback_host(host), "{host} should be loopback");
        }
        for host in ["192.168.1.5:4710", "example.com:4710", "", "[::2]:4710"] {
            assert!(!is_loopback_host(host), "{host} must be rejected");
        }
    }

    #[test]
    fn token_comparison_needs_the_same_bytes() {
        assert!(constant_time_eq("abc", "abc"));
        assert!(!constant_time_eq("abc", "abd"));
        assert!(!constant_time_eq("abc", "ab"));
    }
}
