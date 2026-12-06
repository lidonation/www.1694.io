"""Structural and content checks for the delegator's side of the Voting Center (#570, spec 21).

Reads a Penpot read-back of page '34 Voting Center: delegators' of the file '1694.io — 34 Voting Center: delegators'
(get-page objects, or the compact inventory written by `inventory()`), and checks what the ticket's "done when" and
recommended tests can decide from board data: every screen's default, loading, empty, error and refusal boards at 375,
768, 1280 and 1536 px in both themes; the default of each screen in the five other languages at 375 and 1280 px; one
board for every step and outcome of signing; each refusal with its own cause and no sign button; the 10th sponsored and
the 11th paying transaction side by side; the donation at 2 ada, at more, and under 2; the public-forever warning; the
note's limit and who can read it; no anonymous option; the note key; the resend after redelegating; and every prototype
link. It does not judge visual quality, and it cannot establish working navigation, accessibility or parity.

Usage: python3 delegator_signal_boards.py inventory.json
       python3 delegator_signal_boards.py --from-page readback.json(.gz) [--write-inventory out.json]
"""
import json,sys,gzip
R="00000000-0000-0000-0000-000000000000"
WIDTHS=(375,768,1280,1536); THEMES=("light","dark"); LANGS=("de","ja","sw","vi","zh")
NA="not applicable"
DREP="Kijani Governance"
SCREENS={
 "Live actions":{"default":"Signal","loading":"Signal: loading","empty":"Signal: no live actions","error":"Signal: could not load","refusal":"Signal: no DRep delegation"},
 "Choosing and changing":{"default":"Signal","loading":"Signal: loading","empty":"Signal: nothing chosen","error":"Signal: could not load","refusal":"Signal: delegated to an automatic option"},
 "Note":{"default":"Signal: writing a note","loading":(NA,"the note is written and kept on the device; nothing is fetched while writing it"),"empty":"Signal: writing a note, empty","error":"Signal: note too long","refusal":"Signal: DRep has no note key"},
 "Public-forever warning":{"default":"Signal: public-forever warning","loading":(NA,"a fixed statement; it fetches nothing"),"empty":(NA,"a fixed statement; it has no list"),"error":(NA,"a fixed statement; nothing in it can fail"),"refusal":(NA,"it refuses nothing: Go back is the way out, and the review still says the answers are public")},
 "Review and fee":{"default":"Signal: review","loading":"Signal: preparing","empty":"Signal: nothing chosen","error":"Signal: donation under ₳ 2","refusal":"Signal: survey closed while reviewing"},
 "Signing":{"default":"Signal: confirmed","loading":"Signal: waiting for the wallet","empty":(NA,"there is always exactly one transaction being signed"),"error":"Signal: not accepted by the network","refusal":"Signal: wallet cannot sign with the stake key"},
 "Note key":{"default":"Note key (delegator): set up","loading":"Note key (delegator): waiting for the wallet","empty":(NA,"the dialog has no list or data to be empty"),"error":"Note key (delegator): wallet cannot sign a message","refusal":"Note key (delegator): declined in the wallet"},
 "Resend after redelegating":{"default":"Signal: notes to resend after redelegating","loading":"Resend: opening your notes","empty":(NA,"with no note sealed to the previous DRep there is no prompt at all"),"error":"Resend: could not open your notes","refusal":"Resend: new DRep has no note key"}}
LOCALE_FAMS=["Signal","Signal: writing a note","Signal: public-forever warning","Signal: review","Signal: confirmed","Note key (delegator): set up","Signal: notes to resend after redelegating"]
SIGN_STATES={
 "review":("Signal: review",["Review and sign","Sign and submit","3 answers · 1 transaction"]),
 "preparing":("Signal: preparing",["Preparing the transaction…"]),
 "waiting for signing":("Signal: waiting for the wallet",["Waiting for signing…"]),
 "declined":("Signal: declined in the wallet",["You declined in your wallet","Nothing was sent. Your answers and notes are kept."]),
 "failed":("Signal: could not be signed",["Reason given","Nothing was sent."]),
 "rejected":("Signal: not accepted by the network",["Reason given","Try again"]),
 "submitted":("Signal: submitted",["Transaction progress","Signed in your wallet","Sent to the network","Waiting for confirmation"]),
 "timed out":("Signal: not confirmed in time",["We have not seen this transaction confirmed yet","Check again"]),
 "confirmed":("Signal: confirmed",["Your 3 answers are on chain","View transaction"]),
 "sent, not counted":("Signal: answers sent, not counted yet",["3 answers sent","Sent, not counted yet"]),
 "counted":("Signal: answers counted",["3 answers counted","Counted"]),
 "sponsor unavailable":("Signal: 1694.io cannot pay now",["1694.io cannot pay this fee right now"])}
