"""Local production lab/visual checks. Requires Python Playwright, not app runtime code."""

import argparse
import json
from pathlib import Path

from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument("--base", default="http://127.0.0.1:8433")
parser.add_argument("--output", type=Path, required=True)
parser.add_argument("--expect-modern", action="store_true")
args = parser.parse_args()
args.output.mkdir(parents=True, exist_ok=True)
routes = ("/en", "/en/dreps", "/en/learn/cip-1694")
results = {
    "conditions": {
        "viewport": "390x844",
        "dpr": 1,
        "cpuSlowdown": 4,
        "latencyMs": 150,
        "bytesPerSecond": 500000,
        "cache": "cold context + disabled",
        "state": "signed out; local API unavailable; external browser requests blocked",
    },
    "navigations": [],
    "visuals": [],
}
observer = """() => {
  window.labLcp = [];
  new PerformanceObserver(list => { for (const e of list.getEntries())
    window.labLcp.push({time:e.startTime, tag:e.element?.tagName,
      text:e.element?.textContent?.trim().slice(0,120), url:e.url});
  }).observe({type:'largest-contentful-paint', buffered:true});
}"""


def require(condition, detail):
    # Explicit checks, not assert: they must still fail under python -O.
    if not condition:
        raise RuntimeError(detail)


def isolated_page(browser, width, theme):
    """Fresh context limited to the local origin, recording every request URL."""
    context = browser.new_context(
        viewport={"width": width, "height": 844},
        device_scale_factor=1,
        color_scheme=theme,
        reduced_motion="reduce",
    )
    context.route(
        "**/*",
        lambda r: r.continue_() if r.request.url.startswith(args.base) else r.abort(),
    )
    page = context.new_page()
    requested = []
    page.on("request", lambda r: requested.append(r.url))
    return context, page, requested


def ready(page):
    page.wait_for_function(
        "document.querySelector('main') && [...document.images].filter(i => /bgorange|bgblue/.test(i.src)).every(i => i.complete && i.naturalWidth > 0)"
    )
    page.evaluate("document.fonts.ready")
    page.wait_for_timeout(1500)


def images(page):
    return page.evaluate("""() => [...document.images].filter(i => /bgorange|bgblue/.test(i.src)).map(i => {
      const r=i.getBoundingClientRect(); return {src:i.currentSrc,alt:i.alt,
      width:r.width,height:r.height,x:r.x,y:r.y}; })""")


def check(page, requested):
    selected = images(page)
    require(len(selected) == 2, selected)
    require(all(i["alt"] == "" for i in selected), selected)
    require(
        page.evaluate("document.documentElement.scrollWidth <= innerWidth"),
        "Horizontal overflow",
    )
    if args.expect_modern:
        require(
            not any("/bgorange.png" in x or "/bgblue.png" in x for x in requested),
            requested,
        )
        require(all(i["src"].endswith((".avif", ".webp")) for i in selected), selected)
    return selected


with sync_playwright() as p:
    browser = p.chromium.launch(headless=True, args=["--no-sandbox"])
    results["browser"] = browser.version
    for route in routes:
        for run in range(3):
            context, page, requested = isolated_page(browser, 390, "light")
            page.add_init_script(f"({observer})()")
            cdp = context.new_cdp_session(page)
            cdp.send("Network.enable")
            cdp.send("Network.setCacheDisabled", {"cacheDisabled": True})
            cdp.send(
                "Network.emulateNetworkConditions",
                {
                    "offline": False,
                    "latency": 150,
                    "downloadThroughput": 500000,
                    "uploadThroughput": 500000,
                },
            )
            cdp.send("Emulation.setCPUThrottlingRate", {"rate": 4})
            events = []
            cdp.on(
                "Tracing.dataCollected",
                lambda data, events=events: events.extend(data["value"]),
            )
            done = []
            cdp.on("Tracing.tracingComplete", lambda _, done=done: done.append(True))
            cdp.send(
                "Tracing.start",
                {"categories": "devtools.timeline", "transferMode": "ReportEvents"},
            )
            response = page.goto(
                args.base + route, wait_until="networkidle", timeout=120000
            )
            status = response.status if response else None
            require(status == 200, (route, status))
            ready(page)
            selected = check(page, requested)
            data = page.evaluate("""() => ({lcp:window.labLcp.at(-1),
              paints:performance.getEntriesByType('paint').map(e=>({name:e.name,ms:e.startTime})),
              navigation:performance.getEntriesByType('navigation').map(e=>({ttfb:e.responseStart,dcl:e.domContentLoadedEventEnd,load:e.loadEventEnd}))[0],
              resources:performance.getEntriesByType('resource').map(e=>({url:e.name,bytes:e.encodedBodySize,transfer:e.transferSize,duration:e.duration,type:e.initiatorType}))})""")
            cdp.send("Tracing.end")
            page.wait_for_timeout(500)
            require(done, "Trace did not finish")
            decode_events = [e for e in events if "Decode Image" in e.get("name", "")]
            data.update(
                route=route,
                run=run + 1,
                images=selected,
                imageDecodeTrace={
                    "events": len(decode_events),
                    "cpuMs": sum(e.get("dur", 0) for e in decode_events) / 1000
                    if decode_events
                    else None,
                },
            )
            results["navigations"].append(data)
            print(route, run + 1, data.get("lcp"), flush=True)
            context.close()
    for route in routes:
        for theme in ("light", "dark"):
            for width in (390, 1280):
                context, page, requested = isolated_page(browser, width, theme)
                page.goto(args.base + route, wait_until="networkidle", timeout=120000)
                ready(page)
                selected = check(page, requested)
                require(page.get_attribute("html", "data-theme") == theme, theme)
                slug = route.replace("/", "-") + f"-{theme}-{width}"
                page.screenshot(path=str(args.output / (slug + ".png")))
                results["visuals"].append(
                    {
                        "route": route,
                        "theme": theme,
                        "width": width,
                        "images": selected,
                        "file": slug + ".png",
                        "heading": page.locator("h1").first.inner_text(),
                    }
                )
                context.close()
    context = browser.new_context(
        viewport={"width": 390, "height": 844}, color_scheme="light"
    )
    page = context.new_page()
    page.goto(args.base + "/en", wait_until="networkidle")
    cdp = context.new_cdp_session(page)
    cdp.send("Emulation.setCPUThrottlingRate", {"rate": 4})
    results["decodeBenchmarks"] = page.evaluate(
        """async (modern) => {
      const rows = [];
      for (const name of ['bgorange', 'bgblue']) {
        for (const suffix of (modern ? ['.png', '-600.avif', '.avif', '-600.webp', '.webp'] : ['.png'])) {
          const response = await fetch('/img/' + name + suffix);
          if (!response.ok) throw new Error('Missing artwork ' + name + suffix);
          const blob = await response.blob();
          for (let run = 1; run <= 3; run++) {
            const url = URL.createObjectURL(blob);
            const image = new Image();
            const start = performance.now();
            image.src = url;
            await image.decode();
            rows.push({asset:name+suffix, run, bytes:blob.size,
              decodeReadyMs:performance.now()-start});
            URL.revokeObjectURL(url);
          }
        }
      }
      return rows;
    }""",
        args.expect_modern,
    )
    context.close()
    browser.close()
(args.output / "measurements.json").write_text(json.dumps(results, indent=2))
print("PASS: 9 cold navigations + 12 theme/viewport visual checks", flush=True)
