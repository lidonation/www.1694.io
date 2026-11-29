"""#454 fixture prototype checks; Python Playwright 1.58 and installed Chromium.
Run: python3 docs/specs/ui-ux/checks/endless_timeline_prototype.py
A browser-only fixture is not server/API or screen-reader verification.
"""
from pathlib import Path
from playwright.sync_api import sync_playwright

if not __debug__:
    raise RuntimeError('Assertions required')

ASSET = Path(__file__).parents[1] / 'assets/endless-timeline-prototype.html'

def main():
    assert ASSET.exists(), 'R4: retained prototype is missing'
    with sync_playwright() as p:
        browser = p.chromium.launch(args=['--no-sandbox', '--disable-dev-shm-usage'])
        page = browser.new_page(viewport={'width': 1280, 'height': 900})
        page.goto(ASSET.as_uri() + '?cursor=588')
        page.wait_for_function('window.__ready')
        assert page.locator('#e588').evaluate('(e)=>document.activeElement===e'), 'R2 heading focus'
        assert page.locator('.epoch-head').count() == page.locator('.epoch').count()
        assert page.locator('#pause').count() == 1, 'R5 pause'
        browser.close()
    print('PASS R2/R3/R4/R5 initial contract')

if __name__ == '__main__':
    main()
