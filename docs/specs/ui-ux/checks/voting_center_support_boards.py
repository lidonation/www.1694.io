"""Structural and content checks for moderation, notifications, the constitutionality checklist and downloads (#572, spec 23).

Reads a Penpot read-back of page '36 Voting Center: moderation, notices, checklist and export' of the file
'1694.io — 36 Voting Center: moderation, notices, checklist and export' (get-page objects, or the compact inventory written
by `inventory()`), and checks what the ticket's "done when" and recommended tests can decide from board data: every screen's
default, loading, empty, error and refusal boards at 375, 768, 1280 and 1536 px in both themes; the default of each public
screen in the five other languages at 375 and 1280 px, and none for the reviewer's screens (English only, spec 18); the
report's reasons and what it changes; "Hidden by 1694.io" with the reason and the chain copy said to stay; the DRep's own
hide and the one-note key for a note for the DRep only; the rate limit messages with the time they lift; the reviewer's
two outcomes and what each writes; one notice per trigger in the existing notification list (the list and the same list scrolled to its end); a checklist that cites an
Article or Appendix I for every item and gives no verdict; the CSV downloads and that a note for the DRep only is never in
them; and every prototype link. It does not judge visual quality, and it cannot establish working navigation, accessibility
or parity.

Usage: python3 voting_center_support_boards.py inventory.json
       python3 voting_center_support_boards.py --from-page readback.json(.gz) [--write-inventory out.json]
"""
import json,re,sys,gzip
R="00000000-0000-0000-0000-000000000000"
WIDTHS=(375,768,1280,1536); THEMES=("light","dark"); LANGS=("de","ja","sw","vi","zh")
NA="not applicable"
SCREENS={
 "Report a note":{"default":"Report a note","loading":(NA,"the dialog opens on a note already on screen; nothing loads"),"empty":(NA,"a report always concerns one note"),"error":"Report a note: could not send","refusal":"Report a note: too many reports today"},
 "Notes as the DRep sees them":{"default":"Action review: note reported","loading":(NA,"the notes list loads with the action review, spec 20"),"empty":(NA,"spec 20's Action review: no signals yet has no notes to hide"),"error":(NA,"hiding is kept in this browser and cannot fail on the server"),"refusal":"Action review: a note hidden by 1694.io"},
 "The author's note":{"default":"Signal: your note was hidden","loading":(NA,"the live actions load as in spec 21"),"empty":(NA,"there is a hidden note on this card or there is no notice"),"error":(NA,"asking for another review shows spec 21's could-not-load pattern"),"refusal":"Signal: note limit for this action"},
 "Reviewer's queue":{"default":"Review: Notes reported","loading":"Review: Notes reported, loading","empty":"Review: Notes reported, nothing waiting","error":"Review: Notes reported, could not load","refusal":"Review: not on the list"},
 "Reviewer's decision":{"default":"Review: a reported note","loading":(NA,"opened from the queue with its data"),"empty":(NA,"a decision always concerns one note"),"error":"Review: decision could not be saved","refusal":"Review: not on the list"},
 "Notifications":{"default":"Notifications: delegator","loading":"Notifications: loading","empty":"Notifications: all caught up","error":"Notifications: could not load","refusal":"Notifications: signed out"},
 "Constitutionality checklist":{"default":"Rationale: with the checklist","loading":"Checklist: loading","empty":"Checklist: nothing marked yet","error":"Checklist: could not load","refusal":"Checklist: action closed"},
 "Your record downloads":{"default":"Record: downloads","loading":"Download: preparing","empty":"Download: no answers yet","error":"Download: could not prepare","refusal":(NA,"spec 22's Record: not signed in, unchanged; the downloads are on the record")},
 "Survey responses download":{"default":"Action review: survey responses","loading":"Action review: preparing the responses file","empty":"Action review: no responses yet","error":"Action review: responses file could not be prepared","refusal":(NA,"the responses are public; anyone may download them")}}
LOCALE_FAMS=["Report a note","Signal: your note was hidden","Notifications: delegator","Rationale: with the checklist","Record: downloads"]
OTHER=["Report a note for you only","Action review: a note for you only, reported","Action review: notes hidden by you","Signal: another review asked for","Signal: daily note limit",
       "Review: a note shared by its DRep","Review: an appeal","Review: Notes reported, decision saved","Notifications: DRep",
       "Notifications: delegator, scrolled to the end","Notifications: DRep, scrolled to the end",
       "Checklist: comment too long","Checklist: a protocol parameter change","Rationale: review, with the checklist"]
