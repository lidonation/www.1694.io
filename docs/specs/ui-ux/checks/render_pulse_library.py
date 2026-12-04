"""Read-only native #551 before/after render and text-fit evidence.
Usage: python3 render_pulse_library.py manifest.json output-dir start end [baseline-dir]
Python Playwright + Chromium and PENPOT_API_TOKEN required; Pillow for comparison.
At most three render pages run concurrently; this never opens the authoring editor.
"""

import asyncio
import json
import os
from pathlib import Path
import re
import sys
import urllib.request

HOST = "https://penpot.2lovelaces.io"
UUID = re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")


def require_board(board):
    """Board IDs are interpolated into render URLs and output paths."""
    for key in ("id", "file", "page"):
        if not UUID.fullmatch(str(board.get(key, ""))):
            raise ValueError(f"Board {key} is not a Penpot UUID: {board.get(key)!r}")
    return board


def api_token():
    token = os.environ.get("PENPOT_API_TOKEN")
    if not token:
        raise SystemExit("PENPOT_API_TOKEN is required")
    return token


def changed_pixels(before, after):
    from PIL import ImageChops

    if before.size != after.size:
        raise ValueError(f"dimensions changed: {before.size} -> {after.size}")
    # Same comparison as before: colour channels of the RGBA difference.
    red, green, blue = ImageChops.difference(before, after).convert("RGB").split()
    mask = ImageChops.lighter(ImageChops.lighter(red, green), blue)
    return mask.width * mask.height - mask.histogram()[0]


async def main(manifest_path, output_path, start, end, baseline_path=None):
    from playwright.async_api import async_playwright

    token = api_token()
    manifest = json.loads(Path(manifest_path).read_text())
    boards = [require_board(b) for b in manifest["boards"][int(start) : int(end)]]
    out = Path(output_path)
    out.mkdir(parents=True, exist_ok=True)
    config = urllib.request.urlopen(HOST + "/js/config.js", timeout=30).read().decode()
    results = []
    semaphore = asyncio.Semaphore(3)
    async with async_playwright() as pw:
        browser = await pw.chromium.launch(
            args=["--no-sandbox", "--disable-dev-shm-usage"]
        )
        context = await browser.new_context(
            viewport={"width": 1700, "height": 1100}, device_scale_factor=1
        )

        async def auth(route):
            headers = dict(route.request.headers)
            headers["Authorization"] = "Token " + token
            await route.continue_(headers=headers)

        await context.route(HOST + "/api/**", auth)
        await context.route(
            "**/js/config-render.js*",
            lambda r: r.fulfill(
                status=200, content_type="application/javascript", body=config
            ),
        )

        async def one(board):
            async with semaphore:
                page = await context.new_page()
                errors = []
                page.on("pageerror", lambda e: errors.append(str(e)[:300]))
                result = dict(
                    board=board["id"],
                    name=board["name"],
                    file=board["file"],
                    page=board["page"],
                )
                try:
                    await page.goto(
                        f"{HOST}/render.html?route=objects&file-id={board['file']}&page-id={board['page']}&wasm=true&object-id={board['id']}",
                        wait_until="networkidle",
                        timeout=120000,
                    )
                    node = page.locator("#screenshot-" + board["id"])
                    await node.wait_for(timeout=90000)
                    # The native canvas receives this ID only after WASM has drawn its bitmap.
                    result["renderer"] = "Penpot native WASM canvas"
                    result["textFit"] = board.get("textFit", {})
                    result["texts"] = result["textFit"].get("texts", 0)
                    result["overflow"] = result["textFit"].get("overflow", [])
                    result["pageErrors"] = errors
                    await node.screenshot(
                        path=str(out / (board["id"] + ".png")), timeout=90000
                    )
                    if baseline_path:
                        from PIL import Image, ImageChops

                        before = Image.open(
                            Path(baseline_path) / (board["id"] + ".png")
                        ).convert("RGBA")
                        after = Image.open(out / (board["id"] + ".png")).convert("RGBA")
                        changed = changed_pixels(before, after)
                        result["pixelIdentical"] = changed == 0
                        if changed:
                            result["changedPixels"] = changed
                            ImageChops.difference(before, after).convert("RGB").save(
                                out / (board["id"] + "-diff.png")
                            )
                    result["status"] = (
                        "pass"
                        if not errors and result.get("pixelIdentical", True)
                        else "fail"
                    )
                except Exception as e:
                    result.update(status="fail", error=str(e)[:600])
                finally:
                    await page.close()
                    results.append(result)
                    (out / f"results-{start}-{end}.json").write_text(
                        json.dumps(results, indent=2)
                    )
                    print(
                        result["status"],
                        board["name"],
                        "overflow",
                        len(result.get("overflow", [])),
                        "identical",
                        result.get("pixelIdentical"),
                        flush=True,
                    )

        await asyncio.gather(*(one(b) for b in boards))
        await browser.close()
    if len(results) != len(boards) or any(r["status"] != "pass" for r in results):
        raise SystemExit("Native render failed; inspect per-board receipts")


if __name__ == "__main__":
    if not 5 <= len(sys.argv) <= 6:
        raise SystemExit(__doc__)
    asyncio.run(main(*sys.argv[1:]))
