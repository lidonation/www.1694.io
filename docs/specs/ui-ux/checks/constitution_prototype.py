"""Read-only browser journeys for the #274 Constitution prototype, with the #611 states for a version in force the ledger cannot confirm, at 1280, 375 and 320 px, reduced motion.

Usage: python3 docs/specs/ui-ux/checks/constitution_prototype.py [path-to-constitution-prototype.html [engine ...]] [--axe path/to/axe.min.js]
Needs Playwright. Engines default to chromium; firefox and webkit run when installed and named. WebKit is the engine of Safari, not Safari itself.
The prototype carries the five texts as read from their on-chain anchors on 5 December 2026; no network request is made.
"""
import asyncio, sys, pathlib
from playwright.async_api import async_playwright
args=[a for a in sys.argv[1:]]
AXE=None
if "--axe" in args: i=args.index("--axe"); AXE=open(args[i+1]).read(); del args[i:i+2]
U=pathlib.Path(args[0] if args else pathlib.Path(__file__).resolve().parent.parent/"assets"/"constitution-prototype.html").resolve().as_uri()
ENGINES=args[1:] or ["chromium"]
R=[]
def ok(name,cond,detail=""): R.append((name,"pass" if cond else "FAIL",str(detail)[:160]))
async def opened(pg,q):
    await pg.goto(U+q); await pg.wait_for_selector("body[data-ready]"); await pg.wait_for_timeout(150)
