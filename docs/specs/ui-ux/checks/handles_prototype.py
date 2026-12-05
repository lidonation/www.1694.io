"""Checks the #363 ADA Handles prototype (assets/handles-prototype.html) in Chromium.

1. No horizontal overflow at 375, 768, 1280 and 1536 px on any place.
   Search and responses are checked for overflow only (their handle is not lazy loaded).
2. Nothing moves when handles arrive: for every place and width, the positions of every
   element outside the handle chips are the same with handles shown and with them off
   (the voter page's About ADA Handles button and the response box sentence are the
   two intended differences and are excluded).
3. Cut rules: a 15-character handle is never cut; a 28-character SubHandle keeps @root.

Run: python3 docs/specs/ui-ux/checks/handles_prototype.py  (needs playwright + chromium).
Design evidence only: it does not test the application.
"""
import asyncio, pathlib, sys
from playwright.async_api import async_playwright

U = (pathlib.Path(__file__).resolve().parent.parent / "assets" / "handles-prototype.html").as_uri()
PLACES = ["delegators", "voter", "timeline", "responses", "account", "dreps", "search", "payment"]
NOT_LAZY = {"responses", "search"}  # the box line uses the writer's handle known at sign-in; a search result is the typed handle
WIDTHS = [375, 768, 1280, 1536]
SNAP = """() => {
  const chips = [...document.querySelectorAll('.hdl, #hinfo')].map(e => e.getBoundingClientRect());
  const inChip = r => chips.some(c => r.left >= c.left - 1 && r.right <= c.right + 1 && r.top >= c.top - 1 && r.bottom <= c.bottom + 1);
  const out = [];
  for (const e of document.querySelectorAll('#page *')) {
    if (e.closest('.hdl') || e.id === 'hinfo' || e.closest('#hinfo')) continue;
    if (e.closest('.box .cap')) continue;
    if (e.matches('.addr, .lblline') || e.querySelector('.addr, .lblline')) continue;  // containers of a chip grow by design; their other children are compared
    const r = e.getBoundingClientRect(); if (!r.width || inChip(r)) continue;
    out.push([e.tagName, e.className.baseVal ?? e.className, Math.round(r.left), Math.round(r.top)]);
  }
  return {out, h: document.getElementById('page').getBoundingClientRect().height, sw: document.documentElement.scrollWidth};
}"""

async def main():
    fails = []
    async with async_playwright() as p:
        b = await p.chromium.launch()
        for pl in PLACES:
            for w in WIDTHS:
                snaps = []
                for off in (False, True):
                    pg = await b.new_page(viewport={"width": w, "height": 900})
                    await pg.goto(f"{U}?place={pl}" + ("&handles=off" if off else ""))
                    await pg.wait_for_selector("body[data-ready]")
                    await pg.evaluate("document.getElementById('lab').style.display='none'")
                    await pg.evaluate("document.fonts.ready")
                    snaps.append(await pg.evaluate(SNAP)); await pg.close()
                on, off = snaps
                if on["sw"] > w: fails.append(f"{pl} {w}: horizontal overflow {on['sw']}px")
                if pl not in NOT_LAZY and on["h"] != off["h"]: fails.append(f"{pl} {w}: page height changes when handles arrive")
                if pl not in NOT_LAZY and on["out"] != off["out"]: fails.append(f"{pl} {w}: elements move when handles arrive")
        pg = await b.new_page(viewport={"width": 1536, "height": 900}); await pg.goto(U + "?place=sheet")
        await pg.wait_for_selector("body[data-ready]")
        t = await pg.evaluate("[...document.querySelectorAll('.hdl [aria-hidden]')].map(e=>e.textContent)")
        if "$mary_jackson_99" not in t: fails.append("a 15-character handle was cut")
        if not any(x.endswith("@hidden_figure") and "…" in x for x in t): fails.append("a SubHandle lost its @root")
        await b.close()
    print("\n".join(fails) or f"ok: {len(PLACES)} places x {len(WIDTHS)} widths, no overflow, nothing moves; cut rules hold")
    sys.exit(1 if fails else 0)

asyncio.run(main())
