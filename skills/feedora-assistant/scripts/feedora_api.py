#!/usr/bin/env python3
"""Talk to the Feedora agent API.

Feedora opens its loopback listener lazily: drop a wake marker, wait for
`endpoint.json`, then call the API with the token from `token`.

    feedora_api.py wake
    feedora_api.py get /api/feeds
    feedora_api.py post /api/feeds --json '{"url": "https://example.com/rss"}'
    feedora_api.py export-opml feeds.opml
    feedora_api.py import-opml feeds.opml

Only the Python standard library is used, so this runs anywhere the app runs.
"""

from __future__ import annotations

import argparse
import json
import os
import pathlib
import sys
import time
import urllib.error
import urllib.request

DEFAULT_TIMEOUT = 30.0
WAKE_TIMEOUT = 8.0


def state_dir() -> pathlib.Path:
    override = os.environ.get("FEEDORA_HOME")
    if override:
        return pathlib.Path(override).expanduser()
    return pathlib.Path.home() / ".feedora"


def token_path() -> pathlib.Path:
    return state_dir() / "token"


def endpoint_path() -> pathlib.Path:
    return state_dir() / "endpoint.json"


def wake_path() -> pathlib.Path:
    return state_dir() / "wake"


def read_token() -> str:
    try:
        token = token_path().read_text(encoding="utf-8").strip()
    except FileNotFoundError:
        raise SystemExit(
            "No Feedora token at "
            f"{token_path()}. Start the Feedora desktop app once; it creates the file."
        ) from None
    if not token:
        raise SystemExit(f"{token_path()} is empty; restart Feedora.")
    return token


def read_endpoint() -> tuple[int, str] | None:
    try:
        raw = endpoint_path().read_text(encoding="utf-8")
    except FileNotFoundError:
        return None
    try:
        payload = json.loads(raw)
        return int(payload["port"]), str(payload.get("version", ""))
    except (ValueError, KeyError):
        return None


def wake() -> tuple[int, str]:
    """Ask the app for a listener and wait until it publishes one."""
    directory = state_dir()
    directory.mkdir(parents=True, exist_ok=True)
    before = endpoint_path().stat().st_mtime_ns if endpoint_path().exists() else 0
    wake_path().write_text(str(time.time_ns()), encoding="utf-8")

    deadline = time.monotonic() + WAKE_TIMEOUT
    while time.monotonic() < deadline:
        current = endpoint_path().stat().st_mtime_ns if endpoint_path().exists() else 0
        endpoint = read_endpoint()
        if endpoint and current >= before:
            if probe(endpoint[0]):
                return endpoint
        time.sleep(0.2)
    raise SystemExit(
        "Feedora did not open its agent API. Is the desktop app running? "
        f"(wake marker: {wake_path()})"
    )


def base_url(port: int) -> str:
    return f"http://127.0.0.1:{port}"


def call(
    port: int,
    method: str,
    path: str,
    *,
    body: bytes | None = None,
    content_type: str = "application/json",
    timeout: float = DEFAULT_TIMEOUT,
    raw: bool = False,
) -> object:
    request = urllib.request.Request(
        base_url(port) + path,
        data=body,
        method=method,
    )
    request.add_header("Authorization", f"Bearer {read_token()}")
    if body is not None:
        request.add_header("Content-Type", content_type)
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            payload = response.read()
    except urllib.error.HTTPError as error:
        detail = error.read().decode("utf-8", "replace")
        raise SystemExit(f"{error.code} {error.reason}: {detail}") from None
    except urllib.error.URLError as error:
        raise SystemExit(f"Could not reach Feedora on port {port}: {error.reason}") from None
    if raw:
        return payload
    if not payload:
        return None
    try:
        return json.loads(payload)
    except ValueError:
        return payload.decode("utf-8", "replace")


def probe(port: int) -> bool:
    try:
        call(port, "GET", "/api/version", timeout=3.0)
        return True
    except SystemExit:
        return False


def ensure_endpoint() -> tuple[int, str]:
    endpoint = read_endpoint()
    if endpoint and probe(endpoint[0]):
        return endpoint
    return wake()


def with_retry(method: str, path: str, **kwargs) -> object:
    port, _ = ensure_endpoint()
    try:
        return call(port, method, path, **kwargs)
    except SystemExit:
        port, _ = wake()
        return call(port, method, path, **kwargs)


def print_result(result: object) -> None:
    if result is None:
        print("ok")
    elif isinstance(result, bytes):
        sys.stdout.buffer.write(result)
    elif isinstance(result, str):
        print(result)
    else:
        print(json.dumps(result, indent=2, ensure_ascii=False))


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(description="Call the Feedora agent API")
    sub = parser.add_subparsers(dest="command", required=True)

    sub.add_parser("wake", help="open the listener and print the endpoint")
    sub.add_parser("endpoint", help="print the current endpoint without waking")

    get = sub.add_parser("get", help="GET a path")
    get.add_argument("path")
    get.add_argument("--raw", action="store_true", help="print the body verbatim")

    post = sub.add_parser("post", help="POST JSON to a path")
    post.add_argument("path")
    post.add_argument("--json", default="{}", help="JSON body")

    patch = sub.add_parser("patch", help="PATCH JSON on a path")
    patch.add_argument("path")
    patch.add_argument("--json", default="{}", help="JSON body")

    delete = sub.add_parser("delete", help="DELETE a path")
    delete.add_argument("path")

    export = sub.add_parser("export-opml", help="write OPML to a file")
    export.add_argument("file")

    import_ = sub.add_parser("import-opml", help="import OPML from a file")
    import_.add_argument("file")

    args = parser.parse_args(argv)

    if args.command == "wake":
        port, version = wake()
        print(json.dumps({"port": port, "version": version}))
        return 0

    if args.command == "endpoint":
        endpoint = read_endpoint()
        print(json.dumps({"port": endpoint[0] if endpoint else None}))
        return 0 if endpoint else 1

    if args.command == "get":
        print_result(with_retry("GET", args.path, raw=args.raw))
        return 0

    if args.command in {"post", "patch"}:
        body = args.json.encode("utf-8")
        method = "POST" if args.command == "post" else "PATCH"
        print_result(with_retry(method, args.path, body=body))
        return 0

    if args.command == "delete":
        print_result(with_retry("DELETE", args.path))
        return 0

    if args.command == "export-opml":
        payload = with_retry("GET", "/api/opml", raw=True)
        pathlib.Path(args.file).write_bytes(payload)  # type: ignore[arg-type]
        print(f"wrote {args.file}")
        return 0

    if args.command == "import-opml":
        xml = pathlib.Path(args.file).read_bytes()
        print_result(
            with_retry("POST", "/api/opml", body=xml, content_type="text/xml")
        )
        return 0

    parser.print_help()
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
