"""Structural and content checks for records and matching (#571, spec 22).

Reads a Penpot read-back of page '35 Voting Center: records and matching' of the file '1694.io — 35 Voting Center: records
and matching' (get-page objects, or the compact inventory written by `inventory()`), and checks what the ticket's "done when"
and recommended tests can decide from board data: every screen's default, loading, empty, error and refusal boards at 375,
768, 1280 and 1536 px in both themes; the default of each screen in the five other languages at 375 and 1280 px; the Match
column at every width, as a row of each card below 768 px; the cell's figure and count, "too few" below 5 shared actions,
and the order of a Match sort in both directions; no column and the one-line prompt for anyone not eligible; the record's
alignment with "did not vote" as its own figure; the match panel ordered by agreement with the current DRep marked and
Redelegate opening a review; the review's certificate, fee and what changes; the scorecard's three figures with their counts
and epoch; and every prototype link. It does not judge visual quality, and it cannot establish working navigation,
accessibility or parity.

Usage: python3 records_matching_boards.py inventory.json
       python3 records_matching_boards.py --from-page readback.json(.gz) [--write-inventory out.json]
"""
import json,re,sys,gzip
R="00000000-0000-0000-0000-000000000000"
WIDTHS=(375,768,1280,1536); THEMES=("light","dark"); LANGS=("de","ja","sw","vi","zh")
NA="not applicable"
SCREENS={
 "Record and alignment":{"default":"Record","loading":"Record: loading","empty":"Record: no answers yet","error":"Record: could not load","refusal":"Record: no DRep delegation"},
 "DRep match panel":{"default":"Record","loading":"Match: loading","empty":"Match: too few shared actions","error":"Match: could not load","refusal":"Record: not signed in"},
 "Redelegate review":{"default":"Redelegate: review","loading":"Redelegate: preparing","empty":(NA,"a review always has exactly one DRep to move to"),"error":"Redelegate: not accepted by the network","refusal":"Redelegate: DRep retired"},
 "Directory Match column":{"default":"Directory: Match column","loading":"Directory: Match loading","empty":"Directory: too few shared actions everywhere","error":"Directory: Match could not load","refusal":"Directory: not signed in"},
 "Profile scorecard":{"default":"Profile: scorecard","loading":"Profile: scorecard loading","empty":"Profile: scorecard, no delegator signals yet","error":"Profile: scorecard could not load","refusal":"Profile: automatic option, no scorecard"}}
LOCALE_FAMS=["Record","Redelegate: review","Directory: Match column","Profile: scorecard"]
OTHER=["Record: after changing DRep","Redelegate: waiting for the wallet","Redelegate: submitted","Redelegate: confirmed","Redelegate: declined in the wallet",
       "Voting Center: live actions, with the record tab","Directory: sorted by Match, best first","Directory: sorted by Match, lowest first","Directory: sort open, with Match","Directory: signed in, no signals yet"]
ELIGIBLE=["Directory: Match column","Directory: sorted by Match, best first","Directory: sorted by Match, lowest first","Directory: sort open, with Match","Directory: Match loading","Directory: Match could not load","Directory: too few shared actions everywhere"]
NOT_ELIGIBLE={"Directory: not signed in":"Sign in and signal on actions to see how each DRep matches you.",
              "Directory: signed in, no signals yet":"Signal on actions in the Voting Center to see how each DRep matches you."}
PCT=re.compile(r"^\d{1,3}%$"); COUNT=re.compile(r"^\d+ of \d+$"); FEW=re.compile(r"^\d+ shared, too few$")
def txt(v):
    out=[]
    def w(n):
        if isinstance(n,dict):
            if isinstance(n.get("text"),str): out.append(n["text"])
            for c in n.get("children",[]) or []: w(c)
    w(v.get("content") or {}); return "".join(out)
def inventory(o):
    inv={"boards":[]}
    for b in o[R]["shapes"]:
        bo=o[b]; items=[]; stack=[b]; seen=[]
        while stack:
            k=stack.pop(); seen.append(k); stack+=list(reversed(o[k].get("shapes") or []))
        for k in seen[1:]:
            v=o[k]; it={"type":v["type"],"name":v["name"],"x":round(v["x"]-bo["x"]),"y":round(v["y"]-bo["y"])}
            if v["type"]=="text": it["text"]=txt(v)
            links=[o[i["destination"]]["name"] if i.get("destination") in o else "MISSING:"+str(i.get("destination")) for i in v.get("interactions") or []]
            if links: it["links"]=links
            if v["type"]=="text" or links or v["name"] in("Header","Footer","scrim","modal","table","card","badge / your DRep"): items.append(it)
        inv["boards"].append({"id":b,"name":bo["name"],"x":bo["x"],"y":bo["y"],"w":bo["width"],"h":round(bo["height"],1),"items":items})
    return inv
def families():
    f=[]
    for st in SCREENS.values(): f+=[v for v in st.values() if isinstance(v,str)]
    return list(dict.fromkeys(f+OTHER))
