import importlib.util
import pathlib
import unittest
from unittest import mock

spec = importlib.util.spec_from_file_location('check', pathlib.Path(__file__).parents[1] / 'check-production-sitemap.py')
check = importlib.util.module_from_spec(spec)
spec.loader.exec_module(check)
ORIGIN = 'https://www.1694.io'


class SitemapCheck(unittest.TestCase):
    def test_inventory_and_private_paths(self):
        def xml(path):
            return f'<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>{ORIGIN}{path}</loc></url></urlset>'.encode()
        self.assertEqual(check.inventory(xml('/en/cardano-governance-actions/gov_action1abc'), ORIGIN), [ORIGIN + '/en/cardano-governance-actions/gov_action1abc'])
        for path in ['/en/dreps/workflow/profile/new', '/en/dreps/abc/notes', '/en/analytics', '/en/voters/abc', '/en/dreps/list?s=private', '/de/learn/cip-1694']:
            with self.assertRaises(ValueError):
                check.inventory(xml(path), ORIGIN)
        with self.assertRaises(ValueError):
            check.inventory(xml('/en').replace(ORIGIN.encode(), b'https://evil.test'), ORIGIN)
        with self.assertRaises(ValueError):
            check.inventory(b'<broken', ORIGIN)

    def test_direct_page_signals(self):
        url = ORIGIN + '/en'
        html = f'<html><head><link rel="canonical" href="{url}"></head><body>Public</body></html>'
        check.page_signals(html, {}, url)
        for bad in [html.replace(url, ORIGIN + '/de'), html + '<meta name="robots" content="noindex,follow">', html + f'<link rel="canonical" href="{url}">']:
            with self.assertRaises(ValueError):
                check.page_signals(bad, {}, url)
        with self.assertRaises(ValueError):
            check.page_signals(html, {'X-Robots-Tag': 'noindex'}, url)

    def test_edge_preserves_controls(self):
        baseline = 'User-agent: GPTBot\nDisallow: /\nContent-Signal: ai-train=no\n'
        after = baseline + f'Sitemap: {ORIGIN}/sitemap.xml\n'
        check.robots_signals(after, ORIGIN, baseline)
        with self.assertRaises(ValueError):
            check.robots_signals(after, ORIGIN, '')
        with self.assertRaises(ValueError):
            check.robots_signals(after.replace('Disallow: /', 'Allow: /'), ORIGIN, baseline)
        with self.assertRaises(ValueError):
            check.robots_signals(baseline, ORIGIN, baseline)
        # A narrowed rule still contains the old text; compare whole directives.
        with self.assertRaises(ValueError):
            check.robots_signals(f'User-agent: GPTBot\nDisallow: /private\nSitemap: {ORIGIN}/sitemap.xml\n', ORIGIN, 'User-agent: GPTBot\nDisallow: /\n')
        indented = '  # Cloudflare managed\n' + after
        check.robots_signals(indented, ORIGIN, baseline)

    def test_network_failures_report_fail(self):
        def offline(_url):
            raise check.URLError('offline')
        original = check.fetch
        check.fetch = offline
        try:
            with mock.patch('sys.argv', ['check', '--baseline-robots', __file__]):
                with self.assertRaises(SystemExit) as raised:
                    check.main()
            self.assertIn('FAIL', str(raised.exception.code))
        finally:
            check.fetch = original


if __name__ == '__main__':
    unittest.main()
