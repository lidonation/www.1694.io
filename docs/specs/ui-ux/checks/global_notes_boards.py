"""Structural and content checks for the global Notes boards (#392, spec 08 section 3.1).

Reads an inventory produced from a Penpot read-back of the file '1694.io — 17 Global Notes (optimized)'
(see `inventory()` below) and checks the rules of spec 08 section 3.1 and the ticket's recommended tests that can
be decided from board data: coverage, reader sentences, counts, restricted notes, owner controls, headings,
header and footer links, row heights and reading order at 1536 px, the no-name author, untranslated authored
text, and every prototype link. It does not judge visual quality, and it cannot establish working navigation,
accessibility or implementation parity.

Usage: python3 global_notes_boards.py evidence/392-global-notes-inventory.json
       python3 global_notes_boards.py --from-pages page17.json page12.json   (Penpot get-page objects)
"""
import json,re,sys,collections
R="00000000-0000-0000-0000-000000000000"
SO="Some notes may be shared with delegators only. Sign in to see the ones shared with you."
SI="Notes shared with delegators only are shown and counted here only for the DReps you delegate to. They are marked."
STATES=["signed out","signed in","delegator","owner","loading","none yet","could not load","loading older notes","loading older notes, signed in","loading older notes, delegator","loading older notes, owner","long content"]
READER={"signed out":"out","loading":"out","none yet":"out","could not load":"out","loading older notes":"out","long content":"out",
        "signed in":"in","loading older notes, signed in":"in","delegator":"deleg","loading older notes, delegator":"deleg","owner":"owner","loading older notes, owner":"owner"}
TOTAL={"out":"20","in":"20","deleg":"22","owner":"23"}
DELEG_TITLES={"Delegator briefing","Audit follow-up for delegators"}; MINE_TITLES={"Private committee draft"}
LANGS=("de","ja","sw","vi","zh")
def txt(v):
    out=[]
    def w(n):
        if isinstance(n,dict):
            if isinstance(n.get("text"),str): out.append(n["text"])
            for c in n.get("children",[]) or []: w(c)
    w(v.get("content") or {}); return "".join(out)
def inventory(pages):
    """pages: list of (page name, objects). Returns a compact, reviewable inventory."""
    inv={"boards":[]}
    for pname,o in pages:
        def desc(k,acc):
            acc.append(k)
            for c in o[k].get("shapes") or []: desc(c,acc)
            return acc
        for b in o[R]["shapes"]:
            bo=o[b]; items=[]
            for k in desc(b,[])[1:]:
                v=o[k]; p=o[v["parentId"]]
                hidden=bool(v.get("hidden")); x=v["parentId"]
                while x!=b and not hidden: hidden=bool(o[x].get("hidden")); x=o[x]["parentId"]
                it={"id":k,"type":v["type"],"name":v["name"],"x":round(v["x"]-bo["x"],1),"y":round(v["y"]-bo["y"],1),"w":round(v["width"],1),"h":round(v["height"],1),"parent":p["name"] if v["parentId"]!=b else "","top":v["parentId"]==b}
                if hidden: it["hidden"]=True
                if v.get("componentId"): it["component"]=v["componentId"]
                if v["type"]=="text": it["text"]=txt(v)
                inter=[{"action":i.get("actionType"),"to":o[i["destination"]]["name"] if i.get("destination") in o else i.get("destination"),"url":i.get("url")} for i in v.get("interactions") or []]
                if inter: it["links"]=inter
                if v["type"]=="text" or inter or v["type"]=="frame" or v["name"] in("link underline","hotspot") or v.get("componentId"): items.append(it)
            inv["boards"].append({"page":pname,"id":b,"name":bo["name"],"w":bo["width"],"h":round(bo["height"],1),"items":items})
    return inv
def parse(name):
    m=re.match(r"Global Notes: (.*) — (\d+) — (light|dark)(?: — (\w+))?$",name)
    return (m.group(1),int(m.group(2)),m.group(3),m.group(4) or "en") if m else None