def run(inv):
    res=[]; B={b["name"]:b for b in inv["boards"]}
    T=lambda b: [i.get("text","") for i in b["items"]]
    def check(cid,desc,fails,scope,na=None): res.append({"id":cid,"check":desc,"result":"pass" if not fails else "fail","scope":scope,"failures":fails[:20],**({"not_applicable":na} if na else {})})
    def variants(fam): return ["%s — %d — %s"%(fam,w,t) for w in WIDTHS for t in THEMES]
    def lacks(b,words): t=T(b); j=" ".join(t); return [w for w in words if w not in t and w not in j]
    def words(fams,wl,tag):
        f=[]
        for fam in fams:
            for n in variants(fam):
                b=B.get(n)
                if not b: f.append("%s: missing %s"%(tag,n)); continue
                m=lacks(b,wl)
                if m: f.append("%s: %s lacks %r"%(tag,n,m[0]))
        return f
    def dialog(b):
        it=b["items"]; sc=[k for k,i in enumerate(it) if i["name"]=="scrim"]
        return it[sc[0]+1:] if sc else it
    f=[]; na=[]
    for s,st in SCREENS.items():
        for k,fam in st.items():
            if not isinstance(fam,str): na.append("%s, %s: %s"%(s,k,fam[1])); continue
            f+=["%s, %s: missing %s"%(s,k,n) for n in variants(fam) if n not in B]
    check("M1","Every screen has its default, loading, empty, error and refusal boards at 375, 768, 1280 and 1536 px, light and dark",f,"%d screens x 5 states x 8"%len(SCREENS),na)
    f=[]
    for fam in families(): f+=["missing "+n for n in variants(fam) if n not in B]
    check("M2","Every board family of the spec is drawn at all four widths in both themes",f,"%d families"%len(families()))
    f=[]
    for fam in LOCALE_FAMS:
        en=B.get("%s — 1280 — light"%fam)
        for lg in LANGS:
            for w in (375,1280):
                n="%s · %s — %d — light"%(fam,lg,w); b=B.get(n)
                if not b: f.append("missing "+n); continue
                if en and w==1280:
                    same=[t for t in set(T(b))&set(T(en)) if len(t)>30 and not t.startswith(("Design note","Cardano Voltaire","stake1","drep1","An independent public record"))]
                    if len(same)>3: f.append("%s: %d strings left in English, e.g. %r"%(n,len(same),same[0][:50]))
    check("M3","The default of each screen is drawn in German, Japanese, Swahili, Vietnamese and Chinese at 375 and 1280 px, and its words are translated",f,"%d screens x 5 languages x 2"%len(LOCALE_FAMS))
    f=[]
    for fam in ELIGIBLE:
        for n in variants(fam):
            b=B.get(n)
            if not b: f.append("missing "+n); continue
            ms=[i for i in b["items"] if i.get("text")=="Match"]; cards=[i for i in b["items"] if i["name"]=="card" and i["type"]=="rect" and i["x"]==16]
            if b["w"]>=768 and len(ms)!=1: f.append("%s: %d Match headings"%(n,len(ms)))
            if b["w"]<768 and (len(cards)<2 or len(ms)!=len(cards)): f.append("%s: %d cards, %d Match rows"%(n,len(cards),len(ms)))
    check("M4","The Match column is on the directory at 768, 1280 and 1536 px, and below 768 px every card has its Match row",f,"%d families x 8"%len(ELIGIBLE))
    def cells(b):
        """the texts in the Match column (or the Match rows of the cards), top to bottom"""
        out=[]
        for i in b["items"]:
            s=i.get("text",""); edge=b["w"]-200 if b["w"]>=768 else 150
            if i["x"]>=edge and i["y"]>700 and (PCT.match(s) or FEW.match(s) or COUNT.match(s) or s=="—"): out.append((i["y"],s))
        return [s for _,s in sorted(out)]
    f=[]
    for fam,need in (("Directory: Match column",("pct","count","few","dash")),("Directory: too few shared actions everywhere",("few",))):
        for n in variants(fam):
            b=B.get(n)
            if not b: continue
            t=cells(b); have={"pct":any(PCT.match(s) for s in t),"count":any(COUNT.match(s) for s in t),"few":any(FEW.match(s) for s in t),"dash":"—" in t}
            f+=["%s: no %s cell"%(n,k) for k in need if not have[k]]
            if fam.startswith("Directory: too few") and any(PCT.match(s) for s in t): f.append(n+": shows a percentage with too few shared actions")
    check("M5","A Match cell reads the agreement and its count (86%, 12 of 14), \"N shared, too few\" below 5 shared actions, and a dash for an automatic option",f,"2 families x 8")
    f=[]
    def order(b): return [s for s in cells(b) if PCT.match(s) or FEW.match(s)]
    for fam,desc in (("Directory: sorted by Match, best first",True),("Directory: sorted by Match, lowest first",False)):
        for n in variants(fam):
            b=B.get(n)
            if not b: continue
            c=order(b); p=[int(s[:-1]) for s in c if PCT.match(s)]; k=[j for j,s in enumerate(c) if FEW.match(s)]
            if not p or not k: f.append(n+": no scored and too-few cells"); continue
            if p!=sorted(p,reverse=desc): f.append("%s: scored DReps out of order %s"%(n,p))
            if min(k)<len(p): f.append(n+": a too-few DRep sorts among scored ones")
    for n in variants("Directory: sort open, with Match"):
        b=B.get(n)
        if b: f+=["%s lacks %r"%(n,w) for w in lacks(b,["Match with me, best first","Match with me, lowest first","Votes, fewest first"])]
    check("M6","Sorting by Match works in both directions, DReps below 5 shared actions sort after every scored one, and the sort menu offers it",f,"3 families x 8")
    f=[]
    for fam,line in NOT_ELIGIBLE.items():
        for n in variants(fam):
            b=B.get(n)
            if not b: f.append("missing "+n); continue
            t=T(b)
            if "Match" in t: f.append(n+": shows a Match column")
            if line not in t: f.append(n+": lacks the one-line prompt")
    check("M7","Anyone not eligible sees no Match column and one line above the table",f,"%d families x 8"%len(NOT_ELIGIBLE))
    f=words(["Record"],["Alignment with Kijani Governance","12 of 14 actions where you answered and they voted","Kijani Governance did not vote","Abstain counts as an answer","Read the rationale on IPFS","DRep did not vote","Did not match","Matched"],"record")
    f+=words(["Record: after changing DRep"],["Alignment with Amani Collective","Earlier: Kijani Governance, epochs 598 to 609","With Kijani Governance · epochs 598 to 609"],"changed")
    check("M8","The record shows each answer against the DRep's vote and rationale, alignment with its count, and \"did not vote\" as its own figure, per DRep when the delegator changed",f,"2 families x 8")
    f=words(["Record"],["DReps who vote like you","Shown from 5 shared actions, ordered by agreement only","Your DRep","Compare every DRep in the directory"],"panel")
    for n in variants("Record"):
        b=B.get(n)
        if not b: continue
        ps=[int(m.group(1)) for i in b["items"] for m in [re.match(r"^(\d+)%, \d+ of \d+ shared actions$",i.get("text",""))] if m]
        if not ps or ps!=sorted(ps,reverse=True): f.append("%s: matches not ordered by agreement %s"%(n,ps))
        rl=[i for i in b["items"] if any(l.startswith("Redelegate: review") for l in i.get("links",[]))]
        wl=[i for i in b["items"] if any(l.startswith("Redelegate: waiting") for l in i.get("links",[]))]
        if not rl or wl: f.append(n+": Redelegate does not open the review first")
    check("M9","The match panel ranks DReps by agreement only, marks the current DRep, and Redelegate opens a review, never the wallet",f,"Record x 8")
    f=words(["Redelegate: review"],["One vote delegation certificate","network fee about ₳ 0.18","What changes","Your answers keep counting","Continue in wallet","Cancel"],"review")
    for n in variants("Redelegate: DRep retired"):
        b=B.get(n)
        if b and "Continue in wallet" in [i.get("text") for i in dialog(b)]: f.append(n+": a retired DRep offers the wallet")
    check("M10","The redelegate review shows the certificate, the fee and what changes for votes, answers and notes before anything is signed",f,"2 families x 8")
    f=words(["Profile: scorecard"],["Scorecard","Participation","Rationale","Alignment with their delegators","Voted on 41 of 46 governance actions","with 31 of 41 votes","on 23 of 28 actions","up to the end of epoch 612","end-epoch snapshot"],"scorecard")
    f+=words(["Profile: scorecard, no delegator signals yet"],["No delegator signals yet"],"empty")+words(["Profile: automatic option, no scorecard"],["is an automatic option, not a person"],"auto")
    check("M11","The scorecard shows participation, rationale rate and alignment with the DRep's own delegators, each with its count and the snapshot epoch",f,"3 families x 8")
    f=[]; nl=0
    for b in inv["boards"]:
        for i in b["items"]:
            for l in i.get("links",[]):
                nl+=1
                if l.startswith("MISSING") or l not in B: f.append("%s → %s"%(b["name"],l))
    check("M12","Every prototype link opens a board on the page",f,"%d links"%nl)
    f=[b["name"] for b in inv["boards"] if not any(i["name"]=="Header" for i in b["items"]) or not any(i.get("text","").startswith("Design note, not part of the page") for i in b["items"])]
    check("M13","Every board has the site header and a design note that says what on it is sample data",f,"%d boards"%len(inv["boards"]))
    return res
if __name__=="__main__":
    a=sys.argv[1:]
    if a and a[0]=="--from-page":
        op=gzip.open if a[1].endswith(".gz") else open; d=json.load(op(a[1],"rt")); inv=inventory(d.get("objects",d))
        if "--write-inventory" in a: json.dump(inv,open(a[a.index("--write-inventory")+1],"w"),ensure_ascii=False)
    else: inv=json.load(open(a[0]))
    res=run(inv); print(json.dumps({"boards":len(inv["boards"]),"checks":res},ensure_ascii=False,indent=1))
    sys.exit(0 if all(r["result"]=="pass" for r in res) else 1)
