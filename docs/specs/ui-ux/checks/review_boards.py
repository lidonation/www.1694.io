"""Structural and content checks for the reviewer's screens (#494, spec 18).

Reads a Penpot read-back of page '32 Review' of the file '1694.io — 32 Review (optimized)' (get-page objects, or
the compact inventory written by `inventory()`), and checks what the ticket's recommended tests and spec 18 can
decide from board data: every queue's states at 375 and 1280 px in both themes, the empty-reason boards, the
"What this writes" block on every decision, the not-found page, how the queues are reached, and every prototype
link. It does not judge visual quality, and it cannot establish working navigation, accessibility or parity.

Usage: python3 review_boards.py inventory.json
       python3 review_boards.py --from-page readback.json(.gz)
"""
import json,re,sys,gzip
R="00000000-0000-0000-0000-000000000000"
WIDTHS=(1280,375); THEMES=("light","dark")
# queue -> {required state: board family}
QUEUES={
 "Claims":{"list":"Review: Claims","loading":"Review: Claims, loading","empty":"Review: Claims, nothing waiting","could not load":"Review: Claims, could not load",
           "one open":"Review: Claims, one open","decided":"Review: Claims, approved","could not save":"Review: Claims, could not save","no reason":"Review: Claims, decline without a reason"},
 "Wallet links":{"list":"Review: Entity","loading":"Review: Entities, loading","empty":"Review: Entity, no link in force","could not load":"Review: Entities, could not load",
           "one open":"Review: Revoke a link","decided":"Review: Link revoked","could not save":"Review: Revoke a link, could not save","no reason":"Review: Revoke a link, no reason"}}
for q in ("Disputes","Changes waiting","Plutus scripts","Ties"):
    F="Review: "+q
    QUEUES[q]={"list":F,"loading":F+", loading","empty":F+", nothing waiting","could not load":F+", could not load","one open":F+", one open","decided":F+", decided","could not save":F+", could not save","no reason":F+", no reason given"}
OTHER=["Account menu: reviewer","Review: not on the list","Review: Claims, in review","Review: Claims, already managed","Review: Claims, email not confirmed",
       "Review: Remove a manager","Review: Remove a manager, no reason","Review: Manager removed","Review: Merge entries","Review: Merge entries, confirm","Review: Merge entries, merged",
       "Entity: signed in, someone else manages it","Claim: profile already managed","Entity: manager, someone asked to manage it too",
       "Entity: manager, a second manager approved","Entity: no longer a manager","Edit details: who manages this profile","Edit details: stop managing",
       "Review: Untie an action","Review: Untie an action, no reason","Review: Untie an action, could not save","Review: Action untied","Entity: manager, an action untied",
       "Review: Remove the last manager","Review: Remove the last manager, no reason","Review: Remove the last manager, could not save","Review: Last manager removed",
       "Edit details: who manages this profile, the last manager","Edit details: stop managing, the last manager","Entity: not claimed, links still in force",
       "Ask to tie an action","Ask to tie an action, not found","Ask to tie an action, could not send","Ask to tie an action, sent"]
REASON=["Review: Remove a manager, no reason","Review: Untie an action, no reason","Review: Remove the last manager, no reason"]
DECISIONS=[f for q in QUEUES.values() for k,f in q.items() if k in("one open","no reason","could not save")]+["Review: Claims, in review","Review: Claims, already managed","Review: Remove a manager","Review: Merge entries, confirm","Edit details: stop managing",
          "Review: Untie an action","Review: Untie an action, no reason","Review: Untie an action, could not save","Review: Remove the last manager","Review: Remove the last manager, no reason",
          "Review: Remove the last manager, could not save","Edit details: stop managing, the last manager",
          "Ask to tie an action","Ask to tie an action, not found","Ask to tie an action, could not send"]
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
            v=o[k]; it={"type":v["type"],"name":v["name"],"top":v["parentId"]==b,"parent":o[v["parentId"]]["name"] if v["parentId"]!=b else "",
                       "x":round(v["x"]-bo["x"],1),"y":round(v["y"]-bo["y"],1),"w":round(v["width"],1),"h":round(v["height"],1)}
            if v["type"]=="text": it["text"]=txt(v)
            links=[o[i["destination"]]["name"] if i.get("destination") in o else "MISSING:"+str(i.get("destination")) for i in v.get("interactions") or []]
            if links: it["links"]=links
            if v["type"]=="text" or links or v["name"] in("Header","Footer","scrim","modal") : items.append(it)
        inv["boards"].append({"id":b,"name":bo["name"],"w":bo["width"],"h":round(bo["height"],1),"items":items})
    return inv
