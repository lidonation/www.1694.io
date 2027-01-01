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
        cycle = '/en/cardano-governance-proposals?group=intersect&amp;cycle=cardano-budget-2026'
        self.assertEqual(check.inventory(xml(cycle), ORIGIN), [ORIGIN + cycle.replace('&amp;', '&')])
        for path in ['/en/sitemap', '/en/roadmap', '/en/analytics/treasury-before-governance', '/en/learn/ai-agents', '/en/learn/api', '/en/learn/cardano-governance-action-types', '/en/learn/cip-1694', '/en/learn/cardano-governance-constitution', '/en/cardano-governance-actions', '/en/cardano-governance-proposals/1', '/en/cardano-governance-surveys', '/en/cardano-treasury-funded-entities', '/en/cardano-treasury-funded-entities/kijani-labs', '/en/cardano-mbos-groups/intersect']:
            self.assertEqual(check.inventory(xml(path), ORIGIN), [ORIGIN + path])
        for path in ['/de/sitemap', '/de/roadmap', '/de/analytics/treasury-before-governance', '/en/roadmap/1', '/en/cardano-governance-actions?page=2', '/en/cardano-treasury-funded-entities/kijani-labs/edit', '/en/cardano-governance-proposals', '/en/cardano-governance-proposals?group=intersect', '/en/dreps/workflow/profile/new', '/en/dreps/abc/notes', '/en/analytics', '/en/voters/abc', '/en/dreps/list?s=private', '/de/learn/cip-1694', '/de/learn/cardano-governance-action-types']:
            with self.assertRaises(ValueError):
                check.inventory(xml(path), ORIGIN)
        with self.assertRaises(ValueError):
            check.inventory(xml('/en').replace(ORIGIN.encode(), b'https://evil.test'), ORIGIN)
        with self.assertRaises(ValueError):
            check.inventory(b'<broken', ORIGIN)

    def test_index_and_sample(self):
        def xml(*names):
            return ('<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' + ''.join(
                f'<sitemap><loc>{ORIGIN}/sitemaps/{name}</loc></sitemap>' for name in names) + '</sitemapindex>').encode()
        self.assertEqual(check.index(xml('dreps-1.xml'), ORIGIN), [ORIGIN + '/sitemaps/dreps-1.xml'])
        for bad in [xml(), xml('dreps-1.xml', '../secret'), b'<urlset/>']:
            with self.assertRaises(ValueError):
                check.index(bad, ORIGIN)
        self.assertEqual(check.sample([1, 2]), [1, 2])
        spread = check.sample(list(range(4184)))
        self.assertEqual((len(set(spread)), spread[0], spread[-1]), (check.SAMPLE, 0, 4183))

    def test_run_samples_every_file(self):
        files = {'pages-1': ['/en', '/en/sitemap'], 'dreps-1': [f'/en/dreps/drep1{i}' for i in range(500)]}
        ns = 'xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"'
        read = []

        def fetch(url):
            path = url[len(ORIGIN):]
            if path == '/sitemap.xml':
                body = f'<sitemapindex {ns}>' + ''.join(f'<sitemap><loc>{ORIGIN}/sitemaps/{n}.xml</loc></sitemap>' for n in files) + '</sitemapindex>'
            elif path.startswith('/sitemaps/'):
                body = f'<urlset {ns}>' + ''.join(f'<url><loc>{ORIGIN}{p}</loc></url>' for p in files[path[10:-4]]) + '</urlset>'
            elif path == '/robots.txt':
                body = f'User-agent: *\nAllow: /\nSitemap: {ORIGIN}/sitemap.xml\n'
            else:
                read.append(path)
                body = f'<link rel="canonical" href="{url}">'
            return body.encode(), {}

        with mock.patch.object(check, 'fetch', fetch), \
                mock.patch.object(pathlib.Path, 'read_text', lambda _: 'User-agent: *\nAllow: /\n'), \
                mock.patch('sys.argv', ['check', '--baseline-robots', 'saved.txt']):
            check.run()
            self.assertIn('/en/sitemap', read)
            self.assertEqual(len(read), 2 + check.SAMPLE)
            files['dreps-1'].append('/en')
            with self.assertRaises(ValueError):
                check.run()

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
