"""Browser checks for the retained standalone tally prototype.
Requires Python Playwright and Chromium. No application or live account needed.
Run: python3 docs/specs/ui-ux/checks/tally_prototype.py
"""

import json
import os
from pathlib import Path

from playwright.sync_api import sync_playwright

if not __debug__:
    raise RuntimeError("Prototype checks require assertions; do not run with -O")

CHECK = r"""() => {
 const issues=[];let rows=0;
 const rgb=s=>(s.match(/[\d.]+/g)||[]).slice(0,3).map(Number);
 const lum=c=>c.map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4}).reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0);
 let minContrast=Infinity;
 for(const row of document.querySelectorAll('.tally-row')){
   rows++;const sentence=row.querySelector('.tally-sentence');const s=sentence.innerText;
   const track=row.querySelector('.tally-track');const parts=[...row.querySelectorAll('.tally-yes,.tally-no')];
   if(/unavailable|nicht verfügbar/.test(s.split(' · ')[0])){if(track||parts.length||row.querySelector('.tally-mark'))issues.push('unavailable graphics: '+s)}
   if(track){const w=track.getBoundingClientRect().width;const widths=parts.map(p=>p.getBoundingClientRect().width);const gap=parts.length===2?2:0;
     if(Math.abs(widths.reduce((a,b)=>a+b,0)+gap-w)>.1)issues.push('unfilled track: '+s);
     if(widths.some(w=>w<3.9))issues.push('segment below 4px: '+s);
   }
   const m=s.match(/^(\d+[.,]\d+)\s*% (?:Yes|Ja) · (\d+[.,]\d+)\s*% (?:No|Nein)/);
   if(m&&Math.abs(Number(m[1].replace(',','.'))+Number(m[2].replace(',','.'))-100)>.01)issues.push('non-complementary sentence: '+s);
   const cc=s.match(/^(\d+) (?:of|von) (\d+) (?:members Yes|Mitgliedern Ja) · (\d+) (?:No|Nein)(?: · (\d+) (?:abstained|enthalten))?/);
   if(cc&&Number(cc[1])+Number(cc[3])+Number(cc[4]||0)!==Number(cc[2]))issues.push('seated total: '+s);
   if(/no threshold for info actions|keine Schwelle für Info-Aktionen/.test(s)&&row.querySelector('.tally-mark'))issues.push('info mark');
   for(const el of row.querySelectorAll('.tally-name,.tally-sentence')){
      let bg=el;while(bg&&getComputedStyle(bg).backgroundColor==='rgba(0, 0, 0, 0)')bg=bg.parentElement;
      const a=lum(rgb(getComputedStyle(el).color)),b=lum(rgb(getComputedStyle(bg).backgroundColor));const ratio=(Math.max(a,b)+.05)/(Math.min(a,b)+.05);minContrast=Math.min(minContrast,ratio);
      if(ratio<4.5)issues.push('text contrast '+ratio+': '+el.innerText);
      if(el.scrollHeight>el.clientHeight+1||el.scrollWidth>el.clientWidth+1)issues.push('clipped text: '+el.innerText);
   }
 }
 if(document.documentElement.scrollWidth>innerWidth+1)issues.push('horizontal page scroll');
 return {rows,minContrast,issues};
}"""


def main():
    prototype = Path(__file__).parents[1] / "assets/tally-prototype.html"
    results = []
    with sync_playwright() as p:
        options = {"args": ["--no-sandbox", "--disable-dev-shm-usage"]}
        if os.environ.get("CHROMIUM_PATH"):
            options["executable_path"] = os.environ["CHROMIUM_PATH"]
        browser = p.chromium.launch(**options)
        for theme in ("light", "dark"):
            for width in (1280, 1024, 768, 375, 320):
                page = browser.new_page(viewport={"width": width, "height": 900})
                errors = []
                page.on("pageerror", lambda e, errors=errors: errors.append(str(e)))
                page.goto(prototype.as_uri() + "?theme=" + theme)
                page.evaluate("document.fonts.ready")
                result = page.evaluate(CHECK)
                result.update(theme=theme, width=width, errors=errors)
                assert not result["issues"] and not errors, result
                assert result["rows"] == 27, result
                results.append(result)
                page.close()
        browser.close()
    print(json.dumps(results, indent=2))


if __name__ == "__main__":
    main()
