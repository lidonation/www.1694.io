#!/usr/bin/env python3
"""Bounded, read-only public HTTP checks; never deploy or submit a sitemap."""

import argparse
import json
import re
from datetime import UTC, datetime
from html.parser import HTMLParser
from http.client import HTTPException
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

LOCALES = ("en", "de", "ja", "sw", "zh", "vi")
ORIGINS = {"preview": "https://preview.1694.io", "production": "https://www.1694.io"}
MAX_HTML = 2 * 1024 * 1024


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


class RobotsMeta(HTMLParser):
    def __init__(self):
        super().__init__()
        self.noindex = False

    def handle_starttag(self, tag, attrs):
        values = dict(attrs)
        if tag == "meta" and (values.get("name") or "").lower() in (
            "robots",
            "googlebot",
        ):
            self.noindex |= excludes(values.get("content") or "")


def excludes(value):
    return bool(re.search(r"\b(noindex|none)\b", value, re.IGNORECASE))


def check(origin, environment, sha, job, image_tag, coming_later=()):
    if environment not in ORIGINS:
        raise ValueError("environment must be preview or production")
    parsed = urlsplit(origin)
    local = parsed.scheme == "http" and parsed.hostname in (
        "127.0.0.1",
        "localhost",
        "::1",
    )
    if (
        (origin != ORIGINS[environment] and not local)
        or parsed.path
        or parsed.query
        or parsed.fragment
        or parsed.username
        or parsed.password
    ):
        raise ValueError(
            "origin must be the environment origin or an HTTP loopback fixture, without a path or credentials"
        )
    if not re.fullmatch(r"[0-9a-f]{40}", sha):
        raise ValueError(
            "deployment SHA must be the full 40-character commit from the successful deployment job"
        )
    if not re.fullmatch(
        r"https://gitlab\.2lovelaces\.io/voltaire/www\.1694\.io/-/jobs/[0-9]+", job
    ):
        raise ValueError("deployment job must be a job URL in voltaire/www.1694.io")
    if not re.fullmatch(r"[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}", image_tag):
        raise ValueError("image tag must be the exact deployed tag")
    if len(coming_later) > 6 or any(
        not re.fullmatch(r"/[A-Za-z0-9/_-]+", path) for path in coming_later
    ):
        raise ValueError(
            "provide at most six same-origin coming-later paths, without query, fragment or dot segments"
        )
    if len(set(coming_later)) != len(coming_later):
        raise ValueError("coming-later paths must be unique")
    cases = [("/", True, False)]
    for locale in LOCALES:
        cases += [
            (f"/{locale}{suffix}", suffix != "/indexing-check-unknown-428", False)
            for suffix in (
                "",
                "/dreps/list",
                "/learn/cip-1694",
                "/indexing-check-unknown-428",
            )
        ]
    if set(coming_later) & {path for path, _, _ in cases}:
        raise ValueError("coming-later paths must not replace the public-page checks")
    cases += [(path, False, True) for path in coming_later]
    opener = build_opener(NoRedirect())
    rows = []
    for path, public, later in cases:
        for method in ("GET", "HEAD"):
            row = {"method": method, "path": path, "ok": False}
            request = Request(
                origin + path,
                method=method,
                headers={
                    "User-Agent": "1694-indexing-check/1.0",
                    "Accept": "text/html",
                },
            )
            try:
                try:
                    response = opener.open(request, timeout=5)
                except HTTPError as error:
                    response = error
                with response:
                    status = response.code
                    header = ", ".join(response.headers.get_all("X-Robots-Tag", []))
                    row.update(status=status, x_robots_tag=header)
                    valid_status = (
                        status == 200 if public or later else status in (200, 404)
                    )
                    ok = valid_status and not response.headers.get("Location")
                    if environment == "preview":
                        ok = ok and excludes(header)
                    elif public:
                        ok = ok and not excludes(header)
                    if method == "GET":
                        parser = RobotsMeta()
                        body = response.read(MAX_HTML + 1)
                        declared = response.headers.get("Content-Length", "")
                        if len(body) > MAX_HTML:
                            row["error"] = "HTML exceeds bounded read"
                            ok = False
                        elif declared.isdigit() and len(body) < int(declared):
                            # A cut-off body cannot prove a robots meta tag is absent.
                            row["error"] = "HTML body was truncated"
                            ok = False
                        else:
                            parser.feed(body.decode("utf-8", errors="replace"))
                            row["meta_noindex"] = parser.noindex
                            if later:
                                ok = ok and (excludes(header) or parser.noindex)
                            elif environment == "production" and public:
                                ok = ok and not parser.noindex
                    row["ok"] = bool(ok)
            except (URLError, OSError, HTTPException, ValueError) as error:
                row["error"] = str(error)
            rows.append(row)
    return {
        "ok": all(row["ok"] for row in rows),
        "checked_at": datetime.now(UTC).isoformat(),
        "environment": environment,
        "origin": origin,
        "fixture": local,
        "deployment": {
            "sha": sha,
            "job_url": job,
            "image_tag": image_tag,
            "provenance": "Operator-supplied successful deployment evidence; not independently verified by this HTTP check.",
        },
        "responses": rows,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--environment", choices=ORIGINS, required=True)
    parser.add_argument(
        "--origin",
        help="Defaults to the selected public environment; HTTP loopback is allowed for fixtures.",
    )
    parser.add_argument("--deployment-sha", required=True)
    parser.add_argument("--deployment-job", required=True)
    parser.add_argument("--image-tag", required=True)
    parser.add_argument("--coming-later-path", action="append", default=[])
    args = parser.parse_args()
    try:
        result = check(
            args.origin or ORIGINS[args.environment],
            args.environment,
            args.deployment_sha,
            args.deployment_job,
            args.image_tag,
            args.coming_later_path,
        )
    except ValueError as error:
        parser.error(str(error))
    print(json.dumps(result, indent=2))
    return 0 if result["ok"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
