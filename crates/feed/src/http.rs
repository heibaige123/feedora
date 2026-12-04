use std::time::Duration;

use feedora_shared::{AppError, AppResult};
use reqwest::header::{
    CONTENT_TYPE, ETAG, IF_MODIFIED_SINCE, IF_NONE_MATCH, LAST_MODIFIED, LOCATION,
};

const USER_AGENT: &str = concat!("Feedora/", env!("CARGO_PKG_VERSION"));

const MAX_REDIRECTS: usize = 5;

const MAX_BODY_BYTES: usize = 8 * 1024 * 1024;
const REQUEST_TIMEOUT: Duration = Duration::from_secs(120);
const CONNECT_TIMEOUT: Duration = Duration::from_secs(8);
// One article page, fetched while a reader is waiting for it: the budget has to be
// an order of magnitude below a feed's, because a stalled page must lose the race
// against the reader's attention instead of holding the detail call for minutes.
const PAGE_TIMEOUT: Duration = Duration::from_secs(8);
const PAGE_MAX_BYTES: usize = 4 * 1024 * 1024;
// Icons are optional and tiny: a stalled host must not hold one of the four
// concurrent lookups for the whole request budget.
pub(crate) const ICON_TIMEOUT: Duration = Duration::from_secs(20);

#[derive(Debug, Clone, Default)]
pub struct Conditional {
    pub etag: Option<String>,
    pub last_modified: Option<String>,
}

#[derive(Debug)]
pub enum Fetched {
    NotModified,
    Ok(FetchResponse),
}

#[derive(Debug)]
pub struct FetchResponse {
    pub final_url: String,
    pub status: u16,
    pub body: Vec<u8>,
    pub content_type: Option<String>,
    pub etag: Option<String>,
    pub last_modified: Option<String>,
}

impl FetchResponse {
    pub fn text(&self) -> String {
        let encoding = self
            .content_type
            .as_deref()
            .and_then(charset_of)
            .and_then(|label| encoding_rs::Encoding::for_label(label.as_bytes()))
            .unwrap_or(encoding_rs::UTF_8);
        encoding.decode(&self.body).0.into_owned()
    }
}

fn charset_of(content_type: &str) -> Option<&str> {
    content_type
        .split(';')
        .skip(1)
        .filter_map(|part| part.trim().split_once('='))
        .find(|(key, _)| key.trim().eq_ignore_ascii_case("charset"))
        .map(|(_, value)| value.trim().trim_matches(['"', '\'']))
        .filter(|value| !value.is_empty())
}

pub struct FeedClient {
    client: reqwest::Client,
}

impl FeedClient {
    pub fn new() -> AppResult<Self> {
        let client = reqwest::Client::builder()
            // Filters the addresses the name actually resolved to, inside the resolver
            // this client calls: the one layer a literal pre-check cannot provide.
            .dns_resolver(super::ssrf::public_resolver())
            .user_agent(USER_AGENT)
            // A legitimate feed can be megabytes on a host that serves it at 100 KB/s:
            // 4.6 MB took 42–67 s here, so a 20 s budget failed feeds that do work.
            // `connect_timeout` is what keeps a dead host cheap — the long total only
            // applies once a server has accepted the connection.
            .timeout(REQUEST_TIMEOUT)
            .connect_timeout(CONNECT_TIMEOUT)
            // Follow redirects manually so every hop is re-validated as public.
            .redirect(reqwest::redirect::Policy::none())
            // A proxy resolves the hostname itself, silently bypassing the ACL.
            .no_proxy()
            .build()
            .map_err(|source| {
                AppError::internal("Could not initialize the HTTP client").with_source(source)
            })?;
        Ok(Self { client })
    }

    pub async fn fetch(&self, url: &str, conditional: Option<&Conditional>) -> AppResult<Fetched> {
        self.fetch_with_limit(url, conditional, MAX_BODY_BYTES, None)
            .await
    }

    /// Fetches one article page for the reader's body fallback. A page that answers
    /// 304 to an unconditional GET (misconfigured server) is an error, not a signal.
    pub async fn fetch_page(&self, url: &str) -> AppResult<FetchResponse> {
        let fetched = self
            .fetch_with_limit(url, None, PAGE_MAX_BYTES, Some(PAGE_TIMEOUT))
            .await?;
        match fetched {
            Fetched::Ok(response) => Ok(response),
            Fetched::NotModified => {
                Err(AppError::parse("The page returned an empty response (304)"))
            }
        }
    }