def run(inv,copy):
    res=[]; boards=inv["boards"]
    def check(cid,desc,fails,scope):
        res.append({"id":cid,"check":desc,"result":"pass" if not fails else "fail","scope":scope,"failures":fails[:20]})
    lst=[b for b in boards if b["page"].startswith("17") and parse(b["name"])]
    proto=[b for b in boards if b["page"].startswith("12")]
    # C1 coverage
    have={parse(b["name"]) for b in lst}
    want={(s,w,t,"en") for s in STATES for w in(375,768,1280,1536) for t in("light","dark")}|{("signed out",w,"light",l) for l in LANGS for w in(375,1280)}|{("signed out",w,"dark","ja") for w in(375,1280)}
    check("C1","Every state at 375, 768, 1280 and 1536 px in both themes, and the signed-out list in five languages",[str(x) for x in sorted(want-have)]+["unexpected "+str(x) for x in sorted(have-want)],f"{len(lst)} boards")
    vis=lambda b:[i for i in b["items"] if not i.get("hidden")]
    texts=lambda b:[i["text"] for i in vis(b) if i["type"]=="text"]
    f2=[];f3=[];f4=[];f5=[];f6=[];f7=[];f8=[];f9=[];f10=[];f11=[];f12=[];f13=[];f14=[]
    for b in lst:
        st,w,th,lg=parse(b["name"]); rd=READER[st]; T=texts(b); n=b["name"]; L=copy.get(lg,{})
        so=L.get("so",SO); si=L.get("si",SI)
        # C2 reader sentence
        if rd=="out":
            if T.count(so)!=1 or si in T or L.get("signin","Sign in") not in T: f2.append(n)
        else:
            if T.count(si)!=1 or so in T: f2.append(n)
        # C3 count line
        cnt=[t for t in T if re.search(r"Showing|\d+ of|件|von|kati ya|trên|共",t)]
        if st in("loading","none yet","could not load"):
            if cnt: f3.append(n+": "+cnt[0])
        elif lg=="en":
            tot="1,284" if st=="long content" else TOTAL[rd]
            if not cnt or any(c!=f"Showing 10 of {tot}" for c in cnt): f3.append(n+": "+str(cnt))
        # C4 ten cards
        cards=[i for i in vis(b) if i["type"]=="frame" and i["name"]=="card" and i["top"]]
        if st in("loading","none yet","could not load"):
            if cards: f4.append(n)
        elif len(cards)!=10: f4.append(f"{n}: {len(cards)} cards")
        # C5 restricted notes and badges
        dt=DELEG_TITLES&set(T); mt=MINE_TITLES&set(T)
        badge_d=sum(1 for t in T if t==L.get("deleg","Delegators only")); badge_m=sum(1 for t in T if t==L.get("only","Only you"))
        if rd in("out","in") and (dt or mt or badge_d or badge_m): f5.append(n)
        if rd=="deleg" and (mt or badge_m or (st=="delegator" and (len(dt)!=2 or badge_d!=2))): f5.append(n)
        if rd=="owner" and st=="owner" and (len(dt)!=2 or len(mt)!=1 or badge_d!=2 or badge_m!=1): f5.append(n)
        # C6 no owner controls on cards, no stray underline
        if {"Edit","Delete","Use as vote rationale"}&set(T): f6.append(n)
        it=b["items"]
        for i,x in enumerate(it):
            if x["name"]=="link underline" and not x.get("hidden"):
                prev=next((y for y in reversed(it[:i]) if y["type"]=="text" and y["parent"]==x["parent"]),None)
                if prev is None or prev.get("hidden"): f6.append(n+": underline without a visible link")
        # C7 no figures, panels or filters carried over
        if any(t in T for t in("Notes in numbers","About notes","Show")) or any("search" in i["name"].lower() or "filter" in i["name"].lower() for i in vis(b)): f7.append(n)
        # C8 Write a note: owner only, the shared Button
        wbtn=[i for i in vis(b) if i["type"]=="frame" and i["name"]=="Button" and i.get("component") and any(y.get("text")=="Write a note" and y["parent"]=="Button" for y in vis(b) if abs(y["y"]-i["y"])<i["h"])]
        has_w="Write a note" in T
        if (rd=="owner")!=has_w or (has_w and not wbtn): f8.append(n)
        # C9 one h1; breadcrumbs from 768 px
        h1=[i for i in vis(b) if i["type"]=="text" and i["name"].startswith("h1")]
        crumbs=[i for i in vis(b) if i["type"]=="text" and i["name"]=="breadcrumbs"]
        if len(h1)!=1 or (w>=768)!=(len(crumbs)==1): f9.append(f"{n}: h1 {len(h1)}, breadcrumbs {len(crumbs)}")
        # C10 header has no Notes, footer has Notes
        hdr=[i for i in vis(b) if i["parent"]=="Header" or i["name"]=="Header"]
        ft=[i for i in b["items"] if i["parent"]=="Footer"]
        if any(i.get("text")==L.get("notes","Notes") for i in hdr): f10.append(n+": header names Notes")
        if not any(i.get("text")==L.get("notes","Notes") for i in ft) and not any(i.get("text")==L.get("notes","Notes") and i["y"]>b["h"]-700 for i in vis(b)): f10.append(n+": footer without Notes")
        # C11/C12 order by date, equal rows at 1536
        dates=[i for i in vis(b) if i["type"]=="text" and i["parent"]=="card" and re.fullmatch(r"\d{1,2} \w+ 20\d\d|20\d\d.*|\d{1,2}\. \w+ 20\d\d|.*20\d\d",i.get("text","")) and i["name"]!="h3" and len(i.get("text",""))<40]
        order=sorted(dates,key=lambda i:(round(i["y"]/40),i["x"]))
        if lg=="en":
            days=[int(re.match(r"(\d+)",d["text"]).group(1)) for d in order]
            if days!=sorted(days,reverse=True): f11.append(n+": "+str(days))
        if w==1536 and cards:
            wr=[i for i in vis(b) if i["type"]=="frame" and i["name"].startswith("Global note") and i["top"]]
            rows=collections.defaultdict(list)
            for i in wr: rows[round(i["y"])].append(i)
            for y,r in rows.items():
                if len(r)!=2 or abs(r[0]["h"]-r[1]["h"])>0.6: f12.append(f"{n}: row at {y}: {[i['h'] for i in r]}")
        # C13 an author with no name is not shown by its ID twice
        names={i["name"].split()[-1]:i["text"] for i in vis(b) if i["type"]=="text" and re.fullmatch(r"author \d+",i["name"])}
        ids={i["name"].split()[-1]:i["text"].split(" · ")[0] for i in vis(b) if i["type"]=="text" and re.fullmatch(r"author id \d+",i["name"])}
        if any(names.get(k)==v for k,v in ids.items()): f13.append(n)
        # C14 authored titles are not translated
        titles={i["text"] for i in vis(b) if i["type"]=="text" and i["name"].startswith("h3 /")}
        if lg!="en" and not titles<= {"Budget priorities","Audit scope","Committee update","Open call notes","Treasury review","June voting summary","Next steps","Community feedback","My voting approach","Governance education"}: f14.append(n+": "+str(titles))
    check("C2","Reader sentence: signed out, the Notes tab's sentence with Sign in; signed in, the one rule-6 sentence; never both",f2,"all list boards")
    check("C3","Count line: Showing 10 of 20 / 20 / 22 / 23 by reader, 1,284 for long content; none while loading, empty or failed",f3,"English list boards")
    check("C4","Ten cards on every populated board, none on loading, empty and error boards",f4,"all list boards")
    check("C5","Restricted notes and badges only for the reader who may read them",f5,"all list boards")
    check("C6","No Edit, Use as vote rationale or Delete on a card, and no underline left from one",f6,"all list boards")
    check("C7","No Notes in numbers, About notes, Show chips, search or filter",f7,"all list boards")
    check("C8","Write a note only for the owner, drawn with the shared Button",f8,"all list boards")
    check("C9","One h1; breadcrumbs from 768 px, none at 375 px",f9,"all list boards")
    check("C10","No Notes item in the header; Notes in the footer",f10,"all list boards")
    check("C11","Cards newest first in reading order (row by row at 1536 px)",f11,"English list boards")
    check("C12","At 1536 px both cards of a row have the same height",f12,"1536 px boards")
    check("C13","A DRep with no name is not shown by its ID twice",f13,"all list boards")
    check("C14","Authored titles stay untranslated on the language boards",f14,"language boards")
    # C15-C17 prototype
    byname={b["name"]:b for b in proto}
    f15=[];f16=[];f17=[]
    for b in proto:
        for i in b["items"]:
            for l in i.get("links",[]):
                if l["action"]=="navigate" and l["to"] not in byname: f15.append(f"{b['name']}: {i['name']} -> {l['to']}")
                if l["action"]=="navigate" and l["to"] and str(l["to"]).startswith("Global Notes: ") and (i["parent"]=="Header" or i["y"]<72) : f16.append(f"{b['name']}: header item {i['name']} -> {l['to']}")
    home=byname.get("Home")
    if not home or not any(l["to"]=="Global Notes: signed out — 1280 — light" and i["y"]>home["h"]-700 for i in home["items"] for l in i.get("links",[])): f16.append("Home footer Notes does not open the global list")
    for b in proto:
        if b["name"].startswith("Global Notes / note /") and not any(l["action"]=="prev-screen" for i in b["items"] for l in i.get("links",[])): f17.append(b["name"]+": no Back")
        if parse(b["name"]) and parse(b["name"])[0] in ("signed out","signed in","delegator","owner"):
            reads=[l["to"] for i in b["items"] for l in i.get("links",[]) if str(l["to"]).startswith("Global Notes / note /")]
            auth=[l["to"] for i in b["items"] for l in i.get("links",[]) if str(l["to"]).startswith("Global Notes / author /")]
            older=[l["to"] for i in b["items"] for l in i.get("links",[]) if "loading older" in str(l["to"])]
            if len(set(reads))<10 or len(set(auth))<4 or not older: f17.append(f"{b['name']}: notes {len(set(reads))}, authors {len(set(auth))}, older {len(older)}")
    check("C15","Every prototype link lands on a board that exists",f15,f"{len(proto)} prototype boards")
    check("C16","The global list is reached from the footer, never from a header item",f16,"prototype boards")
    check("C17","Each list opens its ten notes, its four authors and its loading-older board; every note page has Back",f17,"prototype boards")
    return res
if __name__=="__main__":
    a=sys.argv[1:]
    if a and a[0]=="--from-pages":
        pages=[(("17" if "17" in p else "12"),json.load(open(p))["objects"]) for p in a[1:3]]; inv=inventory(pages); out=a[3] if len(a)>3 else None
        if out: json.dump(inv,open(out,"w"),ensure_ascii=False,separators=(",",":"))
    else: inv=json.load(open(a[0]))
    copy=inv.get("copy",{})
    res=run(inv,copy)
    for r in res: print(f"{r['id']} {r['result'].upper():4} {r['check']} [{r['scope']}]"+("" if r["result"]=="pass" else "\n      "+"\n      ".join(r["failures"][:8])))
    print("pass",sum(r["result"]=="pass" for r in res),"fail",sum(r["result"]=="fail" for r in res))
    sys.exit(1 if any(r["result"]=="fail" for r in res) else 0)