def run(inv):
    res=[]; B={b["name"]:b for b in inv["boards"]}
    def check(cid,desc,fails,scope): res.append({"id":cid,"check":desc,"result":"pass" if not fails else "fail","scope":scope,"failures":fails[:20]})
    def variants(fam,ws=WIDTHS): return ["%s — %d — %s"%(fam,w,t) for w in ws for t in THEMES]
    f=[]
    for q,st in QUEUES.items():
        for s,fam in st.items():
            for n in variants(fam):
                if n not in B: f.append("%s: %s missing %s"%(q,s,n))
    check("R1","Every queue has boards for loading, empty, could not load, one item open, decided and could not save (and its list), at 375 and 1280 px, light and dark",f,"%d queues"%len(QUEUES))
    f=[]
    for fam in [st["no reason"] for st in QUEUES.values()]+REASON:
        for n in variants(fam):
            b=B.get(n)
            if not b: f.append(n+" missing"); continue
            t=" ".join(i.get("text","") for i in b["items"])
            if not re.search(r"Write (the|a|why|what)",t): f.append(n+": no message asking for the reason")
    check("R2","A decline, refusal, closing, revocation, untie or removal cannot be sent without a reason: the empty-reason board exists and says what to write",f,"%d families x 4"%(len(QUEUES)+len(REASON)))
    f=[]
    for fam in DECISIONS:
        for n in variants(fam):
            b=B.get(n)
            if not b: f.append(n+" missing"); continue
            t=[i.get("text","") for i in b["items"]]
            if "What this writes" not in t or "In the public Record" not in t or not any(s.endswith(" is told") or s=="You are told" for s in t): f.append(n)
    check("R3","Every decision shows what it adds to the public Record and the words the person is told",f,"%d families"%len(DECISIONS))
    f=[]
    for n in variants("Review: not on the list"):
        b=B.get(n); t=[i.get("text","") for i in b["items"]] if b else []
        if not b or "Page not found" not in t or "Error 404" not in t: f.append(n)
    check("R4","An account not on the list gets the site's not-found page",f,"4 boards")
    f=[]
    for b in inv["boards"]:
        for i in b["items"]:
            if i["parent"] in("Header","Footer") or i["name"] in("Header","Footer"):
                for d in i.get("links",[]):
                    if d.startswith("Review"): f.append("%s: %s → %s"%(b["name"],i["name"],d))
    check("R5","The queues are not reached from the header or the footer",f,"%d boards"%len(B))
    f=[]
    for fam in OTHER:
        ws=(375,) if fam=="Review: choose a queue" else WIDTHS
        for n in variants(fam,ws):
            if n not in B: f.append(n+" missing")
    check("R6","The access, merge and manager boards exist at 375 and 1280 px, light and dark",f,"%d families"%len(OTHER))
    f=[]
    for b in inv["boards"]:
        for i in b["items"]:
            for d in i.get("links",[]):
                if d.startswith("MISSING") or d not in B: f.append("%s: %s"%(b["name"],d))
    check("R7","Every prototype link lands on a board of the page",f,"%d links"%sum(len(i.get("links",[])) for b in inv["boards"] for i in b["items"]))
    f=[b["name"] for b in inv["boards"] if not any(i.get("text","").startswith("Design note, not part of the page") for i in b["items"])]
    check("R8","Every board carries its design note",f,"%d boards"%len(B))
    f=[]
    for b in inv["boards"]:
        if not b["name"].startswith("Reference"):
            for i in b["items"]:
                if i.get("text") and re.search(r"\b(verified|Verified)\b",i["text"]): f.append(b["name"])
    check("R9","The word “verified” is used nowhere (spec 17, decision 4)",f,"%d boards"%len(B))
    f=[]
    for n in variants("Entity: not claimed, links still in force"):
        b=B.get(n); t=[i.get("text","") for i in b["items"]] if b else []
        if not b or "Not claimed" not in t or "Claim this profile" not in t or not any(s.startswith("stake1") for s in t): f.append(n)
    for n in variants("Review: Last manager removed"):
        b=B.get(n); t=[i.get("text","") for i in b["items"]] if b else []
        if not b or "Managers (0)" not in t or "Not claimed" not in t or "Wallet links in force (2)" not in t: f.append(n)
    for n in variants("Review: Action untied"):
        b=B.get(n); t=[i.get("text","") for i in b["items"]] if b else []
        if not b or "Governance actions tied (2)" not in t or "Untied" not in t: f.append(n)
    check("R10","When the last manager goes the profile reads Not claimed, offers Claim this profile and keeps its links; an untied action leaves the list and is kept under Untied",f,"12 boards")
    return res
if __name__=="__main__":
    a=sys.argv[1:]
    if a and a[0]=="--from-page":
        op=gzip.open if a[1].endswith(".gz") else open; d=json.load(op(a[1],"rt")); inv=inventory(d.get("objects",d))
    else: inv=json.load(open(a[0]))
    res=run(inv); print(json.dumps(res,indent=1,ensure_ascii=False))
    print("%d of %d checks pass"%(sum(r["result"]=="pass" for r in res),len(res)),file=sys.stderr)
    sys.exit(0 if all(r["result"]=="pass" for r in res) else 1)
