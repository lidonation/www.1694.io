#!/usr/bin/env python3
"""Offline Helm contract for the crawler guard (abusive user agents answered 403 by Traefik)."""
from pathlib import Path
import re
import subprocess
import unittest

import yaml

ROOT = Path(__file__).resolve().parents[2]

BLOCKED = ['Lightpanda/1.0', 'lightpanda/2.3', 'Mozilla/5.0 (compatible; Lightpanda/1.0)']
ALLOWED = [
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36',
    'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
    'Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)',
    'Twitterbot/1.0', 'kube-probe/1.36', '1694-indexing-check/1.0', 'curl/8.7.1', '',
]

ENVIRONMENTS = [(True, 'voltaire', 'www.1694.io'), (False, 'voltaire-preview', 'preview.1694.io')]


def render(production, namespace, host, extra=()):
    files = ['values.yaml', *(['values.prod.yaml'] if production else []), 'values.contabo.yaml']
    release = 'www-1694.production' if production else 'www-1694.preview'
    cmd = ['helm', 'template', release, './chart', '--set', f'namespace={namespace},gateway.hosts[0]={host}']
    # The public API has its own test, chart-public-api.test.py.
    cmd += ['--set', 'publicApi.enabled=false']
    for name in files:
        cmd += ['-f', f'chart/{name}']
    for key in ('clusterApiUrl', 'clusterApiUser', 'clusterApiPassword', 'gatewayUrl'):
        cmd += ['--set-string', f'ipfs.{key}=dummy']
    for value in extra:
        cmd += ['--set', value]
    return [d for d in yaml.safe_load_all(subprocess.check_output(cmd, cwd=ROOT, text=True)) if d]


def named(docs, kind, name):
    found, = [d for d in docs if d['kind'] == kind and d['metadata']['name'] == name]
    return found


class CrawlerGuard(unittest.TestCase):
    def test_site_and_api_hosts_refuse_blocked_user_agents(self):
        for production, namespace, host in ENVIRONMENTS:
            with self.subTest(host=host):
                docs = render(production, namespace, host)
                middleware = named(docs, 'Middleware', 'crawler-guard')
                route = named(docs, 'HTTPRoute', 'crawler-guard')
                site = named(docs, 'HTTPRoute', 'www-1694-frontend')
                api = named(docs, 'HTTPRoute', 'www-1694-backend')
                self.assertEqual(middleware['spec'], {'ipAllowList': {'sourceRange': ['192.0.2.1/32']}})
                self.assertEqual(route['metadata']['namespace'], namespace)
                self.assertEqual(route['spec']['parentRefs'], site['spec']['parentRefs'])
                self.assertEqual(route['spec']['hostnames'], site['spec']['hostnames'] + api['spec']['hostnames'])
                rule, = route['spec']['rules']
                match, = rule['matches']
                self.assertEqual(match['path'], {'type': 'PathPrefix', 'value': '/'})
                header, = match['headers']
                self.assertEqual((header['type'], header['name']), ('RegularExpression', 'User-Agent'))
                self.assertEqual(rule['filters'], [{'type': 'ExtensionRef', 'extensionRef': {
                    'group': 'traefik.io', 'kind': 'Middleware', 'name': 'crawler-guard'}}])

    def test_pattern_blocks_lightpanda_and_spares_browsers_and_search_engines(self):
        values = yaml.safe_load((ROOT / 'chart/values.yaml').read_text())
        pattern = re.compile(values['crawlerGuard']['userAgentRegex'])
        for agent in BLOCKED:
            with self.subTest(blocked=agent):
                self.assertIsNotNone(pattern.search(agent))
        for agent in ALLOWED:
            with self.subTest(allowed=agent):
                self.assertIsNone(pattern.search(agent))

    def test_disabled_removes_both_objects(self):
        docs = render(True, 'voltaire', 'www.1694.io', ['crawlerGuard.enabled=false'])
        self.assertFalse([d for d in docs if d['metadata']['name'] == 'crawler-guard'])


if __name__ == '__main__':
    unittest.main()
