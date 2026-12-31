#!/usr/bin/env python3
"""Read-only production/edge acceptance check; never submits or deploys anything."""
import argparse
from concurrent.futures import ThreadPoolExecutor
from html.parser import HTMLParser
from pathlib import Path
import re
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import build_opener, HTTPRedirectHandler, Request
import xml.etree.ElementTree as ET

MAX_BYTES = 4 * 1024 * 1024
MAX_URLS = 50000
# Pages read per sitemap file: every address would be a crawl of the whole site.
SAMPLE = 50
LOCALES = r'(?:en|de|ja|sw|zh|vi)'
DREP = r'(?:[a-fA-F0-9]{56}|drep(?:_script)?1[a-z0-9]+|drep_always_(?:abstain|no_confidence))'
SLUG = r'[a-z0-9]+(?:-[a-z0-9]+)*'
PATH = re.compile(
    rf'/(?:{LOCALES}(?:/dreps(?:/list)?)?'
    r'|en/(?:sitemap|roadmap|analytics/treasury-before-governance|learn/ai-agents|learn/api|learn/cardano-governance-action-types|learn/cip-1694|learn/cardano-governance-constitution'
    r'|cardano-governance-surveys'
    r'|cardano-governance-actions(?:/gov_action1[a-z0-9]+)?'
    rf'|cardano-governance-proposals(?:\?group={SLUG}&cycle={SLUG}|/[A-Za-z0-9%_.-]+)'
    rf'|cardano-mbos-groups(?:/{SLUG})?'
    rf'|cardano-treasury-funded-entities(?:/{SLUG})?'
    rf'|dreps/{DREP}(?:/(?:timeline|votes|delegators))?))$'
)


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def fetch(url):
    request = Request(url, headers={'User-Agent': '1694-sitemap-rollout-check/1.0'})
    with build_opener(NoRedirect).open(request, timeout=20) as response:
        if response.status != 200:
            raise ValueError(f'Not direct-200: {url}')
        data = response.read(MAX_BYTES + 1)
        if len(data) > MAX_BYTES:
            raise ValueError(f'Response exceeds bounded read: {url}')
        return data, dict(response.headers)


def index(data, origin):
    root = ET.fromstring(data)
    ns = '{http://www.sitemaps.org/schemas/sitemap/0.9}'
    if root.tag != ns + 'sitemapindex':
        raise ValueError('Expected sitemap index')
    urls = [node.text for node in root.findall(f'{ns}sitemap/{ns}loc')]
    child = re.compile(re.escape(origin) + r'/sitemaps/[a-z-]+-\d+\.xml')
    if not urls or not all(url and child.fullmatch(url) for url in urls):
        raise ValueError('Empty or ineligible sitemap index')
    return urls


def sample(urls):
    """An even spread that always includes the first and last address."""
    if len(urls) <= SAMPLE:
        return urls
    return [urls[i * (len(urls) - 1) // (SAMPLE - 1)] for i in range(SAMPLE)]


def inventory(data, origin):
    try:
        root = ET.fromstring(data)
    except ET.ParseError as error:
        raise ValueError("Invalid sitemap XML") from error
    ns = '{http://www.sitemaps.org/schemas/sitemap/0.9}'
    if root.tag != ns + 'urlset':
        raise ValueError('Expected sitemap urlset')
    urls = [node.text for node in root.findall(f'{ns}url/{ns}loc')]
    if not urls or len(urls) > MAX_URLS or len(set(urls)) != len(urls):
        raise ValueError('Empty, duplicate or unbounded inventory')
    for url in urls:
        if not url or not url.startswith(origin + '/') or not PATH.fullmatch(url[len(origin):]):
            raise ValueError(f'Ineligible sitemap URL: {url}')
    return urls


class Signals(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.canonicals = []
        self.robots = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == 'link' and 'canonical' in attrs.get('rel', '').lower().split():
            self.canonicals.append(attrs.get('href'))
        if tag == 'meta' and attrs.get('name', '').lower() in ('robots', 'googlebot'):
            self.robots.append(attrs.get('content', '').lower())


def page_signals(html, headers, url):
    signals = Signals()
    signals.feed(html)
    robot_headers = [value.lower() for key, value in headers.items() if key.lower() == 'x-robots-tag']
    if signals.canonicals != [url] or any(re.search(r'\b(?:noindex|none)\b', value) for value in signals.robots + robot_headers):
        raise ValueError(f'Canonical/indexability mismatch: {url}')


def directives(text):
    return [line.strip() for line in text.splitlines() if line.strip() and not line.strip().startswith('#')]


def robots_signals(text, origin, baseline):
    lines = directives(text)
    if f'Sitemap: {origin}/sitemap.xml' not in lines:
        raise ValueError('Production Sitemap reference missing after edge processing')
    # Preserve the ordered directive stream as whole lines, not just text:
    # narrowing `Disallow: /` or moving it to another User-agent removes a bot control.
    old = [line for line in directives(baseline) if not line.lower().startswith('sitemap:')]
    new = [line for line in lines if not line.lower().startswith('sitemap:')]
    if not any(line.lower().startswith('user-agent:') for line in old):
        raise ValueError('Missing valid pre-deployment robots baseline')
    if not any(new[start:start + len(old)] == old for start in range(len(new) - len(old) + 1)):
        raise ValueError('Edge robots control baseline changed; inspect before rollout')


def run():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--origin', default='https://www.1694.io')
    parser.add_argument('--baseline-robots', required=True, type=Path)
    args = parser.parse_args()
    parsed = urlsplit(args.origin)
    if parsed.scheme != 'https' or not parsed.hostname or parsed.username or parsed.password or parsed.path or parsed.query or parsed.fragment:
        parser.error('origin must be an HTTPS origin without path, credentials or query')
    xml, _ = fetch(args.origin + '/sitemap.xml')
    files = [inventory(fetch(child)[0], args.origin) for child in index(xml, args.origin)]
    total = sum(map(len, files))
    if len({url for urls in files for url in urls}) != total:
        raise ValueError('Address listed in more than one sitemap file')
    checked = [url for urls in files for url in sample(urls)]
    robots, _ = fetch(args.origin + '/robots.txt')
    robots_signals(robots.decode('utf-8'), args.origin, args.baseline_robots.read_text())

    def verify(url):
        html, headers = fetch(url)
        page_signals(html.decode('utf-8'), headers, url)
    with ThreadPoolExecutor(max_workers=4) as pool:
        list(pool.map(verify, checked))
    print(f'PASS: {total} listed URLs; {len(checked)} sampled are canonical, direct-200 and indexable; edge robots controls preserved.')


def main():
    try:
        run()
    except (ValueError, URLError, OSError, ET.ParseError) as error:
        # HTTPError is a URLError; decode errors are ValueErrors.
        raise SystemExit(f'FAIL: {error}')


if __name__ == '__main__':
    main()
