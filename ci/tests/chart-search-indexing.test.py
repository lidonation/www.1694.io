#!/usr/bin/env python3
"""Offline deployment contracts for #428; no live infrastructure access."""

import importlib.util
import re
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location(
    "gateway_tests", Path(__file__).with_name("chart-gateway.test.py")
)
gateway = importlib.util.module_from_spec(spec)
spec.loader.exec_module(gateway)


class SearchIndexing(unittest.TestCase):
    def render(self, production=False, ingress=False, extra=()):
        options = ["image.tag=indexing-fixture"]
        if ingress:
            options += ["httpRoute.enabled=false", "ingress.enabled=true"]
        else:
            options += ["httpRoute.listenerSet.enabled=true"]
        return gateway.render(production, extra=options + list(extra))

    def test_gateway_environment_policy_does_not_depend_on_image_or_route(self):
        for production in (False, True):
            with self.subTest(production=production):
                docs = self.render(production)
                for name in ("www-1694-frontend", "www-1694-backend"):
                    route = next(
                        d
                        for d in docs
                        if d["kind"] == "HTTPRoute" and d["metadata"]["name"] == name
                    )
                    (rule,) = route["spec"]["rules"]
                    self.assertEqual(
                        rule["matches"],
                        [{"path": {"type": "PathPrefix", "value": "/"}}],
                    )
                    self.assertEqual(
                        rule["backendRefs"], [{"name": name + "-service", "port": 80}]
                    )
                    headers = next(
                        f["responseHeaderModifier"]
                        for f in rule["filters"]
                        if f["type"] == "ResponseHeaderModifier"
                    )
                    robots = [
                        h for h in headers["set"] if h["name"].lower() == "x-robots-tag"
                    ]
                    self.assertEqual(
                        robots,
                        []
                        if production
                        else [{"name": "X-Robots-Tag", "value": "noindex"}],
                    )
                    self.assertNotIn("remove", headers)
                    self.assertNotIn("add", headers)

    def test_actual_deployment_values_and_overlay_preserve_environment_policy(self):
        for production in (False, True):
            args = ["-f", str(ROOT / "chart/values.contabo.yaml")]
            # render's options are --set only; use Helm directly for the final overlay.
            import subprocess

            command = ["helm", "template", "test", str(ROOT / "chart")]
            if production:
                command += ["-f", str(ROOT / "chart/values.prod.yaml")]
            command += args
            for key in (
                "clusterApiUrl",
                "clusterApiUser",
                "clusterApiPassword",
                "gatewayUrl",
            ):
                command += ["--set-string", f"ipfs.{key}=dummy"]
            rendered = subprocess.run(
                command, capture_output=True, text=True, check=True
            )
            docs = [d for d in yaml.safe_load_all(rendered.stdout) if d]
            route = next(
                d
                for d in docs
                if d["kind"] == "HTTPRoute"
                and d["metadata"]["name"] == "www-1694-frontend"
            )
            self.assertEqual("X-Robots-Tag" in yaml.safe_dump(route), not production)
            self.assertEqual(route["spec"]["parentRefs"][0]["kind"], "ListenerSet")

    def test_ingress_has_preview_only_namespace_local_middleware(self):
        for production in (False, True):
            with self.subTest(production=production):
                docs = self.render(production, ingress=True)
                policies = [
                    d
                    for d in docs
                    if d["kind"] == "Middleware"
                    and d["metadata"]["name"] == "www-1694-search-indexing"
                ]
                self.assertEqual(len(policies), int(not production))
                if policies:
                    self.assertEqual(policies[0]["metadata"]["namespace"], "test-app")
                    self.assertEqual(
                        policies[0]["spec"],
                        {
                            "headers": {
                                "customResponseHeaders": {"X-Robots-Tag": "noindex"}
                            }
                        },
                    )
                for ingress in (d for d in docs if d["kind"] == "Ingress"):
                    refs = ingress["metadata"]["annotations"][
                        "traefik.ingress.kubernetes.io/router.middlewares"
                    ].split(",")
                    self.assertIn("traefik-default-headers@kubernetescrd", refs)
                    self.assertEqual(
                        "test-app-www-1694-search-indexing@kubernetescrd" in refs,
                        not production,
                    )
                    if not production:
                        # First, so it also wraps the HTTP-to-HTTPS redirect.
                        self.assertEqual(
                            refs[0], "test-app-www-1694-search-indexing@kubernetescrd"
                        )
                self.assertFalse(any(d["kind"] == "HTTPRoute" for d in docs))

    def test_policy_schema_rejects_ambiguous_values(self):
        for value in ("typo", "", "true", "false", "null"):
            with (
                self.subTest(value=value),
                self.assertRaisesRegex(AssertionError, "schema"),
            ):
                self.render(extra=[f"searchIndexing={value}"])

    def test_page_override_is_pass_through(self):
        docs = self.render(extra=["searchIndexing=page"])
        site = next(
            d
            for d in docs
            if d["kind"] == "HTTPRoute" and d["metadata"]["name"] == "www-1694-frontend"
        )
        self.assertNotIn("X-Robots-Tag", yaml.safe_dump(site))

    def test_production_hosts_reject_preview_policy_even_without_prod_overlay(self):
        for ingress in (False, True):
            with (
                self.subTest(ingress=ingress),
                self.assertRaisesRegex(AssertionError, "production hostname"),
            ):
                self.render(True, ingress=ingress, extra=["searchIndexing=noindex"])
            for host in ("www.1694.io", "1694.io", "api.1694.io"):
                key = "ingress.hosts[0]" if ingress else "gateway.hosts[0]"
                with (
                    self.subTest(ingress=ingress, host=host),
                    self.assertRaisesRegex(AssertionError, "production hostname"),
                ):
                    self.render(ingress=ingress, extra=[f"{key}={host}"])

    def test_preview_apex_redirect_also_excludes_indexing(self):
        docs = self.render(
            extra=[
                "gateway.redirectApex=true",
                "gateway.apexHost=preview-apex.example.test",
            ]
        )
        apex = next(
            d
            for d in docs
            if d["kind"] == "HTTPRoute" and "apex-redirect" in d["metadata"]["name"]
        )
        filters = apex["spec"]["rules"][0]["filters"]
        # Traefik chains filters in order and the redirect never calls the next
        # handler, so the header modifier must wrap it from in front.
        self.assertEqual(
            filters,
            [
                {
                    "type": "ResponseHeaderModifier",
                    "responseHeaderModifier": {
                        "set": [{"name": "X-Robots-Tag", "value": "noindex"}]
                    },
                },
                {
                    "type": "RequestRedirect",
                    "requestRedirect": {
                        "scheme": "https",
                        "hostname": "www.preview-apex.example.test",
                        "statusCode": 301,
                    },
                },
            ],
        )

    def indexer_job(self, name):
        text = (ROOT / ".gitlab-ci.yml").read_text()
        match = re.search(rf"^{name}:\n(.*?)(?=^\S)", text, re.DOTALL | re.MULTILINE)
        self.assertIsNotNone(match, name)
        return match.group(1)

    def test_indexer_only_deploys_pin_environment_policy(self):
        # --reuse-values replaces the new chart's defaults with the old release's
        # values, so a release deployed before searchIndexing existed fails the
        # required-property schema unless the job states the policy itself.
        values = (ROOT / "chart/values.yaml").read_text()
        legacy = re.sub(r"(?m)^searchIndexing:.*\n", "", values)
        self.assertNotIn("searchIndexing:", legacy)
        with tempfile.TemporaryDirectory() as tmp:
            chart = Path(tmp) / "chart"
            shutil.copytree(ROOT / "chart", chart)
            (chart / "values.yaml").write_text(legacy)
            for name, policy in (
                ("deploy-indexer-preview", "noindex"),
                ("deploy-indexer-production", "page"),
            ):
                with self.subTest(job=name):
                    job = self.indexer_job(name)
                    self.assertIn("--reuse-values", job)
                    self.assertEqual(
                        re.findall(r"--set searchIndexing=(\S+)", job), [policy]
                    )
                    command = ["helm", "template", "t", str(chart)]
                    command += ["-f", str(chart / "values.contabo.yaml")]
                    for key in (
                        "clusterApiUrl",
                        "clusterApiUser",
                        "clusterApiPassword",
                        "gatewayUrl",
                    ):
                        command += ["--set-string", f"ipfs.{key}=dummy"]
                    missing = subprocess.run(
                        command, capture_output=True, text=True, check=False
                    )
                    self.assertIn("searchIndexing", missing.stderr)
                    pinned = subprocess.run(
                        command + ["--set", f"searchIndexing={policy}"],
                        capture_output=True,
                        text=True,
                        check=False,
                    )
                    self.assertEqual(pinned.returncode, 0, pinned.stderr)

    def test_middleware_is_not_created_for_gateway_mode(self):
        self.assertFalse(
            any(
                d["kind"] == "Middleware"
                and d["metadata"]["name"] == "www-1694-search-indexing"
                for d in self.render()
            )
        )


if __name__ == "__main__":
    unittest.main()
