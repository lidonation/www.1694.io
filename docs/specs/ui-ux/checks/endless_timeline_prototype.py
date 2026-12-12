"""#454 browser-only fixture checks. Requires Python Playwright 1.58 + Chromium.
Run: python3 docs/specs/ui-ux/checks/endless_timeline_prototype.py
Optional TIMELINE_EVIDENCE=<output-dir> retains screenshots and JSON.
No application API, server rendering or screen-reader verification is claimed.
"""

import json
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

if not __debug__:
    raise RuntimeError("Assertions required")
ASSET = Path(__file__).parents[1] / "assets/endless-timeline-prototype.html"
OUT = (
    Path(os.environ["TIMELINE_EVIDENCE"])
    if os.environ.get("TIMELINE_EVIDENCE")
    else None
)
if OUT:
    OUT.mkdir(parents=True, exist_ok=True)


def open_page(browser, width, theme, query="cursor=588"):
    page = browser.new_page(
        viewport={"width": width, "height": 900}, reduced_motion="reduce"
    )
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(ASSET.as_uri() + "?" + query + "&theme=" + theme)
    page.wait_for_function("window.__ready === true")
    page.evaluate("document.fonts.ready")
    page.errors = errors
    return page


def finish_load(page):
    page.wait_for_function(
        "Object.values(timelineFixture.statuses).every(s=>s!=='loading')"
    )


CONTRAST = r"""() => {
 const canvas=document.createElement('canvas');canvas.width=canvas.height=1;
 const ctx=canvas.getContext('2d',{willReadFrequently:true});
 const pixel=color=>{ctx.clearRect(0,0,1,1);ctx.fillStyle=color;ctx.fillRect(0,0,1,1);return [...ctx.getImageData(0,0,1,1).data].map((v,i)=>i===3?v/255:v)};
 const over=(a,b)=>[0,1,2].map(i=>a[i]*a[3]+b[i]*(1-a[3])).concat(1);
 const background=el=>{if(!el)return [255,255,255,1];const c=pixel(getComputedStyle(el).backgroundColor);return c[3]>=1?c:over(c,background(el.parentElement))};
 const lum=c=>c.slice(0,3).map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4}).reduce((n,v,i)=>n+v*[.2126,.7152,.0722][i],0);
 let min=Infinity,checked=0;
 for(const el of document.querySelectorAll('.epoch-head a,.end-line,.tools a,.tools button,.title,.quote,.origin,.when,#notice')){
  if(!el.getClientRects().length)continue;const bg=background(el),fg=over(pixel(getComputedStyle(el).color),bg),a=lum(fg),b=lum(bg);min=Math.min(min,(Math.max(a,b)+.05)/(Math.min(a,b)+.05));checked++;
 }
 return {min,checked};
}"""


def assert_layout(page):
    result = page.evaluate("""() => ({
      overflow: document.documentElement.scrollWidth > innerWidth + 1,
      duplicateIds: [...document.querySelectorAll('[id]')].map(e=>e.id).filter((id,i,a)=>a.indexOf(id)!==i),
      clipped: [...document.querySelectorAll('.epoch-head h3,.end-line,.tools button,.gap-line')].filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>e.textContent),
      headingTop: document.querySelector('.epoch-head').getBoundingClientRect().top,
      toolbarBottom: document.getElementById('tools').getBoundingClientRect().bottom
    })""")
    assert (
        not result["overflow"] and not result["duplicateIds"] and not result["clipped"]
    ), result
    assert not page.errors, page.errors
    contrast = page.evaluate(CONTRAST)
    assert contrast["checked"] > 10 and contrast["min"] >= 4.5, contrast
    result["textContrast"] = contrast
    return result