REFUSALS={  # family -> words naming its own cause
 "Signal: not signed in":["Sign in to signal on governance actions","Connect wallet"],
 "Signal: no DRep delegation":["Your wallet is not delegated to a DRep","Find a DRep"],
 "Signal: delegated to an automatic option":["You delegate to Always Abstain","Always Abstain and Always No Confidence are automatic options"],
 "Signal: DRep retired":["has retired","A retired DRep no longer votes"],
 "Signal: survey closed while reviewing":["1 answer can no longer be sent","closed at the end of epoch 612"],
 "Signal: wallet cannot sign with the stake key":["This wallet cannot sign with your stake key","Nothing was sent."]}
OTHER=["Account menu: delegator","Signal: changing an answer","Signal: note for your DRep only","Signal: review, sponsored transaction 10 of 10","Signal: review, transaction 11, you pay",
       "Signal: donation of ₳ 10","Signal: submitted","Signal: could not be signed","Signal: not confirmed in time","Resend: review","Resend: notes resent"]
NO_SIGN=("Sign and submit","Review and sign")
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
            if v["type"]=="text" or links or v["name"] in("Header","Footer","scrim","modal","button / disabled","input / radio / disabled"): items.append(it)
        inv["boards"].append({"id":b,"name":bo["name"],"x":bo["x"],"y":bo["y"],"w":bo["width"],"h":round(bo["height"],1),"items":items})
    return inv
def families():
    f=[]
    for st in SCREENS.values(): f+=[v for v in st.values() if isinstance(v,str)]
    f+=[v[0] for v in SIGN_STATES.values()]+list(REFUSALS)+OTHER
    return list(dict.fromkeys(f))
