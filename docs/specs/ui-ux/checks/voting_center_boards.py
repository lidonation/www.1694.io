"""Structural and content checks for the DRep side of the Voting Center (#569, spec 20).

Reads a Penpot read-back of page '33 Voting Center' of the file '1694.io — 33 Voting Center' (get-page objects, or the
compact inventory written by `inventory()`), and checks what the ticket's "done when" and recommended tests can decide
from board data: every screen's default, loading, empty, error and refusal boards at 375, 768, 1280 and 1536 px in both
themes; the default of each screen in the five other languages at 375 and 1280 px; one board for every outcome of the
vote dialog with the words of the existing transaction catalog; the worked examples of the confidence label and the
three flags; the 16,384-byte split with three votes in the second transaction; the stake-weighting label; and every
prototype link. It does not judge visual quality, and it cannot establish working navigation, accessibility or parity.

Usage: python3 voting_center_boards.py inventory.json
       python3 voting_center_boards.py --from-page readback.json(.gz) [--write-inventory out.json]
"""
import json,re,sys,gzip
R="00000000-0000-0000-0000-000000000000"
WIDTHS=(375,768,1280,1536); THEMES=("light","dark"); LANGS=("de","ja","sw","vi","zh")
NA="not applicable"
# screen -> state -> board family (or a reason it does not apply)
SCREENS={
 "Queue":{"default":"Voting Center","loading":"Voting Center: loading","empty":"Voting Center: no live actions","error":"Voting Center: could not load","refusal":"Voting Center: not a DRep"},
 "Action review":{"default":"Action review","loading":"Action review: loading","empty":"Action review: no signals yet","error":"Action review: could not load","refusal":"Action review: action closed"},
 "Sentiment panel":{"default":"Action review","loading":"Action review: loading","empty":"Action review: no signals yet","error":"Action review: signals could not load","refusal":"Action review: notes locked"},
 "Rationale":{"default":"Rationale: written","loading":"Rationale: loading","empty":"Rationale: empty draft","error":"Rationale: could not publish","refusal":"Rationale: action closed"},
 "Vote":{"default":"Vote: review","loading":"Vote: preparing","empty":(NA,"the dialog always opens on one action with a choice"),"error":"Vote: not accepted by the network","refusal":"Vote: declined in the wallet"},
 "Batch":{"default":"Batch: review, two transactions","loading":"Batch: preparing","empty":"Batch: nothing ready","error":"Batch: not accepted by the network","refusal":"Batch: second transaction declined"},
 "Reply":{"default":"Reply: write","loading":"Reply: posting","empty":"Reply: empty","error":"Reply: could not post","refusal":"Reply: too long"},
 "Note key":{"default":"Note key: set up","loading":"Note key: waiting for the wallet","empty":(NA,"the dialog has no list or data to be empty"),"error":"Note key: could not publish","refusal":"Note key: declined in the wallet"}}
LOCALE_FAMS=["Voting Center","Action review","Note key: set up","Rationale: written","Vote: review","Batch: review, two transactions","Reply: write"]
# vote dialog: outcome of the shared transaction handler -> (board family, words that must be on it)
VOTE_STATES={
 "review":("Vote: review",["Review your vote","Sign and submit"]),
 "preparing":("Vote: preparing",["Preparing the transaction…"]),
 "waiting for signing":("Vote: waiting for the wallet",["Waiting for signing…"]),
 "declined":("Vote: declined in the wallet",["You declined in your wallet","Nothing was sent."]),
 "failed":("Vote: could not be signed",["Reason given","Nothing was sent."]),
 "rejected":("Vote: not accepted by the network",["Reason given","Try again"]),
 "submitted":("Vote: submitted",["Transaction progress","Signed in your wallet","Sent to the network","Waiting for confirmation","This usually takes under a minute. You can close this window; we will tell you when it is confirmed."]),
 "timed out":("Vote: not confirmed in time",["We have not seen this transaction confirmed yet","It may still go through. Check it before trying again, so that you do not send it twice.","Check again"]),
 "confirmed":("Vote: confirmed",["Your vote is confirmed","Confirmed on mainnet","View transaction"]),
 "action closed":("Vote: action closed",["This action closed while you were reviewing","Nothing was sent."]),
 "not the DRep key":("Vote: not the DRep key",["This wallet is not signed in with your DRep key","Nothing was sent."]),
 "pays the fee":("Vote: I pay the fee, with a donation",["I pay the fee","Add a donation to 1694.io","₳ 2 or more."]),
 "sponsored used up":("Vote: sponsored transactions used up",["You have used the 10 transactions 1694.io pays for each wallet."]),
 "sponsor unavailable":("Vote: 1694.io cannot pay now",["1694.io cannot pay this fee right now"])}