async def main(eng):
  async with async_playwright() as p:
    b=await getattr(p,eng).launch()
    for w in (1280,375,320):
      c=await b.new_context(viewport={"width":w,"height":900},reduced_motion="reduce"); pg=await c.new_page()
      errs=[]; pg.on("pageerror",lambda e:errs.append(str(e)))
      T=lambda s:f"{eng} {w}: {s}"
      wide=lambda: pg.evaluate("document.documentElement.scrollWidth<=innerWidth")
      # the reading page
      await opened(pg,"?")
      ok(T("no query opens the version in force"), "Cardano Constitution 2 (v2.4)" in await pg.inner_text(".facts-in-main, .aside .facts"))
      ok(T("full text, nothing sideways"), await wide())
      ok(T("headings run h1, h2, h3"), await pg.evaluate("document.querySelectorAll('h1').length===1 && !!document.querySelector('#text h2') && !!document.querySelector('.doc h3')"))
      ok(T("the text is marked as English in every locale"), await pg.evaluate("document.querySelector('.doc').lang")=="en")
      ok(T("five versions in the history, newest first"), await pg.evaluate("[...document.querySelectorAll('.vlist > li h3')].map(h=>h.textContent).join('|')")=="Cardano Constitution 2 (v2.4)|Constitution v2.3|Constitution v2.0|Cardano Constitution 1 (v1.0)|Interim Constitution")
      ok(T("the interim version says it had no governance action"), "No governance action" in await pg.inner_text(".vlist > li:last-child"))
      ok(T("each ratified or proposed version links to its governance action"), await pg.evaluate("document.querySelectorAll('.vlist a[href*=\"cardano-governance-actions/gov_action1\"]').length")==4)
      await opened(pg,"?version=2.3")
      ok(T("a version not ratified says so before its text"), "This version was not ratified" in await pg.inner_text(".main"))
      await opened(pg,"?state=unavailable")
      ok(T("source unavailable: alert, original link, history still there"), await pg.evaluate("!!document.querySelector('#text .alert.danger a[href^=\"https://ipfs.2lovelaces.com/cid/\"]') && document.querySelectorAll('.vlist > li').length===5"))
      await opened(pg,"?lang=ja&from=1.0&to=2.4")
      ok(T("a comparison address in another language: same versions, text in English"), await pg.evaluate("document.documentElement.lang")=="ja" and "Cardano Constitution 1 (v1.0)" in await pg.inner_text("#from-b") and "Cardano Constitution 2 (v2.4)" in await pg.inner_text("#to-b") and await pg.evaluate("[...document.querySelectorAll('.dsec > div')].every(d=>d.lang==='en')"))
      # the comparison
      await opened(pg,"?from=1.0&to=2.4")
      ok(T("comparison: nothing sideways"), await wide())
      n=await pg.evaluate("[...document.querySelectorAll('.main .figs b')].map(b=>+b.textContent)")
      kinds=await pg.evaluate("(()=>{const s=[...document.querySelectorAll('.main .dsec')];const c=k=>s.filter(x=>x.querySelector('header .badge.'+k)).length;return [s.filter(x=>x.querySelector('.badge.warn')&&!x.querySelector('.badge.info')).length,c('ok'),c('no'),c('info')]})()")
      ok(T("summary counts match the marked sections"), n==kinds, (n,kinds))
      ins=await pg.evaluate("[...document.querySelectorAll('ins')].every(e=>e.querySelector('.sr')?.textContent.startsWith('Added'))")
      dele=await pg.evaluate("[...document.querySelectorAll('del')].every(e=>e.querySelector('.sr')?.textContent.startsWith('Removed'))")
      ok(T("every addition and removal carries a word for screen readers"), ins and dele)
      deco=await pg.evaluate("[getComputedStyle(document.querySelector('ins')).textDecorationLine,getComputedStyle(document.querySelector('del')).textDecorationLine]")
      ok(T("colour is not the only sign: underline and strike"), deco==["underline","line-through"], deco)
      ok(T("a moved section says where it was"), await pg.evaluate("[...document.querySelectorAll('.dsec')].some(s=>s.querySelector('.badge.info')&&/^Was /.test(s.querySelector('.was')?.textContent||''))"))
      folded=await pg.evaluate("document.querySelectorAll('.fold').length")
      ok(T("unchanged text is folded and says how much"), folded>0 and await pg.evaluate("[...document.querySelectorAll('.fold')].every(f=>/\\d/.test(f.textContent))"))
      await pg.click("[data-only].wide" if w>=768 else "[data-only].narrow")
      ok(T("Show only what changed off: nothing folded"), await pg.evaluate("document.querySelectorAll('.fold').length")==0)
      await opened(pg,"?from=1.0&to=2.4")
      # keyboard: next and previous change
      await pg.focus("[data-step='1']"); await pg.keyboard.press("Enter"); await pg.keyboard.press("Tab"); await pg.keyboard.press("Shift+Tab")
      await pg.focus("[data-step='1']"); await pg.keyboard.press("Enter")
      pos=await pg.inner_text(".tools .pos")
      ok(T("Next change moves focus to the change and counts it"), pos.startswith("Change 2 of") and await pg.evaluate("document.activeElement.classList.contains('hunk')"), pos)
      await pg.focus("[data-step='-1']"); await pg.keyboard.press("Enter")
      ok(T("Previous change goes back"), (await pg.inner_text(".tools .pos")).startswith("Change 1 of"))
      # keyboard: choose a version from the list
      await pg.focus("#from-b"); await pg.keyboard.press("Enter"); await pg.wait_for_timeout(100)
      ok(T("version menu opens and takes focus"), await pg.evaluate("document.activeElement.id")=="from-x")
      await pg.keyboard.press("ArrowDown"); await pg.keyboard.press("Enter"); await pg.wait_for_timeout(150)
      ok(T("choosing a version changes the address"), "from=interim" in pg.url, pg.url[-40:])
      await pg.go_back(); await pg.wait_for_selector("body[data-ready]"); await pg.wait_for_timeout(150)
      ok(T("Back restores the earlier pair"), "Cardano Constitution 1 (v1.0)" in await pg.inner_text("#from-b"))
      await opened(pg,"?from=2.4&to=2.4")
      ok(T("the same version twice says so"), "same version twice" in await pg.inner_text(".main"))
      await opened(pg,"?from=2.0&to=2.4&state=nofetch")
      ok(T("text not fetched: comparison refused with a link to the original"), await pg.evaluate("!!document.querySelector('.alert.danger a[href^=\"https://ipfs.2lovelaces.com/cid/\"]') && !document.querySelector('.dsec')"))
      await opened(pg,"?from=1.0&to=2.4&expand=all")
      ok(T("long changes opened: nothing sideways"), await wide())
      # #611: the ledger cannot confirm which version is in force
      ORDER="Cardano Constitution 2 (v2.4)|Constitution v2.3|Constitution v2.0|Cardano Constitution 1 (v1.0)|Interim Constitution"
      for led,title in (("unavailable","Current version couldn't be verified."),("unmatched","The ledger's current constitution isn't in version history yet.")):
        await opened(pg,"?ledger="+led)
        ok(T(led+": its own notice, above Version history"), title==await pg.inner_text("#ledger h3") and await pg.evaluate("!!(document.getElementById('ledger').compareDocumentPosition(document.getElementById('history'))&Node.DOCUMENT_POSITION_FOLLOWING)"))
        ok(T(led+": no version card, no text, no In force claim"), await pg.evaluate("!document.querySelector('.facts')&&!document.getElementById('text')&&!document.querySelector('.badge.ok')&&![...document.querySelectorAll('.vlist .badge, .pbtn .badge')].some(b=>b.textContent==='In force')"))
        ok(T(led+": history order kept, every row has Read this version"), await pg.evaluate("[...document.querySelectorAll('.vlist > li h3')].map(h=>h.textContent).join('|')")==ORDER and await pg.evaluate("[...document.querySelectorAll('.vlist > li')].every(li=>/[?&]version=/.test(li.querySelector('a[data-nav]')?.getAttribute('href')||''))"))
        ok(T(led+": no comparison against the version in force, nothing chosen"), await pg.evaluate("!/Compare with the version in force/.test(document.querySelector('.vlist').textContent)&&!document.querySelector('.vlist .cur')") and "Choose a version" in await pg.inner_text("#cf-b") and "Choose a version" in await pg.inner_text("#ct-b"))
        ok(T(led+": nothing sideways"), await wide())
      await opened(pg,"?ledger=unavailable&delay=400")
      await pg.focus("#ledger-retry"); await pg.keyboard.press("Enter"); await pg.wait_for_timeout(60)
      ok(T("Try again: the list stays while checking, focus stays"), await pg.evaluate("document.querySelectorAll('.vlist > li').length===5 && document.activeElement.id==='ledger-retry' && document.activeElement.getAttribute('aria-disabled')==='true'"))
      await pg.wait_for_timeout(600)
      ok(T("Try again: the result is written and announced, focus stays"), "still couldn't be reached" in await pg.inner_text("#ledger-result") and await pg.evaluate("document.activeElement.id")=="ledger-retry" and "still couldn't be reached" in await pg.inner_text("#live"))
      await opened(pg,"?ledger=unmatched&next=matched&delay=50")
      await pg.click("#ledger-retry"); await pg.wait_for_timeout(300)
      ok(T("recovery with no version chosen: the confirmed version, focus on the confirmation"), "Cardano Constitution 2 (v2.4)" in await pg.inner_text(".facts-in-main, .aside .facts") and await pg.evaluate("document.activeElement.id")=="ledger-ok" and "ledger=" not in pg.url)
      await opened(pg,"?version=1.0&ledger=unavailable&next=matched&delay=50")
      ok(T("a chosen version while unconfirmed: its notice without in-force actions"), "You are reading a replaced version" in await pg.inner_text(".main") and await pg.evaluate("!/Read the version in force|Compare with the version in force/.test(document.querySelector('.main').textContent)") and "This version" in await pg.inner_text(".facts-in-main"))
      await pg.click("#ledger-retry"); await pg.wait_for_timeout(300)
      ok(T("a chosen version stays chosen through recovery"), "version=1.0" in pg.url and "Cardano Constitution 1 (v1.0)" in await pg.inner_text(".facts-in-main") and "Read the version in force" in await pg.inner_text(".main"))
      await opened(pg,"?version=2.0&state=nofetch&ledger=unmatched")
      ok(T("a chosen version keeps its own text state"), await pg.evaluate("!!document.querySelector('#text .alert.danger') && !!document.getElementById('ledger')"))
      await opened(pg,"?version=2.4&ledger=unavailable")
      ok(T("the newest enacted version, chosen, is not called in force"), await pg.evaluate("!document.querySelector('.badge.ok')") and "Status not confirmed" in await pg.inner_text(".facts-in-main"))
      await opened(pg,"?ledger=unmatched")
      await pg.click("[data-cmp]")
      ok(T("Compare with nothing chosen asks for both and moves to From"), await pg.is_visible("#cmp-msg") and await pg.evaluate("document.activeElement.id")=="cf-b")
      await opened(pg,"?from=1.0&to=2.4&ledger=unmatched")
      ok(T("two chosen versions still compare while unconfirmed"), await pg.evaluate("document.querySelectorAll('.dsec').length>0 && ![...document.querySelectorAll('.pbtn .badge')].some(b=>b.textContent==='In force')"))
      if AXE and w in (1280,375):
        for q in ("?","?from=1.0&to=2.4","?from=1.0&to=2.4&pick=from","?version=2.3&theme=dark","?from=1.0&to=2.4&theme=dark&lang=de","?ledger=unavailable","?version=1.0&ledger=unmatched&phase=still&theme=dark","?phase=recovered"):
          await opened(pg,q); await pg.add_script_tag(content=AXE)
          r=await pg.evaluate("axe.run(document.getElementById('page'),{runOnly:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']})")
          v=[(x['id'],len(x['nodes'])) for x in r['violations']]
          ok(T("automated scan "+q),not v,v)
      ok(T("no script errors"), not errs, errs[:2])
      await c.close()
    await b.close()
for e in ENGINES: asyncio.run(main(e))
for r in R: print(r[1].ljust(4),r[0],("— "+r[2]) if r[2] and r[1]!="pass" else "")
f=[r for r in R if r[1]!="pass"]; print(len(R)-len(f),"of",len(R),"pass"); sys.exit(1 if f else 0)