    pub(crate) async fn fetch_with_limit(
        &self,
        url: &str,
        conditional: Option<&Conditional>,
        max_bytes: usize,
        timeout: Option<Duration>,
    ) -> AppResult<Fetched> {
        let Some(mut response) = self.send(url, conditional, timeout).await? else {
            return Ok(Fetched::NotModified);
        };
        let status = response.status();
        let meta = ResponseMeta::read(&response);

        if response
            .content_length()
            .is_some_and(|length| length as usize > max_bytes)
        {
            return Err(oversize(max_bytes));
        }

        // Chunked responses carry no Content-Length: the cap must stop the read,
        // not check the buffer afterwards.
        let mut body = Vec::with_capacity(64 * 1024);
        while let Some(chunk) = response
            .chunk()
            .await
            .map_err(|source| network_error(url, &source))?
        {
            if append_capped(&mut body, &chunk, max_bytes) {
                return Err(oversize(max_bytes));
            }
        }

        Ok(Fetched::Ok(meta.finish(status.as_u16(), body)))
    }

    pub(crate) async fn fetch_prefix(
        &self,
        url: &str,
        max_bytes: usize,
    ) -> AppResult<FetchResponse> {
        let Some(mut response) = self.send(url, None, Some(ICON_TIMEOUT)).await? else {
            return Err(AppError::network("Unexpected 304 response"));
        };
        let status = response.status();
        let meta = ResponseMeta::read(&response);

        let mut body = Vec::with_capacity(64 * 1024);
        while body.len() < max_bytes {
            let Some(chunk) = response
                .chunk()
                .await
                .map_err(|source| network_error(url, &source))?
            else {
                break;
            };
            body.extend_from_slice(&chunk);
        }
        body.truncate(max_bytes);

        Ok(meta.finish(status.as_u16(), body))
    }

    async fn send(
        &self,
        url: &str,
        conditional: Option<&Conditional>,
        timeout: Option<Duration>,
    ) -> AppResult<Option<reqwest::Response>> {
        let mut current = super::ssrf::ensure_public_url(url)?;
        let mut redirects = 0usize;

        loop {
            let mut request = self.client.get(current.clone());
            if let Some(timeout) = timeout {
                request = request.timeout(timeout);
            }

            if let Some(conditional) = conditional {
                if let Some(etag) = conditional.etag.as_deref() {
                    request = request.header(IF_NONE_MATCH, etag);
                }
                if let Some(last_modified) = conditional.last_modified.as_deref() {
                    request = request.header(IF_MODIFIED_SINCE, last_modified);
                }
            }

            let response = request
                .send()
                .await
                .map_err(|source| network_error(url, &source))?;
            let status = response.status();

            // 304 sits in the 3xx range but is not a redirect: it carries no
            // Location and must short-circuit before the redirect branch.
            if status == reqwest::StatusCode::NOT_MODIFIED {
                return Ok(None);
            }

            if is_followable_redirect(status) {
                if redirects >= MAX_REDIRECTS {
                    return Err(AppError::network("Too many redirects"));
                }
                let location = response
                    .headers()
                    .get(LOCATION)
                    .and_then(|value| value.to_str().ok())
                    .ok_or_else(|| AppError::network("Redirect has no target"))?;
                let next = current
                    .join(location)
                    .map_err(|_| AppError::network("Redirect target is not a valid URL"))?;
                current = super::ssrf::ensure_public_url(next.as_str())?;
                redirects += 1;
                tracing::debug!(from = %url, to = %current, redirects, "following redirect");
                continue;
            }

            if !status.is_success() {
                return Err(status_error(current.as_ref(), status));
            }

            return Ok(Some(response));
        }
    }
}

struct ResponseMeta {
    final_url: String,
    content_type: Option<String>,
    etag: Option<String>,
    last_modified: Option<String>,
}

impl ResponseMeta {
    fn read(response: &reqwest::Response) -> Self {
        Self {
            final_url: response.url().to_string(),
            content_type: header_string(response, CONTENT_TYPE),
            etag: header_string(response, ETAG),
            last_modified: header_string(response, LAST_MODIFIED),
        }
    }