def main():
    assert ASSET.exists(), "R4 retained prototype missing"
    results = []
    with sync_playwright() as p:
        browser = p.chromium.launch(args=["--no-sandbox", "--disable-dev-shm-usage"])
        for width in (1280, 768, 375, 320):
            for theme in ("light", "dark"):
                page = open_page(browser, width, theme)
                assert page.locator("#e588").evaluate(
                    "(e)=>document.activeElement===e"
                ), "R2 shared heading focus"
                layout = assert_layout(page)
                assert abs(layout["headingTop"] - layout["toolbarBottom"]) < 2, layout
                # No native anchoring: keep a visible existing node and focused link on prepend.
                assert (
                    page.locator("#feed").evaluate(
                        "e=>getComputedStyle(e).overflowAnchor"
                    )
                    == "none"
                )
                page.evaluate(
                    "document.querySelector('.entry a').focus({preventScroll:true})"
                )
                anchor = page.evaluate(
                    "() => {const e=document.querySelector('.entry');return {id:e.dataset.id,y:e.getBoundingClientRect().top,focus:document.activeElement.getAttribute('aria-label')}}"
                )
                # Explicit transport checks independently of automatic sentinel journey below.
                for _ in range(2):
                    page.evaluate("timelineFixture.load('newer')")
                    finish_load(page)
                after = page.evaluate(
                    "id=>({y:document.querySelector('[data-id=\"'+id+'\"]').getBoundingClientRect().top,focus:document.activeElement.getAttribute('aria-label')})",
                    anchor["id"],
                )
                assert (
                    abs(after["y"] - anchor["y"]) <= 1
                    and after["focus"] == anchor["focus"]
                ), (anchor, after)
                assert page.evaluate(
                    "timelineFixture.metrics.anchorCorrections.every(a=>Math.abs(a.error)<1)"
                )
                # At either end, retain nodes/focus on failure, and recover with Try again.
                for direction in ("older", "newer"):
                    ids = page.locator(".entry").evaluate_all(
                        "(els)=>els.map(e=>e.dataset.id)"
                    )
                    page.evaluate("(d)=>timelineFixture.fail(d)", direction)
                    page.evaluate("(d)=>timelineFixture.load(d)", direction)
                    finish_load(page)
                    assert (
                        page.locator("#" + direction + "-line").get_attribute(
                            "data-status"
                        )
                        == "error"
                    ), direction
                    assert (
                        page.locator(".entry").evaluate_all(
                            "(els)=>els.map(e=>e.dataset.id)"
                        )
                        == ids
                    )
                    page.locator("[data-retry=" + direction + "]").evaluate(
                        "(e)=>e.click()"
                    )
                    finish_load(page)
                    assert (
                        page.locator("#" + direction + "-line").get_attribute(
                            "data-status"
                        )
                        == "idle"
                    )
                # Only one request per direction in a burst.
                before = page.evaluate("timelineFixture.metrics.requests.length")
                page.evaluate(
                    "Promise.all([timelineFixture.load('older'),timelineFixture.load('older'),timelineFixture.load('older')])"
                )
                finish_load(page)
                assert (
                    page.evaluate("timelineFixture.metrics.requests.length")
                    == before + 1
                )
                assert len(page.locator(".epoch-head").all()) == len(
                    set(
                        page.locator(".epoch").evaluate_all(
                            "(es)=>es.map(e=>e.dataset.epoch)"
                        )
                    )
                )
                # Filter reset and last-chip reset, independent of prior scroll position.
                page.locator("[data-chip=va]").evaluate("(e)=>e.click()")
                assert "cursor=" not in page.url
                assert page.locator(".epoch").first.get_attribute("data-epoch") == "594"
                page.locator("[data-chip=d]").evaluate("(e)=>e.click()")
                page.locator("[data-chip=n]").evaluate("(e)=>e.click()")
                assert page.locator(".chip[aria-pressed=true]").count() == 3
                assert "All three kinds" in page.locator("#live").inner_text()
                # Keyboard skip deliberately pauses loading and focuses the reachable footer.
                page.locator("#skip-footer").focus()
                page.keyboard.press("Enter")
                assert page.evaluate("timelineFixture.paused")
                assert page.locator("#footer").evaluate(
                    "(e)=>document.activeElement===e"
                )
                page.locator("#pause").click()
                assert not page.evaluate("timelineFixture.paused")
                page.locator("#skip-footer").click()
                assert page.evaluate("timelineFixture.paused")
                assert page.locator("#footer").evaluate(
                    "(e)=>document.activeElement===e"
                )
                assert_layout(page)
                results.append(
                    {
                        "width": width,
                        "theme": theme,
                        "checks": "shared focus; two prepends; explicit anchoring; both error/retry ends; burst gate; filters; keyboard footer; layout; reduced motion",
                    }
                )
                page.close()
                # Real scroll-triggered three older / two newer page journey and address reopening.
                page = open_page(browser, width, theme)
                original_history = page.evaluate("history.length")
                for _ in range(3):
                    old = page.evaluate("timelineFixture.loaded.at(-1)")
                    page.locator("#older-sentinel").evaluate(
                        '(e)=>e.scrollIntoView({block:"center"})'
                    )
                    page.wait_for_function(
                        "(old)=>timelineFixture.loaded.at(-1)<old", arg=old
                    )
                for _ in range(2):
                    old = page.evaluate("timelineFixture.loaded[0]")
                    page.locator("#newer-sentinel").evaluate(
                        '(e)=>e.scrollIntoView({block:"center"})'
                    )
                    page.wait_for_function(
                        "(old)=>timelineFixture.loaded[0]>old", arg=old
                    )
                assert page.evaluate("history.length") == original_history
                assert page.evaluate(
                    "timelineFixture.metrics.requests.length"
                ) == page.evaluate("timelineFixture.metrics.announcements.length")
                assert all(
                    r["direction"] == "older"
                    for r in page.evaluate(
                        "timelineFixture.metrics.requests.slice(0,3)"
                    )
                )
                heading = page.locator('[data-epoch="584"] .epoch-head')
                heading.evaluate(
                    '(e)=>window.scrollBy(0,e.getBoundingClientRect().top-document.getElementById("tools").getBoundingClientRect().bottom)'
                )
                page.wait_for_function(
                    'new URL(location).searchParams.get("cursor")==="584"'
                )
                shared = page.url
                # Sticky collision: old heading approaches the toolbar; next pushes it out.
                next_group = page.locator('[data-epoch="583"]')
                next_group.evaluate(
                    '(e)=>window.scrollBy(0,e.getBoundingClientRect().top-document.getElementById("tools").getBoundingClientRect().bottom-30)'
                )
                page.wait_for_timeout(50)
                sticky = page.evaluate(
                    """() => {const top=document.getElementById('tools').getBoundingClientRect().bottom;return [...document.querySelectorAll('.epoch-head')].filter(e=>Math.abs(e.getBoundingClientRect().top-top)<2).length}"""
                )
                assert sticky <= 1, sticky
                # Focus is visible clear of headings after keyboard traversal.
                page.locator('[data-epoch="584"] .entry a').first.focus()
                bounds = page.evaluate(
                    """() => ({y:document.activeElement.getBoundingClientRect().top,limit:document.getElementById('tools').getBoundingClientRect().bottom+96})"""
                )
                assert bounds["y"] >= bounds["limit"] - 1, bounds
                history_length = page.evaluate("history.length")
                page.goto(shared)
                page.wait_for_function("window.__ready")
                assert page.locator("#e584").evaluate("(e)=>document.activeElement===e")
                assert (
                    page.evaluate("history.length") == history_length + 1
                )  # navigation only, not loads
                if OUT:
                    page.screenshot(path=str(OUT / f"shared-{width}-{theme}.png"))
                page.close()
                # Unavailable epoch explanation, latest, terminal line, static snapshots.
                page = open_page(browser, width, theme, "cursor=587&state=unknown")
                assert (
                    "nearest later epoch, 588" in page.locator("#notice").inner_text()
                )
                page.locator("#latest").click()
                assert "cursor=" not in page.url
                page.wait_for_function('document.getElementById("latest").hidden')
                page.close()
                page = open_page(browser, width, theme, "cursor=570&state=start")
                assert "Start of the record" in page.locator("#older-line").inner_text()
                assert page.evaluate("timelineFixture.load('older')") is False
                assert_layout(page)
                if OUT:
                    page.screenshot(path=str(OUT / f"start-{width}-{theme}.png"))
                page.close()
                results.append(
                    {
                        "width": width,
                        "theme": theme,
                        "checks": "three automatic older; two automatic newer; URL replacement; shared reopen; sticky boundary; focus clearance; missing epoch; latest; record start",
                    }
                )
        invalid = open_page(browser, 375, "light", "cursor=-1&state=invalid")
        assert "Invalid epoch address" in invalid.locator("#notice").inner_text()
        assert invalid.locator("#e594").evaluate("(e)=>document.activeElement===e")
        invalid.close()
        # A cursor is a plain decimal epoch; anything else is an invalid address.
        for query in ("cursor=", "cursor=0x24c", "cursor=5e2", "cursor=%20588"):
            page = open_page(browser, 375, "light", query)
            assert "Invalid epoch address" in page.locator("#notice").inner_text(), (
                query
            )
            assert page.locator("#e594").evaluate("(e)=>document.activeElement===e")
            page.close()
        # Opening at or after the newest epoch is already latest: no Back to latest.
        for query in ("cursor=594", "cursor=999"):
            page = open_page(browser, 375, "light", query)
            assert page.locator("#latest").is_hidden(), query
            page.close()
        # Unknown snapshot states are ignored rather than breaking the page.
        page = open_page(browser, 375, "light", "state=bogus-loading")
        assert not page.errors, page.errors
        page.close()
        page = open_page(browser, 375, "light", "state=older-loading")
        assert page.locator("#older-line").get_attribute("data-status") == "loading"
        page.close()
        # Announcements count the events actually shown under the Show filter.
        page = open_page(browser, 1280, "light", "category=va")
        page.evaluate("timelineFixture.load('older')")
        finish_load(page)
        added = page.evaluate("timelineFixture.metrics.announcements.at(-1)")
        assert added.startswith("2 events added"), added
        # Pause is a label-switching button, not also a pressed toggle.
        pause = page.locator("#pause")
        assert pause.get_attribute("aria-pressed") is None
        pause.click()
        assert pause.inner_text().strip() == "Resume loading"
        assert pause.get_attribute("aria-pressed") is None
        # An explicit Try again still works while automatic loading is paused.
        page.evaluate("timelineFixture.fail('older')")
        page.evaluate("timelineFixture.setPaused(false)")
        page.evaluate("timelineFixture.load('older')")
        finish_load(page)
        page.evaluate("timelineFixture.setPaused(true)")
        before = page.evaluate("timelineFixture.loaded.length")
        page.locator("[data-retry=older]").click()
        finish_load(page)
        assert page.locator("#older-line").get_attribute("data-status") == "idle"
        assert page.evaluate("timelineFixture.loaded.length") > before
        assert page.evaluate("timelineFixture.paused")
        page.close()
        # Back leaves the prototype, not a previous loaded epoch.
        page = browser.new_page()
        page.goto("data:text/html,<h1>Previous page</h1>")
        page.goto(ASSET.as_uri() + "?cursor=588")
        page.wait_for_function("window.__ready")
        page.evaluate("timelineFixture.load('older')")
        page.evaluate("timelineFixture.load('newer')")
        history_before_fixture = page.evaluate("history.length")
        page.locator('.flat a[aria-label^="View voter"]').first.click()
        assert page.locator("dialog[open]").count() == 1
        page.locator("dialog button").click()
        assert page.evaluate("history.length") == history_before_fixture
        page.go_back()
        page.wait_for_url(
            lambda url: url.startswith("data:text/html,"), wait_until="commit"
        )
        assert page.url.startswith("data:text/html,"), page.url
        page.close()
        browser.close()
    if OUT:
        (OUT / "browser-results.json").write_text(json.dumps(results, indent=2))
    print(json.dumps(results, indent=2))


if __name__ == "__main__":
    main()
