#!/usr/bin/env python3
"""Exercise the read-only rollout checker against local HTTP fixtures."""

import importlib.util
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location(
    "search_smoke", ROOT / "ci/check-search-indexing.py"
)
smoke = importlib.util.module_from_spec(spec)
spec.loader.exec_module(smoke)


class SmokeTest(unittest.TestCase):
    def setUp(self):
        self.preview = True
        self.missing = False
        self.redirect = False
        self.coming_later = True
        self.blanket_meta = False
        self.truncated = False
        self.hits = []
        case = self

        class Handler(BaseHTTPRequestHandler):
            def do_HEAD(self):
                self.respond()

            def do_GET(self):
                self.respond()

            def respond(self):
                case.hits.append((self.command, self.path))
                status = (
                    302 if case.redirect else (404 if "unknown" in self.path else 200)
                )
                if case.truncated == "chunked":
                    self.protocol_version = "HTTP/1.1"
                    self.close_connection = True
                self.send_response(status)
                if case.redirect:
                    self.send_header("Location", "/must-not-follow")
                if case.preview and not case.missing:
                    self.send_header("X-Robots-Tag", "noindex")
                self.send_header("Content-Type", "text/html")
                if case.truncated == "length":
                    self.send_header("Content-Length", "1000")
                if case.truncated == "chunked":
                    self.send_header("Transfer-Encoding", "chunked")
                self.end_headers()
                if self.command == "GET" and case.truncated == "length":
                    self.wfile.write(b"<html>")
                elif self.command == "GET" and case.truncated == "chunked":
                    self.wfile.write(b"6\r\n<html>\r\n")
                elif self.command == "GET":
                    body = "<html><head>"
                    if case.blanket_meta or (
                        self.path == "/en/later" and case.coming_later
                    ):
                        body += '<meta name="robots" content="noindex, follow">'
                    body += "</head><body>Fixture</body></html>"
                    self.wfile.write(body.encode())

            def log_message(self, *_):
                pass

        self.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.thread = threading.Thread(target=self.server.serve_forever)
        self.thread.start()
        self.origin = f"http://127.0.0.1:{self.server.server_port}"

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join()

    def run_check(self, environment="preview", later=()):
        return smoke.check(
            self.origin,
            environment,
            "a" * 40,
            "https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/jobs/123",
            "fixture-123",
            later,
        )

    def test_preview_covers_head_get_locales_unknown_and_bootstrap(self):
        result = self.run_check()
        self.assertTrue(result["ok"])
        self.assertEqual(len(result["responses"]), 50)
        self.assertEqual(result["deployment"]["sha"], "a" * 40)
        self.assertEqual(result["deployment"]["image_tag"], "fixture-123")
        for locale in ("en", "de", "ja", "sw", "zh", "vi"):
            for path in (
                "",
                "/dreps/list",
                "/learn/cip-1694",
                "/indexing-check-unknown-428",
            ):
                for method in ("GET", "HEAD"):
                    self.assertIn((method, f"/{locale}{path}"), self.hits)
        self.assertIn(("GET", "/"), self.hits)
        self.assertIn(("HEAD", "/"), self.hits)

    def test_missing_preview_header_is_a_failure(self):
        self.missing = True
        self.assertFalse(self.run_check()["ok"])

    def test_production_public_pages_cannot_inherit_blanket_noindex(self):
        self.assertFalse(self.run_check("production")["ok"])
        self.preview = False
        self.assertTrue(self.run_check("production")["ok"])

    def test_intentional_page_exclusion_is_checked_without_changing_it(self):
        self.preview = False
        self.assertTrue(self.run_check("production", ["/en/later"])["ok"])
        self.coming_later = False
        self.assertFalse(self.run_check("production", ["/en/later"])["ok"])

    def test_production_public_meta_cannot_blanket_exclude_pages(self):
        self.preview = False
        self.blanket_meta = True
        self.assertFalse(self.run_check("production")["ok"])

    def test_redirect_is_recorded_and_never_followed(self):
        self.redirect = True
        self.assertFalse(self.run_check()["ok"])
        self.assertFalse(any(path == "/must-not-follow" for _, path in self.hits))

    def test_truncated_response_is_a_recorded_failure_not_a_crash(self):
        # A cut-off body cannot prove the absence of a robots meta tag.
        for mode in ("length", "chunked"):
            with self.subTest(mode=mode):
                self.truncated = mode
                result = self.run_check()
                self.assertFalse(result["ok"])
                self.assertEqual(len(result["responses"]), 50)
                gets = [row for row in result["responses"] if row["method"] == "GET"]
                self.assertTrue(all("error" in row for row in gets))

    def test_evidence_and_destination_validation_precedes_network(self):
        invalid = [
            (
                "https://unrelated.test",
                "preview",
                "a" * 40,
                "https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/jobs/123",
                "fixture",
            ),
            (
                self.origin,
                "preview",
                "short",
                "https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/jobs/123",
                "fixture",
            ),
            (
                self.origin,
                "preview",
                "a" * 40,
                "https://wrong.test/jobs/123",
                "fixture",
            ),
            (
                self.origin + "/path",
                "preview",
                "a" * 40,
                "https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/jobs/123",
                "fixture",
            ),
        ]
        for args in invalid:
            with self.subTest(args=args), self.assertRaises(ValueError):
                smoke.check(*args)
        for path in (
            "//unrelated.test",
            "/en/later?x=1",
            "/en/../later",
            "/en/later#x",
        ):
            with self.subTest(path=path), self.assertRaises(ValueError):
                self.run_check(later=[path])
        self.assertEqual(self.hits, [])


if __name__ == "__main__":
    unittest.main()