# worked examples of the confidence label and the flags (spec 20, section 7): family -> words
EXAMPLES={
 "Action review":["96 of 412 delegators signalled (23.3%)","Medium confidence","Large holders and headcount disagree","Yes leads by headcount (61.5%). No leads by stake (61.0%)."],
 "Action review: too close to call":["37 of 412 delegators signalled (9.0%)","Low confidence","Too close to call","Yes leads No by 2.7 points by headcount."],
 "Action review: voted, differs from delegators":["171 of 412 delegators signalled (41.5%)","High confidence","Your vote differs from your delegators","You voted No. Yes leads by headcount (69.0%) and by stake (66.0%)."]}
OTHER=["Account menu: DRep","Action review: note key set up","Action review: notes filtered by a word","Action review: no note matches","Action review: reply posted",
       "Note key: wallet cannot sign","Rationale: nothing written","Rationale: too long","Rationale: review","Rationale: publishing","Rationale: published",
       "Batch: choose actions","Batch: choose actions, more than one transaction","Batch: loading","Batch: review, one transaction","Batch: two transactions, signing the second","Batch: all confirmed"]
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
            v=o[k]; it={"type":v["type"],"name":v["name"]}
            if v["type"]=="text": it["text"]=txt(v)
            links=[o[i["destination"]]["name"] if i.get("destination") in o else "MISSING:"+str(i.get("destination")) for i in v.get("interactions") or []]
            if links: it["links"]=links
            if v["type"]=="text" or links or v["name"] in("Header","Footer","scrim","modal"): items.append(it)
        inv["boards"].append({"id":b,"name":bo["name"],"w":bo["width"],"h":round(bo["height"],1),"items":items})
    return inv
def families(): 
    f=[]
    for st in SCREENS.values(): f+=[v for v in st.values() if isinstance(v,str)]
    f+=[v[0] for v in VOTE_STATES.values()]+list(EXAMPLES)+OTHER
    return list(dict.fromkeys(f))
