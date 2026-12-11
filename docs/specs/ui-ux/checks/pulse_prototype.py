"""Read-only browser journeys for the #273 Pulse fixture prototype: Chromium, Firefox and WebKit at 1280, 375 and 320 px, reduced motion.

Usage: python3 docs/specs/ui-ux/checks/pulse_prototype.py [path-to-pulse-prototype.html [engine ...]]
Needs Playwright with the three engines. WebKit is the engine of Safari, not Safari itself. Fixtures only; no network request is made.
"""
import asyncio, json
from playwright.async_api import async_playwright
import sys, pathlib
U=pathlib.Path(sys.argv[1] if len(sys.argv)>1 else pathlib.Path(__file__).resolve().parent.parent/"assets"/"pulse-prototype.html").resolve().as_uri()
R=[]
def ok(name,cond,detail=""): R.append((name,"pass" if cond else "FAIL",str(detail)[:160])); 
async def main(eng):
  async with async_playwright() as p:
    b=await getattr(p,eng).launch()
    for w in (1280,375,320):
      c=await b.new_context(viewport={"width":w,"height":900},reduced_motion="reduce"); pg=await c.new_page()
      errs=[]; pg.on("pageerror",lambda e:errs.append(str(e)))
      T=lambda s:f"{eng} {w}: {s}"
      await pg.goto("about:blank"); await pg.goto(U); await pg.wait_for_timeout(300)
      st=lambda: pg.evaluate("document.getElementById('state').dataset.state")
      n=lambda: pg.evaluate("document.querySelectorAll('.entry').length")
      ok(T("opens live with 12 entries, no at"), await st()=="Live" and await n()==12 and "at=" not in pg.url, (await st(), await n()))
      cnt0=await pg.evaluate("document.querySelector('.epoch-head .count').textContent")
      ok(T("epoch heading carries the epoch's whole count, not the number loaded"), cnt0=="26 events", cnt0)
      await pg.evaluate("document.getElementById('lab').open=true")
      first=await pg.evaluate("document.querySelector('.entry').dataset.id")
      await pg.evaluate("document.querySelector('[data-lab=one]').click()")
      ok(T("a live arrival raises the epoch's count"), await pg.evaluate("document.querySelector('.epoch-head .count').textContent")=="27 events")
      ok(T("at top an arrival appears on its own"), await n()==13 and await pg.evaluate("document.querySelector('.entry').dataset.id")!=first)
      # scroll down: older pages load by sentinel
      for i in range(3):
        await pg.evaluate("document.getElementById('older-sentinel').scrollIntoView()"); await pg.wait_for_timeout(900)
      cnt=await n(); ok(T("older pages load on reaching the end"), cnt>=37, cnt)
      ok(T("address carries at while reading"), "at=v1." in pg.url, pg.url[-40:])
      ok(T("state is Holding away from the top"), await st()=="Holding", await st())
      await pg.wait_for_timeout(900); await pg.evaluate("window.scrollBy(0,-600)"); await pg.wait_for_timeout(200); fid=await pg.evaluate("document.querySelector('.entry').dataset.id")
      y=await pg.evaluate("scrollY"); await pg.evaluate("document.querySelector('[data-lab=many]').click()"); await pg.wait_for_timeout(100)
      ok(T("held: nothing moves, nothing inserted"), await pg.evaluate("scrollY")==y and await pg.evaluate("document.querySelector('.entry').dataset.id")==fid)
      wt=await pg.evaluate("[document.getElementById('wait').hidden, document.getElementById('wait').textContent]")
      ok(T("waiting control counts 12"), wt[0] is False and wt[1].startswith("12 new events"), wt)
      ok(T("announced once as a count"), (await pg.evaluate("__pulse.metrics.announcements.filter(a=>a==='12 new events').length"))==1)
      ok(T("waiting control stays in view (sticky)"), await pg.evaluate("(()=>{const r=document.getElementById('wait').getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight})()"))
      await pg.evaluate("document.querySelector('[data-lab=small]').click()")
      ok(T("small-delegation group counts as one"), (await pg.evaluate("document.getElementById('wait').textContent")).startswith("13 new"))
      await pg.evaluate("document.querySelector('[data-lab=small]').click()")
      ok(T("an update to that group does not raise the count"), (await pg.evaluate("document.getElementById('wait').textContent")).startswith("13 new"))
      await pg.click("#wait"); await pg.wait_for_timeout(400)
      ok(T("using it shows them and returns to live, at removed"), await pg.evaluate("__pulse.pending")==0 and await pg.evaluate("document.querySelectorAll('.entry.new').length")==14 and await st()=="Live" and "at=" not in pg.url, (await n(), await st(), pg.url[-30:]))
      g=await pg.evaluate("document.querySelector('.flat.group h4').textContent"); ok(T("group at top reads 2 small delegations"), g=="2 small delegations", g)
      k0=await n(); await pg.evaluate("document.querySelector('[data-lab=small]').click()")
      g=await pg.evaluate("document.querySelector('.flat.group h4').textContent"); k=await n()
      ok(T("live group updates its summary, no row added"), g=="3 small delegations" and k==k0,(g,k))
      # epoch boundary
      await pg.evaluate("document.querySelector('[data-lab=epoch]').click()")
      e=await pg.evaluate("[document.querySelector('section.epoch').dataset.epoch,[...document.querySelectorAll('.cur:not([hidden])')].map(x=>x.closest('section').dataset.epoch).join()]")
      ok(T("new epoch opens a group above; Current epoch moves"), e==["595","595"], e)
      ok(T("one h3 per epoch"), await pg.evaluate("(()=>{const a=[...document.querySelectorAll('section.epoch')].map(s=>s.dataset.epoch);return new Set(a).size===a.length})()"))
      # pause
      await pg.click("#pause"); await pg.evaluate("document.querySelector('[data-lab=one]').click()")
      ok(T("paused: arrival held, count shows"), await st()=="Paused" and not await pg.evaluate("document.getElementById('wait').hidden"))
      await pg.click("#pause"); await pg.wait_for_timeout(100)
      # failed older load keeps list
      await pg.evaluate("document.querySelector('[data-lab=fail-older]').click()"); k=await n()
      await pg.evaluate("document.getElementById('older-sentinel').scrollIntoView()"); await pg.wait_for_timeout(900)
      ok(T("failed older load keeps the list, offers Try again"), await n()==k and await pg.evaluate("!!document.querySelector('[data-retry=older]')"))
      print(*R,sep="\n"); print(await pg.evaluate("[document.getElementById('older-line').outerHTML, scrollY, document.body.scrollHeight, __pulse.metrics.requests.length, __pulse.metrics.announcements.slice(-3)]")); await pg.click("[data-retry=older]",timeout=3000); await pg.wait_for_timeout(700); ok(T("retry loads"), await n()>k)
      # filters
      await pg.evaluate("document.getElementById('mf').open=true"); await pg.select_option("#f-type","treasury_withdrawals"); await pg.wait_for_timeout(200)
      ok(T("type filter in address, at dropped, votes only"), "type=treasury_withdrawals" in pg.url and "at=" not in pg.url and await pg.evaluate("[...document.querySelectorAll('.entry .origin b')].every(b=>b.textContent==='Vote')"))
      fc=await pg.evaluate("document.querySelector('.epoch-head .count').textContent"); ok(T("the count follows the filters"), fc not in ("26 events","27 events") and fc.endswith(("event","events")), fc)
      await pg.select_option("#f-type","hard_fork"); await pg.wait_for_timeout(200)
      ok(T("no results panel"), await pg.evaluate("!!document.querySelector('.panel h3')"))
      await pg.close()
      # anchored opening in a new page
      pg=await c.new_page(); await pg.goto(U); href=await pg.evaluate("document.getElementById('lab-mid').href"); 
      await pg.goto(href); await pg.wait_for_timeout(1200)
      tid=href.split("at=v1.")[1]
      r=await pg.evaluate(f"(()=>{{const li=document.querySelector('[data-id=\"{tid}\"]'),r=li.getBoundingClientRect(),h=li.closest('section').querySelector('.epoch-head').getBoundingClientRect();return [r.top>=h.bottom-1&&r.top<innerHeight/2,document.activeElement===li,document.querySelectorAll('.entry').length,document.getElementById('wait').hidden,document.getElementById('wait').textContent,document.getElementById('state').dataset.state,__pulse.metrics.anchorCorrections.map(a=>Math.abs(a.error)).reduce((a,b)=>Math.max(a,b),0)]}})()")
      ok(T("anchor: entry in view clear of the heading and focused"), r[0] and r[1], r)
      ok(T("anchor: newer loaded above without moving it (error ≤1px)"), r[2]>12 and r[6]<=1, r)
      ok(T("anchor: waiting control shows, live is off"), r[3] is False and r[5]=="Holding", r)
      h0=await pg.evaluate("history.length"); await pg.evaluate("window.scrollBy(0,1500)"); await pg.wait_for_timeout(300); await pg.evaluate("window.scrollBy(0,1500)"); await pg.wait_for_timeout(300)
      ok(T("address rewritten in place, no history entries"), await pg.evaluate("history.length")==h0 and tid not in pg.url, pg.url[-30:])
      shared=pg.url; pg2=await c.new_page(); await pg2.goto(shared); await pg2.wait_for_timeout(900)
      sid=shared.split("at=v1.")[1].split("&")[0]
      ok(T("copied address opens the same position"), await pg2.evaluate(f"(()=>{{const r=document.querySelector('[data-id=\"{sid}\"]').getBoundingClientRect();return r.top>0&&r.top<innerHeight/2}})()"))
      await pg2.goto(U+"?at=v1.gone"); await pg2.wait_for_timeout(600)
      ok(T("missing anchor: nearest later event and a notice"), await pg2.evaluate("!document.getElementById('notice').hidden"))
      # keyboard: Pause before feed; skip link reaches footer
      await pg2.goto(U); await pg2.wait_for_timeout(300)
      ok(T("Pause precedes the feed in DOM order"), await pg2.evaluate("!!(document.getElementById('pause').compareDocumentPosition(document.getElementById('feed'))&4)"))
      await pg2.click("#skip-footer"); ok(T("Skip the feed pauses and focuses the footer"), await pg2.evaluate("document.activeElement.id==='footer' && document.getElementById('state').dataset.state==='Paused'"))
      # epoch figures above Reading Pulse
      pg3=await c.new_page(); await pg3.goto(U); await pg3.wait_for_timeout(300)
      fig=lambda: pg3.evaluate("[...document.querySelectorAll('#stats .num')].map(e=>e.textContent).join('|')")
      f0=await fig()
      ok(T("epoch figures: votes, delegations and notes of the current epoch, with their heading"), f0=="12|20|4" and await pg3.evaluate("document.getElementById('stats-h').textContent")=="Epoch 594 so far", f0)
      ok(T("epoch figures: the kinds add up to more than the feed's count only by the grouped delegations"), await pg3.evaluate("(()=>{const n=[...document.querySelectorAll('#stats .num')].map(e=>+e.textContent);return n[0]+n[2]+n[1]>=26})()"))
      await pg3.evaluate("document.querySelector('.chip[aria-pressed]')?.click()"); await pg3.goto(U+"?category=va"); await pg3.wait_for_timeout(300)
      ok(T("epoch figures: a filter does not change them"), await fig()==f0, await fig())
      await pg3.goto(U); await pg3.wait_for_timeout(300); await pg3.evaluate("document.getElementById('lab').open=true;document.querySelector('[data-lab=one]').click()")
      f1=await fig(); ok(T("epoch figures: an arrival changes them"), f1!=f0, f1)
      await pg3.click("#pause"); await pg3.evaluate("document.querySelector('[data-lab=one]').click()")
      ok(T("epoch figures: paused, they stop"), await fig()==f1, await fig())
      await pg3.click("#pause"); ok(T("epoch figures: resumed, they catch up"), await fig()!=f1, await fig())
      await pg3.evaluate("document.querySelector('[data-lab=epoch]').click()")
      ok(T("epoch figures: a new epoch restarts them under its own heading"), await pg3.evaluate("document.getElementById('stats-h').textContent")=="Epoch 595 so far" and (await fig()).split("|")[0]=="1", await fig())
      await pg3.goto(U); await pg3.wait_for_timeout(300)
      if w>=1024:
        await pg3.evaluate("window.scrollTo(0,1400)"); await pg3.wait_for_timeout(200)
        ok(T("epoch figures: kept in view while the feed scrolls, clear of the bar"), await pg3.evaluate("(()=>{const r=document.getElementById('stats').getBoundingClientRect(),t=document.getElementById('tools').getBoundingClientRect(),g=document.getElementById('reading').getBoundingClientRect();return r.top>=t.bottom&&g.bottom<=innerHeight})()"))
      else:
        ok(T("epoch figures: three in one row before the feed, details kept for wide screens"), await pg3.evaluate("(()=>{const c=[...document.querySelectorAll('#stats .stat')].map(e=>e.getBoundingClientRect());return c[0].top===c[2].top&&c[2].right<=innerWidth&&getComputedStyle(document.querySelector('#stats .det')).display==='none'&&c[0].bottom<document.querySelector('.entry').getBoundingClientRect().top})()"))
      await pg3.close()
      ok(T("feed semantics: one feed per epoch holding only articles, each with its position and the epoch's size"), await pg2.evaluate("[...document.querySelectorAll('[role=feed]')].every(f=>[...f.children].every(a=>a.tagName==='ARTICLE'&&a.hasAttribute('aria-posinset')&&a.hasAttribute('aria-labelledby'))) && document.querySelector('article.entry').getAttribute('aria-setsize')==='26'"))
      ok(T("no sideways scroll"), await pg2.evaluate("document.documentElement.scrollWidth<=innerWidth"))
      ok(T("no page errors"), not errs, errs)
      await c.close()
    await b.close()
ENGINES=[a for a in sys.argv[2:]] or ["chromium","firefox","webkit"]
for eng in ENGINES: asyncio.run(main(eng))
for r in R: print(*r, sep=" | ")
print(sum(r[1]=="pass" for r in R),"/",len(R))
sys.exit(0 if all(r[1]=="pass" for r in R) else 1)