REASONS=["Spam or advertising","Insults, threats or harassment","Someone’s personal information","Illegal content","Something else"]
TRIGGERS={"Notifications: delegator":["voted against your answer","replied","New action to answer","Closes in under one epoch","Kijani Governance voted","Your sponsored transactions are used up"],
          "Notifications: DRep":["New action to vote on","Closes in under one epoch","Your sponsored transactions are used up"]}
CITE=re.compile(r"^(Article [IVX]+, Section \d+(\.\d+)?|Appendix I, )")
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
            if v["type"]=="text" or links or v["name"] in("Header","Footer","scrim","modal","popover / notifications","checklist","Link") or v["name"].startswith("mark / "): items.append(it)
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
    used=[]
    def fams_scope():
        n=len(set(used)); used.clear(); return "%d families x 8"%n
    def words(fams,wl,tag):
        f=[]; used.extend(fams)
        for fam in fams:
            for n in variants(fam):
                b=B.get(n)
                if not b: f.append("%s: missing %s"%(tag,n)); continue
                m=lacks(b,wl)
                if m: f.append("%s: %s lacks %r"%(tag,n,m[0]))
        return f
    f=[]; na=[]
    for s,st in SCREENS.items():
        for k,fam in st.items():
            if not isinstance(fam,str): na.append("%s, %s: %s"%(s,k,fam[1])); continue
            f+=["%s, %s: missing %s"%(s,k,n) for n in variants(fam) if n not in B]
    check("S1","Every screen has its default, loading, empty, error and refusal boards at 375, 768, 1280 and 1536 px, light and dark",f,"%d screens x 5 states x 8"%len(SCREENS),na)
    f=[]
    for fam in families(): f+=["missing "+n for n in variants(fam) if n not in B]
    check("S2","Every board family of the spec is drawn at all four widths in both themes",f,"%d families"%len(families()))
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
    f+=["reviewer screen drawn in another language: "+b["name"] for b in inv["boards"] if b["name"].startswith("Review:") and re.search(r" · (de|ja|sw|vi|zh) — ",b["name"])]
    check("S3","The default of each public screen is drawn in German, Japanese, Swahili, Vietnamese and Chinese at 375 and 1280 px with its words translated; the reviewer's screens stay English only",f,"%d screens x 5 languages x 2"%len(LOCALE_FAMS))
    used.clear()
    f=words(["Report a note","Report a note for you only"],REASONS+["What is wrong with it?","Details, optional","0 of 500 characters","Send report","Cancel"],"reasons")
    f+=words(["Report a note"],["It stays on IPFS and linked from its answer on chain","the answer keeps counting","The author is not told who reported it"],"what changes")
    f+=words(["Report a note for you only"],["1694.io cannot read this note","shares the key to this one note","Share this one note with the reviewers"],"one-note key")
    f+=words(["Report a note: too many reports today"],["10 reports in the last 24 hours","after 14:20 tomorrow","Hide it for me"],"report limit")
    check("S4","A report names its reason from five, says the chain copy and the answer stay, and for a note for the DRep only shares that one note's key with consent",f,fams_scope())
    f=words(["Action review: a note hidden by 1694.io"],["Hidden by 1694.io","Reason: Someone’s personal information","still on IPFS","The answer still counts"],"hidden")
    f+=words(["Signal: your note was hidden"],["Hidden by 1694.io","Reason: Someone’s personal information","still on IPFS","Your answer still counts","Ask for another review"],"author")
    f+=words(["Action review: notes hidden by you"],["Hidden by you","Show again","nobody is told"],"own hide")
    f+=words(["Action review: note reported"],["Report sent","Reported by you"],"reported")
    check("S5","A hidden note reads \"Hidden by 1694.io\" with its reason and says the chain copy stays and the answer counts; the DRep's own hide is theirs alone",f,"4 families x 8")
    f=words(["Signal: note limit for this action"],["3 notes on this action in the last 24 hours","after 14:20 tomorrow","without a note"],"per action")
    f+=words(["Signal: daily note limit"],["20 notes in the last 24 hours","after 09:05 tomorrow"],"per day")
    check("S6","Each rate limit says what was reached, what still works, and when it lifts",f,"2 families x 8")
    f=words(["Review: a reported note","Review: a note shared by its DRep"],["Keep the note","Hide it on 1694.io","Reason shown","What this does","Not changed","The author is told","Save decision"],"decision")
    f+=words(["Review: a note shared by its DRep"],["Opened with the key Kijani Governance shared","opens this one note only"],"shared")
    f+=words(["Review: an appeal"],["The author asked for another review","Keep it hidden","Show it again"],"appeal")
    f+=words(["Review: Notes reported"],["Notes reported","Oldest first"],"queue")
    for n in variants("Review: not on the list"):
        b=B.get(n)
        if b: f+=["%s lacks %r"%(n,w) for w in lacks(b,["Page not found","/review/notes"])]
    check("S7","The reviewer's queue lists reports and appeals oldest first; a decision keeps or hides with a reason and shows what it writes; anyone off the list gets the not-found page",f,"5 families x 8")
    f=[]
    for fam,need in TRIGGERS.items():
        for n in variants(fam):
            b=B.get(n); b2=B.get(n.replace(fam,fam+", scrolled to the end"))
            if not b or not b2: f.append("notices: missing %s or its scrolled board"%n); continue
            j=" ".join(T(b)+T(b2)); m=[w for w in need+["Notifications","Mark as read","Mark all read","epoch 612"] if w not in j]
            if m: f.append("notices: %s and its scrolled board lack %r"%(n,m[0]))
    for n in variants("Notifications: delegator")+variants("Notifications: DRep"):
        b=B.get(n)
        if not b: continue
        un=sum(1 for t in T(b) if t.endswith("· Unread")); hdr=[t for t in T(b) if t.isdigit() and len(t)<=2]
        if un and (not hdr or un>max(int(h) for h in hdr)): f.append("%s: %d unread shown but the bell shows %s"%(n,un,hdr))
    f+=words(["Notifications: signed out"],["Connect your wallet to see notifications."],"signed out")+words(["Notifications: could not load"],["We could not load notifications","Try again"],"error")
    check("S8","The existing notification list carries one notice per trigger, each with its time and epoch, and the bell's count covers every unread notice shown",f,"%d families x 8"%(len(TRIGGERS)+2))
    f=[]; used.clear()
    for fam in ("Rationale: with the checklist","Checklist: a protocol parameter change","Checklist: nothing marked yet","Checklist: action closed"):
        used.append(fam)
        for n in variants(fam):
            b=B.get(n)
            if not b: f.append("missing "+n); continue
            t=T(b)
            if "1694.io gives no verdict" not in " ".join(t): f.append(n+": no 'no verdict' line")
            for bad in ("Constitutional.","Unconstitutional","Verdict:","Passes the Constitution","Fails the Constitution"):
                if any(s.startswith(bad) for s in t): f.append("%s: shows a verdict %r"%(n,bad))
            cites=[s for s in t if CITE.match(s)]
            qs=[i for i in b["items"] if i["name"].startswith("mark / Yes")]
            if len(cites)<len(qs): f.append("%s: %d items, %d citations"%(n,len(qs),len(cites)))
            if not qs: f.append(n+": no marks")
    f+=words(["Rationale: with the checklist"],["Add the checklist to my rationale","Saved on this device with your draft","Not sure"],"checklist")
    f+=words(["Rationale: review, with the checklist"],["Constitutionality checklist: my own reading, checklist version 1"],"review")
    f+=words(["Checklist: a protocol parameter change"],["Appendix I, PARAM-01"],"parameter list")
    check("S9","The checklist cites an Article or Appendix I on every item, is marked by the DRep only, gives no verdict, is saved with the draft and can be added to the rationale",f,fams_scope())
    f=words(["Record: downloads"],["Download your record","Your answers","Kijani Governance’s votes","Download CSV","is never in them"],"record")
    f+=words(["Action review: survey responses"],["Download every response (CSV)","whether it counted"],"survey")
    f+=words(["Download: no answers yet"],["Nothing to download yet"],"empty")
    check("S10","Downloads offer the delegator's answers and their DRep's votes, the survey's every response with counted or not and why, and never a note for the DRep only",f,"3 families x 8")
    f=[]; nl=0
    for b in inv["boards"]:
        for i in b["items"]:
            for l in i.get("links",[]):
                nl+=1
                if l.startswith("MISSING") or l not in B: f.append("%s → %s"%(b["name"],l))
    check("S11","Every prototype link opens a board on the page",f,"%d links"%nl)
    f=[b["name"] for b in inv["boards"] if not any(i["name"]=="Header" for i in b["items"]) or not any(i.get("text","").startswith("Design note, not part of the page") for i in b["items"])]
    check("S12","Every board has the site header and a design note that says what on it is sample data",f,"%d boards"%len(inv["boards"]))
    return res
if __name__=="__main__":
    a=sys.argv[1:]
    if a and a[0]=="--from-page":
        op=gzip.open if a[1].endswith(".gz") else open; d=json.load(op(a[1],"rt")); inv=inventory(d.get("objects",d))
        if "--write-inventory" in a: json.dump(inv,open(a[a.index("--write-inventory")+1],"w"),ensure_ascii=False)
    else: inv=json.load(open(a[0]))
    res=run(inv); print(json.dumps({"boards":len(inv["boards"]),"checks":res},ensure_ascii=False,indent=1))
    sys.exit(0 if all(r["result"]=="pass" for r in res) else 1)