def run(inv):
    res=[]; B={b["name"]:b for b in inv["boards"]}
    T=lambda b: [i.get("text","") for i in b["items"]]
    def check(cid,desc,fails,scope,na=None): res.append({"id":cid,"check":desc,"result":"pass" if not fails else "fail","scope":scope,"failures":fails[:20],**({"not_applicable":na} if na else {})})
    def variants(fam): return ["%s — %d — %s"%(fam,w,t) for w in WIDTHS for t in THEMES]
    def has(b,words): t=T(b); j=" ".join(t); return [w for w in words if w not in t and w not in j]
    def words(fams,wl,tag):
        f=[]
        for fam in fams:
            for n in variants(fam):
                b=B.get(n)
                if not b: f.append("%s: missing %s"%(tag,n)); continue
                m=has(b,wl if isinstance(wl,list) else wl(fam))
                if m: f.append("%s: %s lacks %r"%(tag,n,m[0]))
        return f
    f=[]; na=[]
    for s,st in SCREENS.items():
        for k,fam in st.items():
            if not isinstance(fam,str): na.append("%s, %s: %s"%(s,k,fam[1])); continue
            f+=["%s, %s: missing %s"%(s,k,n) for n in variants(fam) if n not in B]
    check("D1","Every screen has its default, loading, empty, error and refusal boards at 375, 768, 1280 and 1536 px, light and dark",f,"%d screens x 5 states x 8"%len(SCREENS),na)
    f=[]
    for fam in families(): f+=["missing "+n for n in variants(fam) if n not in B]
    check("D2","Every board family of the spec is drawn at all four widths in both themes",f,"%d families"%len(families()))
    f=[]
    for fam in LOCALE_FAMS:
        en=B.get("%s — 1280 — light"%fam)
        for lg in LANGS:
            for w in (375,1280):
                n="%s · %s — %d — light"%(fam,lg,w); b=B.get(n)
                if not b: f.append("missing "+n); continue
                if en and w==1280:
                    same=[t for t in set(T(b))&set(T(en)) if len(t)>30 and not t.startswith(("Design note","Cardano Voltaire","gov_action","stake1","drep1","1694.io note key"))]
                    if len(same)>3: f.append("%s: %d strings left in English, e.g. %r"%(n,len(same),same[0][:50]))
    check("D3","The default of each screen is drawn in German, Japanese, Swahili, Vietnamese and Chinese at 375 and 1280 px, and its words are translated",f,"%d screens x 5 languages x 2"%len(LOCALE_FAMS))
    f=[]
    for k,(fam,wl) in SIGN_STATES.items(): f+=words([fam],wl,k)
    check("D4","Signing has one board for every step and outcome, from review to counted, with the words of the existing transaction catalog",f,"%d states x 8"%len(SIGN_STATES))
    f=[]
    for fam,wl in REFUSALS.items():
        f+=words([fam],wl,"refusal")
        for n in variants(fam):
            b=B.get(n)
            if not b: continue
            it=b["items"]; sc=[k for k,i in enumerate(it) if i["name"]=="scrim"]
            body=[i.get("text","") for i in it[sc[0]+1:]] if sc else T(b)  # a dialog: only what is on the dialog, not the page behind the scrim
            if any(s in body for s in NO_SIGN): f.append("%s offers a sign button"%n)
    texts=[(fam,REFUSALS[fam][0]) for fam in REFUSALS]
    if len({t for _,t in texts})!=len(texts): f.append("two refusals share their words")
    check("D5","Each refusal has its own board naming its cause, and none offers a sign button",f,"%d refusals x 8"%len(REFUSALS))
    f=[]
    t10,t11="Signal: review, sponsored transaction 10 of 10","Signal: review, transaction 11, you pay"
    f+=words([t10],["Sponsored transaction 10 of 10 for this wallet","This is your last sponsored transaction"],"10th")
    f+=words([t11],["You have used the 10 transactions 1694.io pays for each wallet.","I pay the fee"],"11th")
    f+=words(["Signal: review"],["left after this one"],"count")+words(["Signal"],["of your 10 sponsored transactions are left"],"count")
    for w in WIDTHS:
        for t in THEMES:
            a,b=B.get("%s — %d — %s"%(t10,w,t)),B.get("%s — %d — %s"%(t11,w,t))
            if a and b and ("x" in a) and not (a["y"]==b["y"] and 0<b["x"]-(a["x"]+a["w"])<=200): f.append("%d %s: the 10th and the 11th are not side by side"%(w,t))
    check("D6","The 10th sponsored transaction and the 11th, now paying, are drawn side by side, and the count of sponsored transactions left is shown",f,"2 families x 8 + counts")
    f=words([t11],["Donation, in ada","₳ 2 or more."],"₳ 2")+words(["Signal: donation of ₳ 10"],["donation ₳ 10"],"₳ 10")
    f+=words(["Signal: donation under ₳ 2"],["The donation is at least ₳ 2."],"under 2")
    for n in variants("Signal: donation under ₳ 2"):
        b=B.get(n)
        if b and ("Sign and submit" not in [i.get("text") for i in b["items"]] or not any(i["name"]=="button / disabled" for i in b["items"])): f.append(n+": the sign button is not shown disabled")
    check("D7","The donation is drawn at 2 ada, at a higher amount, and refused under 2 with signing disabled",f,"3 families x 8")
    f=words(["Signal: public-forever warning"],["Your answers are public, for good","Do not show this again until I sign out","I understand, continue"],"warning")
    f+=words(["Signal: review"],["Your answers and your stake address are public on chain for good."],"review")
    for b in inv["boards"]:
        if any("anonym" in t.lower() for t in T(b)): f.append(b["name"]+": mentions an anonymous option")
    check("D8","The public-forever warning comes before signing, can be dismissed for the session, the review repeats it, and no board offers an anonymous note",f,"2 families x 8 + every board")
    f=words(["Signal: writing a note"],["of 1,000 characters","Who can read the note","Everyone","%s only"%DREP],"note")
    f+=words(["Signal: note too long"],["The limit is 1,000."],"limit")+words(["Signal: DRep has no note key"],["has not set up a note key yet"],"no key")
    for n in variants("Signal: DRep has no note key"):
        b=B.get(n)
        if b and not any(i["name"]=="input / radio / disabled" for i in b["items"]): f.append(n+": the DRep-only choice is not disabled")
    check("D9","The note has its limit, public or DRep-only, and the DRep-only choice is disabled while the DRep has no note key",f,"3 families x 8")
    f=words(["Note key (delegator): set up","Note key (delegator): waiting for the wallet"],["The message you will sign","Sign this only on 1694.io","It is a message, not a transaction.","Nothing is published"],"key")
    f+=words(["Signal: note for your DRep only"],["The first time, you set up your note key"],"first time")
    check("D10","The delegator's note key set-up shows the message, says it is one signature, costs nothing and is not published, and to sign it only on 1694.io",f,"3 families x 8")
    f=words(["Signal: notes to resend after redelegating"],["You now delegate to","Review and resend 2 notes"],"prompt")
    f+=words(["Resend: review"],["Note resealed for"],"review")+words(["Resend: new DRep has no note key"],["has not set up a note key yet"],"no key")
    check("D11","After redelegating, notes sealed to the previous DRep are offered for resending, resealed for the new DRep",f,"3 families x 8")
    f=[]; nl=0
    for b in inv["boards"]:
        for i in b["items"]:
            for d in i.get("links",[]):
                nl+=1
                if d.startswith("MISSING") or d not in B: f.append("%s → %s"%(b["name"],d))
    check("D12","Every prototype link opens a board that exists",f,"%d links"%nl)
    f=[b["name"] for b in inv["boards"] if not any(i["name"]=="Header" for i in b["items"]) or not any(i.get("text","").startswith("Design note, not part of the page") for i in b["items"])]
    check("D13","Every board has the site header and a design note that says what on it is sample data",f,"%d boards"%len(inv["boards"]))
    return res
if __name__=="__main__":
    a=sys.argv[1:]
    if a and a[0]=="--from-page":
        op=gzip.open if a[1].endswith(".gz") else open; d=json.load(op(a[1],"rt")); inv=inventory(d.get("objects",d))
        if "--write-inventory" in a: json.dump(inv,open(a[a.index("--write-inventory")+1],"w"),ensure_ascii=False)
    else: inv=json.load(open(a[0]))
    res=run(inv); print(json.dumps({"boards":len(inv["boards"]),"checks":res},ensure_ascii=False,indent=1))
    sys.exit(0 if all(r["result"]=="pass" for r in res) else 1)
