"""Chromium-only synthetic Votes journeys and responsive fixture evidence (#453).

Usage: python3 votes_prototype.py output.json
"""

import argparse
import asyncio
import json
from pathlib import Path

from playwright.async_api import async_playwright

if not __debug__:
    raise RuntimeError("Acceptance checks must not run with -O")


ASSET = Path(__file__).resolve().parents[1] / "assets/votes-prototype.html"
# Native #453 recovery boards show this provenance; see votes_boards.py.
RETAINED = "Last successful update 20 November 2026, 18:00 UTC · epoch 592"


async def run(out):
    report = {"layouts": [], "journeys": []}
    async with async_playwright() as p:
        browser = await p.chromium.launch(args=["--no-sandbox"])
        page = await browser.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))

        async def go(q=""):
            await page.goto(ASSET.as_uri() + "?" + q)
            await page.evaluate("document.fonts.ready")

        await go("lang=de&vote=did_not_vote")
        await page.set_viewport_size({"width": 375, "height": 900})
        assert "Nicht abgestimmt / noch nicht abgestimmt" in (
            await page.locator("[name=vote]").inner_text()
        )
        box = await page.locator("[name=vote]").bounding_box()
        assert box["height"] > 50, box
        await page.set_viewport_size({"width": 280, "height": 900})
        narrow = await page.locator("[name=vote]").bounding_box()
        assert narrow["height"] >= box["height"], narrow
        report["journeys"].append("German selected value wraps at 375")
        await go("action=gov_action1fixture08&vote=no&status=dropped")
        assert (
            "vote=" not in page.url
            and "status=" not in page.url
            and "page=2" in page.url
        )
        assert await page.locator("#action-gov_action1fixture08").evaluate(
            "e=>e===document.activeElement"
        )
        assert await page.locator("#action-gov_action1fixture08 details").evaluate(
            "e=>e.open"
        )
        report["journeys"].append(
            "target clears filters, current page, rationale, focus"
        )
        await page.locator("#theme").focus()
        await page.evaluate("applyState(false)")
        assert await page.locator("#theme").evaluate("e=>e===document.activeElement")
        report["journeys"].append("background render does not steal focus")
        await page.evaluate(
            "history.pushState(null,'',url({page:'1'},['action'])); render(true)"
        )
        await page.go_back()
        await page.wait_for_function(
            "document.activeElement.id==='action-gov_action1fixture08'"
        )
        assert await page.locator("#action-gov_action1fixture08 details").evaluate(
            "e=>e.open"
        )
        report["journeys"].append("Back restores target focus and rationale once")
        await go("fixture=lookupFailed&action=gov_action1missingfixture&vote=no")
        assert (
            "Action unavailable" not in await page.locator("#target-note").inner_text()
        )
        await page.locator("#lookup-retry").click()
        assert "action=gov_action1missingfixture" in page.url
        report["journeys"].append("lookup retry retains target")
        await go("action=gov_action1missingfixture")
        note = await page.locator("#target-note").inner_text()
        assert "Action unavailable" in note and "Show the voting record" in note
        report["journeys"].append("unmatched target explains itself")
        await go(
            "fixture=actionMissing&action=gov_action1missingfixture&vote=no&actionType=info_action&status=expired"
        )
        await page.locator("#show-record").click()
        assert all(
            k + "=" not in page.url for k in ["action", "vote", "actionType", "status"]
        )
        report["journeys"].append("confirmed missing clears target and all filters")
        await go("fixture=pageEnd&page=99&vote=yes")
        await page.locator("#first-page").click()
        assert "vote=yes" in page.url and "page=1" in page.url
        report["journeys"].append("out-of-range preserves valid filters")
        for fixture in ["stale", "refreshing", "refreshFailed", "staleRefreshFailed"]:
            await go("fixture=" + fixture)
            for sel in ["#source", "#global-notice"]:
                assert RETAINED in await page.locator(sel).inner_text(), (fixture, sel)
            assert await page.locator(".card").count() == 5, fixture
        assert "refresh failed" in await page.locator("#global-notice").inner_text()
        report["journeys"].append(
            "stale and refresh states retain record and native provenance"
        )
        for fixture in ["summary", "zero"]:
            await go("fixture=" + fixture)
            assert await page.locator(".record .bar").count() == 0
            assert await page.locator(".card").count() > 0
        report["journeys"].append(
            "summary unavailable versus genuine zero; healthy rows retained"
        )
        await go("fixture=unknown")
        card = page.locator(".card").first
        assert "No vote recorded" in await card.inner_text()
        assert await card.locator(".date,.rationale").count() == 0
        report["journeys"].append("unknown absence no date/rationale/open assertion")
        states = await page.evaluate("Object.keys(fixtures)")
        for state in states:
            for width in [375, 768, 1280, 1536]:
                for theme in ["light", "dark"]:
                    await page.set_viewport_size({"width": width, "height": 1000})
                    await go(f"fixture={state}&theme={theme}")
                    assert await page.evaluate(
                        "document.documentElement.scrollWidth<=innerWidth"
                    ), (state, width, theme)
                    assert not errors, errors
                    report["layouts"].append(
                        {
                            "state": state,
                            "width": width,
                            "theme": theme,
                            "overflow": False,
                        }
                    )
        await browser.close()
    Path(out).write_text(json.dumps(report, indent=2))
    print(len(report["layouts"]), "layouts;", len(report["journeys"]), "journeys")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("output", type=Path, help="JSON report to write")
    asyncio.run(run(parser.parse_args().output))