    fn finish(self, status: u16, body: Vec<u8>) -> FetchResponse {
        FetchResponse {
            final_url: self.final_url,
            status,
            body,
            content_type: self.content_type,
            etag: self.etag,
            last_modified: self.last_modified,
        }
    }
}

fn is_followable_redirect(status: reqwest::StatusCode) -> bool {
    matches!(status.as_u16(), 301 | 302 | 303 | 307 | 308)
}

fn append_capped(body: &mut Vec<u8>, chunk: &[u8], max_bytes: usize) -> bool {
    if body.len() + chunk.len() > max_bytes {
        return true;
    }
    body.extend_from_slice(chunk);
    false
}

fn oversize(max_bytes: usize) -> AppError {
    let limit = if max_bytes >= 1024 * 1024 {
        format!("{} MB", max_bytes / (1024 * 1024))
    } else {
        format!("{} KB", max_bytes / 1024)
    };
    AppError::parse(format!("Response exceeds {limit} — refusing to process"))
}

fn header_string(
    response: &reqwest::Response,
    name: reqwest::header::HeaderName,
) -> Option<String> {
    response
        .headers()
        .get(name)
        .and_then(|value| value.to_str().ok())
        .map(str::to_owned)
}

fn network_error(url: &str, source: &reqwest::Error) -> AppError {
    let user_message = if source.is_timeout() {
        "Request timed out — the site may be slow or unreachable"
    } else if source.is_connect() {
        "Could not connect to this site"
    } else if source.is_redirect() {
        "Too many redirects"
    } else {
        "Network error while fetching the feed"
    };
    tracing::warn!(%url, error = %source, "fetch failed");
    AppError::network(user_message)
}

fn status_error(url: &str, status: reqwest::StatusCode) -> AppError {
    tracing::warn!(%url, %status, "fetch returned a non-2xx status");
    match status.as_u16() {
        404 | 410 => AppError::parse("Feed not found (404) — it may have been removed"),
        401 | 403 => AppError::network("Access denied (401/403) — the site may require signing in"),
        429 => AppError::network("Too many requests (429) — try again later"),
        code if code >= 500 => AppError::network("Server error — try again later"),
        _ => AppError::network(format!("Fetch failed: HTTP {status}")),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn follows_real_redirects_only() {
        for code in [301, 302, 303, 307, 308] {
            let status = reqwest::StatusCode::from_u16(code).expect("valid status");
            assert!(is_followable_redirect(status), "{code} should be followed");
        }
        for code in [300, 304, 305, 399] {
            let status = reqwest::StatusCode::from_u16(code).expect("valid status");
            assert!(!is_followable_redirect(status), "{code} is not a redirect");
        }
    }

    #[test]
    fn stops_a_body_that_crosses_the_cap() {
        let mut body = Vec::new();
        assert!(!append_capped(&mut body, b"abc", 4));
        assert!(!append_capped(&mut body, b"d", 4));
        assert!(append_capped(&mut body, b"e", 4), "the cap is inclusive");
        assert_eq!(
            body, b"abcd",
            "a rejected chunk leaves the buffer untouched"
        );
    }

    #[test]
    fn reads_charset_from_content_type() {
        assert_eq!(charset_of("text/html; charset=UTF-8"), Some("UTF-8"));
        assert_eq!(
            charset_of("text/html;charset=\"gbk\"; x=1"),
            Some("gbk"),
            "quotes and extra parameters must be tolerated"
        );
        assert_eq!(charset_of("application/rss+xml"), None);
        assert_eq!(charset_of("text/html; charset="), None);
    }

    #[test]
    fn decodes_gbk_body_instead_of_producing_mojibake() {
        let body = vec![0x63, 0x61, 0x66, 0xA8, 0xA6];
        let response = FetchResponse {
            final_url: "https://e.com".to_string(),
            status: 200,
            body,
            content_type: Some("text/html; charset=gbk".to_string()),
            etag: None,
            last_modified: None,
        };
        assert_eq!(response.text(), "café");
    }

    #[test]
    fn falls_back_to_utf8_without_charset() {
        let response = FetchResponse {
            final_url: "https://e.com".to_string(),
            status: 200,
            body: "café".as_bytes().to_vec(),
            content_type: None,
            etag: None,
            last_modified: None,
        };
        assert_eq!(response.text(), "café");
    }
}
