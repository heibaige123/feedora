//! SSRF guard for user-supplied and site-supplied URLs.
//!
//! Only public http(s) is allowed. Validation runs twice on purpose: literals
//! before the request, and the ACL on reqwest's DNS resolver plus every redirect
//! hop. The resolver layer closes the DNS-rebinding window where the validation
//! and the connection resolve the same hostname to different addresses.

use feedora_shared::{AppError, AppResult};
use reqwest_ssrf_guard::{Acl, AclError};
use url::Url;

// Denies RFC1918, loopback, link-local (cloud metadata), CGNAT, IPv6 ULA and
// addresses embedded in IPv4-mapped/NAT64/6to4. Non-default ports stay allowed:
// self-hosted feeds commonly use :8080.

pub fn public_acl() -> Acl {
    Acl::new()
        .deny_local_network()
        .deny_host("localhost")
        .deny_host_suffix(".localhost")
        .deny_host_suffix(".local")
}

pub fn ensure_public_url(input: &str) -> AppResult<Url> {
    let url = Url::parse(input.trim())
        .map_err(|_| AppError::invalid_input("Feed URL is not a valid URL"))?;

    if !matches!(url.scheme(), "http" | "https") {
        return Err(AppError::invalid_input(
            "Only http and https URLs are supported",
        ));
    }

    public_acl()
        .validate_url(&url)
        .map_err(|error| denied_error(&error))?;

    Ok(url)
}

fn denied_error(error: &AclError) -> AppError {
    tracing::warn!(error = %error, "SSRF check rejected the URL");
    AppError::invalid_input("Local and private network addresses are blocked")
}

#[cfg(test)]
mod tests {
    use super::*;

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
    fn acl_filters_dns_answers() {
        let acl = public_acl();
        assert!(!acl.is_allowed_ip("127.0.0.1".parse().expect("valid IPv4")));
        assert!(!acl.is_allowed_ip("192.168.0.1".parse().expect("valid IPv4")));
        assert!(!acl.is_allowed_ip("fd00::1".parse().expect("valid IPv6")));
        assert!(acl.is_allowed_ip("93.184.216.34".parse().expect("valid IPv4")));
    }
}
