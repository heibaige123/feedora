//! SSRF guard for user-supplied and site-supplied URLs.
//!
//! Two layers, because each covers what the other cannot:
//!
//! - [`ensure_public_url`] runs before a request. It is the only layer that can see a
//!   literal address, because a URL with a literal host never asks a resolver anything.
//! - [`public_resolver`] is `pkix_net_guard`'s DNS resolver, attached to every client.
//!   It filters the addresses the name actually resolved to, inside the resolver the
//!   client itself calls, which closes the DNS-rebinding window between "checked" and
//!   "connected".
//!
//! Redirects are re-validated per hop by `FeedClient` (manual redirect policy), so an
//! open redirect cannot walk the client onto a private address either.
//!
//! The classifier stays in `pkix-net-guard` on purpose: it is the part with the
//! `::ffff:127.0.0.1`, IPv4-compatible and NAT64 corner cases.

use std::net::SocketAddr;
use std::sync::Arc;

use feedora_shared::{AppError, AppResult};
use pkix_net_guard::{GuardedAsyncResolver, is_public};
use url::{Host, Url};

/// The DNS resolver every reqwest client in this crate must carry.
pub fn public_resolver() -> Arc<GuardedAsyncResolver> {
    Arc::new(GuardedAsyncResolver)
}

pub fn ensure_public_url(input: &str) -> AppResult<Url> {
    let url = Url::parse(input.trim())
        .map_err(|_| AppError::invalid_input("Feed URL is not a valid URL"))?;

    if !matches!(url.scheme(), "http" | "https") {
        return Err(AppError::invalid_input(
            "Only http and https URLs are supported",
        ));
    }

    // Names that never reach a public host even when they resolve. The resolver
    // refuses the answers, but the error would arrive as a network failure; the
    // pre-check keeps it an input error with a message the UI can show.
    if is_local_name(&url) {
        return Err(denied());
    }

    if let Some(address) = literal_address(&url)
        && !is_public(&address)
    {
        return Err(denied());
    }

    Ok(url)
}

fn is_local_name(url: &Url) -> bool {
    let Some(Host::Domain(host)) = url.host() else {
        return false;
    };
    let host = host.trim_end_matches('.').to_ascii_lowercase();
    host == "localhost" || host.ends_with(".localhost") || host.ends_with(".local")
}

fn literal_address(url: &Url) -> Option<SocketAddr> {
    let port = url.port_or_known_default()?;
    match url.host()? {
        Host::Ipv4(ip) => Some(SocketAddr::from((ip, port))),
        Host::Ipv6(ip) => Some(SocketAddr::from((ip, port))),
        Host::Domain(_) => None,
    }
}

fn denied() -> AppError {
    tracing::warn!("SSRF check rejected the URL");
    AppError::invalid_input("Local and private network addresses are blocked")
}

#[cfg(test)]
mod tests {
    use super::*;

    fn public(ip: &str) -> bool {
        let address = ip.parse().expect("test addresses are literals");
        is_public(&SocketAddr::new(address, 443))
    }

    #[test]
    fn accepts_public_http_urls() {
        assert!(ensure_public_url("https://example.com/feed.xml").is_ok());
        assert!(ensure_public_url("http://93.184.216.34/rss").is_ok());
        assert!(ensure_public_url("http://[2606:4700::1111]/rss").is_ok());
        assert!(ensure_public_url("http://example.com:8080/feed").is_ok());
    }

    #[test]
    fn rejects_loopback_and_private_literals() {
        for url in [
            "http://127.0.0.1:8080/feed",
            "http://localhost:3000/feed",
            "http://10.0.0.5/feed",
            "http://192.168.1.1/feed",
            "http://169.254.169.254/latest/meta-data",
            "http://[::1]/feed",
            "http://[fd00::1]/feed",
            "http://printer.local/feed",
            "http://[::ffff:127.0.0.1]/feed",
            "http://[64:ff9b::7f00:1]/feed",
            "http://100.100.100.200/feed",
        ] {
            let error = ensure_public_url(url).expect_err(url);
            assert_eq!(
                error.code,
                feedora_shared::AppErrorCode::InvalidInput,
                "{url}"
            );
        }
    }

    #[test]
    fn rejects_non_http_schemes() {
        assert!(ensure_public_url("file:///etc/passwd").is_err());
        assert!(ensure_public_url("javascript:alert(1)").is_err());
    }

    #[test]
    fn the_resolver_policy_refuses_non_public_answers() {
        for address in [
            "127.0.0.1",
            "192.168.0.1",
            "169.254.169.254",
            "100.64.0.1",
            "fd00::1",
            "::ffff:127.0.0.1",
            "64:ff9b::7f00:1",
        ] {
            assert!(!public(address), "{address}");
        }
        for address in ["93.184.216.34", "2606:4700::1111"] {
            assert!(public(address), "{address}");
        }
    }
}