def run(inv):
    res=[]; B={b["name"]:b for b in inv["boards"]}
    T=lambda b: [i.get("text","") for i in b["items"]]
    def check(cid,desc,fails,scope,na=None): res.append({"id":cid,"check":desc,"result":"pass" if not fails else "fail","scope":scope,"failures":fails[:20],**({"not_applicable":na} if na else {})})
    def variants(fam): return ["%s — %d — %s"%(fam,w,t) for w in WIDTHS for t in THEMES]
    def has(b,words): t=T(b); j=" ".join(t); return [w for w in words if w not in t and w not in j]
    f=[]; na=[]
    for s,st in SCREENS.items():
        for k,fam in st.items():
            if not isinstance(fam,str): na.append("%s, %s: %s"%(s,k,fam[1])); continue
            f+=["%s, %s: missing %s"%(s,k,n) for n in variants(fam) if n not in B]
    check("V1","Every screen has its default, loading, empty, error and refusal boards at 375, 768, 1280 and 1536 px, light and dark",f,"%d screens x 5 states x 8"%len(SCREENS),na)
    f=[]
    for fam in families(): f+=["missing "+n for n in variants(fam) if n not in B]
    check("V2","Every board family of the spec is drawn at all four widths in both themes",f,"%d families"%len(families()))
    f=[]
    for fam in LOCALE_FAMS:
        for lg in LANGS:
            for w in (375,1280):
                n="%s · %s — %d — light"%(fam,lg,w); b=B.get(n)
                if not b: f.append("missing "+n); continue
                en=B.get("%s — %d — light"%(fam,w))
                if en:
                    same=[t for t in T(b) if len(t)>24 and t in T(en) and not t.startswith(("Design note","Cardano Voltaire","An independent")) and re.search(r"[a-z]{4} [a-z]{4}",t) and not re.match(r"^[\w.:/…#-]+$",t)]
                    if len(same)>3: f.append("%s: %d strings left in English, e.g. %r"%(n,len(same),same[0][:50]))
    check("V3","The default of each screen is drawn in German, Japanese, Swahili, Vietnamese and Chinese at 375 and 1280 px, and its words are translated",f,"%d screens x 5 languages x 2"%len(LOCALE_FAMS))
    f=[]
    for k,(fam,words) in VOTE_STATES.items():
        for n in variants(fam):
            b=B.get(n)
            if not b: f.append("%s: missing %s"%(k,n)); continue
            m=has(b,words)
            if m: f.append("%s: %s lacks %r"%(k,n,m[0]))
    check("V4","The vote dialog has one board for every state and outcome, with the words of the existing transaction catalog",f,"%d states x 8"%len(VOTE_STATES))
    f=[]
    for fam,words in EXAMPLES.items():
        for n in variants(fam):
            b=B.get(n)
            if not b: f.append("missing "+n); continue
            m=has(b,words)
            if m: f.append("%s lacks %r"%(n,m[0]))
    for n in variants("Action review: no signals yet"):
        b=B.get(n)
        if b and any(re.search(r"(Low|Medium|High) confidence$",t) or t in("Too close to call","Large holders and headcount disagree","Your vote differs from your delegators") for t in T(b)): f.append(n+": shows a confidence label or a flag with no signal")
    check("V5","Each confidence level and each of the three flags has a worked example with its numbers; with no signal there is no label and no flag",f,"3 examples x 8 + the empty state")
    f=[]
    for n in variants("Batch: review, two transactions"):
        b=B.get(n)
        if not b: f.append("missing "+n); continue
        m=has(b,["Transaction 1 of 2 · 5 votes","Transaction 2 of 2 · 3 votes","16,384","You will sign twice."])
        if m: f.append("%s lacks %r"%(n,m[0]))
    check("V6","Batch voting shows the 16,384-byte split with three votes in the second transaction",f,"8 boards")
    f=[]; n_=0
    for b in inv["boards"]:
        if " · " in b["name"].split(" — ")[0] or any(i["name"]=="scrim" for i in b["items"]): continue  # a dialog board shows one cropped viewport of the page behind
        t=T(b)
        if any(x in("By stake",) or x.endswith(" stake") and x.startswith("₳") for x in t):
            n_+=1
            if not any(re.search(r"1694\.io weighting, stake at epoch \d+",x) for x in t): f.append(b["name"])
    check("V7","Wherever figures by stake are shown, they are labelled “1694.io weighting, stake at epoch N” and never as a result of the survey",f,"%d boards"%n_)
    f=[]
    for fam in ("Note key: set up","Note key: waiting for the wallet"):
        for n in variants(fam):
            b=B.get(n)
            if not b: f.append("missing "+n); continue
            m=has(b,["Sign this only on 1694.io","The message you will sign","It is a message, not a transaction."])
            if m: f.append("%s lacks %r"%(n,m[0]))
    for n in variants("Action review: notes locked"):
        b=B.get(n)
        if b and has(b,["7 notes are for you only, and locked","Set up note key"]): f.append(n+": no locked count or no way to set the key up")
    check("V8","The note-key set-up shows the message, says it is one signature and to sign it only on 1694.io; without the key, private notes show as locked with a count",f,"3 families x 8")
    f=[]; nl=0
    for b in inv["boards"]:
        for i in b["items"]:
            for d in i.get("links",[]):
                nl+=1
                if d.startswith("MISSING") or d not in B: f.append("%s → %s"%(b["name"],d))
    check("V9","Every prototype link opens a board that exists",f,"%d links"%nl)
    f=[b["name"] for b in inv["boards"] if not any(i["name"]=="Header" for i in b["items"]) or not any(i.get("text","").startswith("Design note, not part of the page") for i in b["items"])]
    check("V10","Every board has the site header and a design note that says what on it is sample data",f,"%d boards"%len(inv["boards"]))
    return res
if __name__=="__main__":
    a=sys.argv[1:]
    if a and a[0]=="--from-page":
        op=gzip.open if a[1].endswith(".gz") else open; d=json.load(op(a[1],"rt")); inv=inventory(d.get("objects",d))
        if "--write-inventory" in a: json.dump(inv,open(a[a.index("--write-inventory")+1],"w"),ensure_ascii=False)
    else: inv=json.load(open(a[0]))
    res=run(inv); print(json.dumps({"boards":len(inv["boards"]),"checks":res},ensure_ascii=False,indent=1))
    sys.exit(0 if all(r["result"]=="pass" for r in res) else 1)
