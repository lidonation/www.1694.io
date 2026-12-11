"""Read-only Chromium checks for the retained, approved #333/#458 fixture.

Usage: impact_prototype.py path/to/458-impact-prototype.html output.json
Requires Playwright and its installed Chromium (python3 -m playwright install chromium).
CHROMIUM_PATH optionally selects a custom executable.
This does not establish React/API/assistive-tech parity.
"""

import asyncio
import hashlib
import json
import os
import sys
from pathlib import Path

if not __debug__:
    raise RuntimeError("Acceptance checks must not run with -O")


def browser_options():
    """Use Playwright's matching browser unless explicitly overridden."""
    options = {"args": ["--no-sandbox"]}
    if executable := os.environ.get("CHROMIUM_PATH"):
        options["executable_path"] = executable
    return options


async def check(path, output):
    from playwright.async_api import async_playwright

    report = {
        "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
        "layouts": [],
        "journeys": [],
    }
    async with async_playwright() as pw:
        browser = await pw.chromium.launch(**browser_options())
        context = await browser.new_context()
        page = await context.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))

        async def open_fixture(state, width=1280, theme="light", query=""):
            await page.set_viewport_size({"width": width, "height": 1000})
            await page.goto(
                path.resolve().as_uri() + f"?fixture={state}&theme={theme}" + query
            )
            await page.evaluate("document.fonts.ready")

        await open_fixture("ready")
        states = await page.evaluate("Object.keys(FIX)")
        for state in states:
            for width in [375, 768, 1024, 1280]:
                for theme in ["light", "dark"]:
                    await open_fixture(state, width, theme)
                    result = await page.evaluate("""() => {
                      const visible=e=>e&&e.getBoundingClientRect().height>0;
                      const a=document.querySelector('#types>.box'), b=document.querySelector('#bydrep');
                      return {overflow:document.documentElement.scrollWidth-innerWidth,
                      aligned:innerWidth<1024||!visible(a)||!visible(b)||Math.abs(a.getBoundingClientRect().top-b.getBoundingClientRect().top)<1};
                    }""")
                    if result["overflow"] > 1 or not result["aligned"]:
                        raise AssertionError((state, width, theme, result))
                    report["layouts"].append(
                        {
                            "state": state,
                            "width": width,
                            "theme": theme,
                            "status": "pass",
                        }
                    )

        async def require(state, expression, name, query=""):
            await open_fixture(state, query=query)
            assert await page.evaluate(expression), name
            report["journeys"].append({"name": name, "status": "pass"})

        await require(
            "launch",
            "document.querySelector('#types').innerText.includes('Not available right now') && !document.querySelector('#types .tbar') && document.querySelectorAll('#cards .card').length>0",
            "null totals retain cards and list, no chart",
        )
        await require(
            "auto",
            "[...document.querySelectorAll('#cards .card')].filter(e=>e.innerText.includes('Counted as')).every(e=>!e.querySelector('.by a')&&!e.querySelector('time')&&!e.querySelector('.links a[aria-label]'))",
            "counted rows have no DRep, vote date or rationale link",
        )
        await require(
            "auto",
            "document.querySelector('#bydrep').innerText.includes('Always abstain') && document.querySelector('#bydrep').innerText.includes('Current') && document.querySelector('#bydrep').innerText.includes('Katherine')",
            "automatic option precedes earlier DReps",
        )
        await require(
            "autoNC",
            "document.querySelector('#cards').innerText.includes('Counted as No') && !document.querySelector('#cards').innerText.includes('Counted as Yes')",
            "no confidence is no on other action types",
        )
        await require(
            "autoNC",
            "document.querySelector('#cards').innerText.includes('Counted as Yes')",
            "no confidence is yes on motion",
            "&page=2",
        )
        await require(
            "ready",
            "document.querySelector('.by').innerText.includes('since epoch 571') && document.querySelector('.links a[aria-label]').innerText.includes('Rationale')",
            "vote period and named rationale link",
        )
        await require(
            "dense",
            "document.querySelector('#count').innerText.includes('37 votes on 36 governance actions')",
            "votes and distinct action count",
        )
        await require(
            "historyUnknown",
            "document.querySelector('#cards').innerText.includes('does not mean it has never delegated')",
            "unknown history differs from never delegated",
        )
        await require(
            "period",
            "document.querySelector('#global-notice').innerText.includes('Katherine Johnson') && document.querySelector('#bydrep').innerText.includes('Dates unconfirmed')",
            "unconfirmed period notice and count",
        )
        await require(
            "unknownDrep",
            "document.querySelector('#showall') && document.querySelector('#cards').innerText.includes('not in this address')",
            "unknown DRep recovery",
        )
        await require(
            "pageEnd",
            "new URL(document.querySelector('#first').href).searchParams.get('drep')==='kj'",
            "past-end recovery preserves selected DRep",
            "&drep=kj",
        )
        await require(
            "loading",
            "document.querySelector('#bydrep').getAttribute('aria-busy')==='true' && document.querySelector('#types [aria-busy]') && document.querySelector('#treasury').getAttribute('aria-busy')==='true' && !document.querySelector('#count')",
            "loading includes sidebar and both busy cards, no count",
        )
        await open_fixture("ready")
        await page.locator("#infobtn").focus()
        await page.keyboard.press("Enter")
        assert await page.locator("#bubble").is_visible()
        await page.keyboard.press("Escape")
        assert not await page.locator("#bubble").is_visible()
        assert await page.locator("#infobtn").evaluate(
            "(e)=>e===document.activeElement"
        )
        report["journeys"].append(
            {
                "name": "treasury bubble keyboard open, escape, focus return",
                "status": "pass",
            }
        )
        assert not errors, errors
        await browser.close()
    output.write_text(json.dumps(report, indent=2))
    print(
        "PASS", len(report["layouts"]), "layouts;", len(report["journeys"]), "journeys"
    )


if __name__ == "__main__":
    asyncio.run(check(Path(sys.argv[1]), Path(sys.argv[2])))
