"""Read-only native Penpot render and text-fit evidence for #454's manifest.
Usage: python3 render_endless_timeline_design.py boards-manifest.json output-directory
Requires Python Playwright 1.58 + Chromium and PENPOT_API_TOKEN. No remote mutation.
Three render pages at a time limit load while the large design file is decoded.
"""

import asyncio
import json
import os
import sys
import urllib.request
from pathlib import Path
from playwright.async_api import async_playwright

if not __debug__:
    raise RuntimeError("Acceptance checks require assertions; do not run with -O")

HOST = "https://penpot.2lovelaces.io"
FILE = "567e025f-9099-812e-8008-f346ae1e37b3"
FIT = r"""() => [...document.querySelectorAll('foreignObject')].map(fo=>{
 const el=fo.querySelector('.paragraph-set');if(!el||getComputedStyle(el).display==='none')return null;
 const r=el.getBoundingClientRect();if(!r.width||!r.height)return null;
 let cw=0;for(const s of el.querySelectorAll('span'))cw=Math.max(cw,s.getBoundingClientRect().width);
 return {w:fo.width.baseVal.value,h:fo.height.baseVal.value,cw,ch:Math.max(r.height,el.scrollHeight),text:el.innerText};
}).filter(Boolean)"""


async def main(manifest_path, output_path):
    manifest = json.loads(Path(manifest_path).read_text())
    out = Path(output_path)
    out.mkdir(parents=True, exist_ok=True)
    config = urllib.request.urlopen(HOST + "/js/config.js", timeout=30).read().decode()
    report = {"boards": [], "errors": [], "sourcePage": manifest["sourcePage"]}
    semaphore = asyncio.Semaphore(3)
    async with async_playwright() as p:
        browser = await p.chromium.launch(
            args=["--no-sandbox", "--disable-dev-shm-usage"]
        )
        context = await browser.new_context(
            viewport={"width": 1700, "height": 1100}, device_scale_factor=1
        )

        async def auth(route):
            headers = dict(route.request.headers)
            headers["Authorization"] = "Token " + os.environ["PENPOT_API_TOKEN"]
            await route.continue_(headers=headers)

        await context.route(HOST + "/api/**", auth)
        await context.route(
            HOST + "/js/config-render.js*",
            lambda route: route.fulfill(
                status=200, content_type="application/javascript", body=config
            ),
        )

        async def one(board):
            async with semaphore:
                page = await context.new_page()
                errors = []
                page.on("pageerror", lambda error: errors.append(str(error)))
                try:
                    id = board["id"]
                    pid = board.get("pageId", manifest["sourcePage"])
                    await page.goto(
                        f"{HOST}/render.html?route=objects&file-id={FILE}&page-id={pid}&object-id={id}",
                        wait_until="networkidle",
                        timeout=180000,
                    )
                    node = page.locator("#screenshot-" + id)
                    await node.wait_for(timeout=120000)
                    await page.wait_for_function(
                        r"""() => {
                      const normal=s=>s.replaceAll('"','').replaceAll("'",'').trim();
                      const used=[...document.querySelectorAll('foreignObject span')].filter(e=>e.textContent.trim()).map(e=>normal(getComputedStyle(e).fontFamily.split(',')[0]));
                      const declared=[...document.fonts].map(f=>normal(f.family));
                      return used.length>0 && used.every(f=>declared.includes(f));
                    }""",
                        timeout=60000,
                    )
                    await page.evaluate(r"""async() => {
                      const spans=[...document.querySelectorAll('foreignObject span')].filter(e=>e.textContent.trim());
                      await Promise.all(spans.map(e=>{const s=getComputedStyle(e),family=s.fontFamily.split(',')[0];return document.fonts.load(`${s.fontStyle} ${s.fontWeight} ${s.fontSize} ${family}`,e.textContent)}));
                      await document.fonts.ready;
                    }""")
                    await page.evaluate(
                        "new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))"
                    )
                    # A declared family can still paint fallback. Check actual glyph fonts, not CSS alone.
                    await page.evaluate(
                        r"""() => {const e=[...document.querySelectorAll('foreignObject span')].find(e=>e.textContent.trim()&&getComputedStyle(e).fontFamily.includes('Source Sans 3'));if(!e)throw Error('No Source Sans 3 sample');e.setAttribute('data-454-font-check','true')}"""
                    )
                    cdp = await context.new_cdp_session(page)
                    await cdp.send("DOM.enable")
                    await cdp.send("CSS.enable")
                    document = await cdp.send("DOM.getDocument")
                    sample = await cdp.send(
                        "DOM.querySelector",
                        {
                            "nodeId": document["root"]["nodeId"],
                            "selector": "[data-454-font-check]",
                        },
                    )
                    platform_fonts = (
                        await cdp.send(
                            "CSS.getPlatformFontsForNode", {"nodeId": sample["nodeId"]}
                        )
                    )["fonts"]
                    assert any(
                        "sourcesans3"
                        in "".join(c for c in f["familyName"].lower() if c.isalnum())
                        and f["glyphCount"] > 0
                        for f in platform_fonts
                    ), platform_fonts
                    await cdp.detach()
                    fit = [
                        item
                        for item in await page.evaluate(FIT)
                        if item["w"] > 1 and item["h"] > 1
                    ]
                    overflow = [
                        item
                        for item in fit
                        if item["cw"] > item["w"] + 2 or item["ch"] > item["h"] + 3
                    ]
                    await node.screenshot(path=str(out / (id + ".png")), timeout=120000)
                    report["boards"].append(
                        {
                            "id": id,
                            "name": board["name"],
                            "texts": len(fit),
                            "glyphFonts": platform_fonts,
                            "overflow": overflow,
                            "pageErrors": errors,
                        }
                    )
                    print(
                        "RENDERED",
                        board["name"],
                        "overflow",
                        len(overflow),
                        "errors",
                        len(errors),
                        flush=True,
                    )
                except Exception as error:
                    report["errors"].append(
                        {"id": board["id"], "error": str(error)[:600]}
                    )
                    print("ERROR", board["name"], str(error)[:150], flush=True)
                finally:
                    await page.close()
                    (out / "native-render-results.json").write_text(
                        json.dumps(report, indent=2)
                    )

        await asyncio.gather(
            *(one(board) for board in manifest["boards"] + manifest.get("extras", []))
        )
        await browser.close()
    assert not report["errors"] and all(
        not b["overflow"] and not b["pageErrors"] for b in report["boards"]
    ), report
    print("PASS", len(report["boards"]), "native boards")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        raise SystemExit(__doc__)
    asyncio.run(main(*sys.argv[1:]))
