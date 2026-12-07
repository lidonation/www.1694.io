"""Structural and content checks for team and script DReps in the Voting Center (#573, spec 24).

Reads a Penpot read-back of page '37 Voting Center: team and script DReps' of the file
'1694.io — 37 Voting Center: team and script DReps' (get-page objects, or the compact inventory written by `inventory()`),
and checks what the ticket's "done when" and recommended tests can decide from board data: every screen's default, loading,
empty, error and refusal boards at 375, 768, 1280 and 1536 px in both themes; the default of five screens in the five other
languages at 375 and 1280 px; the three roles and that signers come from the script; review and approval, and that approving
signs nothing and a drafter cannot approve their own draft; building the transaction with the signers named when a survey
answer is proven by required signers, the expiry, and the Plutus refusal of a survey answer on an unlinked survey; the
signatures page with who signed and who is missing, the last signature, expiry, discarding and the signer not named; the team
note key announced by the signers and replaced when a member leaves; the script refusals; and every prototype link. It does
not judge visual quality, and it cannot establish working navigation, signing, accessibility or parity.

Usage: python3 voting_center_team_boards.py inventory.json
       python3 voting_center_team_boards.py --from-page readback.json(.gz) [--write-inventory out.json]
"""
import json,re,sys,gzip
R="00000000-0000-0000-0000-000000000000"
WIDTHS=(375,768,1280,1536); THEMES=("light","dark"); LANGS=("de","ja","sw","vi","zh")
NA="not applicable"
SCREENS={
 "Team page":{"default":"Team: a native script DRep","loading":"Team: loading","empty":"Team: not set up yet","error":"Team: could not load","refusal":"Team: this wallet is not in a team"},
 "Invite a member":{"default":"Team: invite a member","loading":(NA,"the dialog opens on the team page already loaded; nothing loads"),"empty":(NA,"the dialog starts with empty fields, drawn filled to show the resolved handle"),"error":"Team: invite, no such handle","refusal":(NA,"only signers see Invite a member; anyone else has no control to open it")},
 "A Plutus script DRep":{"default":"Team: a Plutus script DRep","loading":(NA,"the settings load with the team page"),"empty":(NA,"drawn empty-ready: the fields are what the team fills in"),"error":"Team: a Plutus script 1694.io cannot build for","refusal":"Team: a script that can no longer vote"},
 "Invitation":{"default":"Invitation","loading":(NA,"the invitation loads with the page as the team page does"),"empty":(NA,"an invitation always names one team"),"error":(NA,"shown as Team: could not load"),"refusal":"Invitation: no longer valid"},
 "Team queue":{"default":"Voting Center: team queue","loading":(NA,"spec 20's Voting Center: loading, unchanged"),"empty":(NA,"spec 20's Voting Center: no live actions, unchanged"),"error":(NA,"spec 20's Voting Center: could not load, unchanged"),"refusal":"Team: this wallet is not in a team"},
 "Team vote on the action review":{"default":"Action review: waiting for approval","loading":(NA,"spec 20's Action review: loading, unchanged"),"empty":"Action review: drafting","error":"Action review: approval could not be saved","refusal":"Action review: your own draft"},
 "Team draft of the rationale":{"default":"Rationale: team draft","loading":(NA,"spec 20's Rationale: loading, unchanged"),"empty":(NA,"spec 20's Rationale: empty, unchanged"),"error":"Rationale: team draft could not be saved","refusal":"Rationale: a newer version was saved"},
 "Build the transaction":{"default":"Build the transaction","loading":(NA,"the dialog shows the pending button of spec 20 while it publishes and builds"),"empty":(NA,"only an approved draft can be built"),"error":"Build the transaction: could not build","refusal":"Build the transaction: a Plutus script DRep"},
 "Signatures":{"default":"Signatures: waiting for the others","loading":"Signatures: loading","empty":"Signatures: none yet","error":"Signatures: not accepted by the network","refusal":"Signatures: not a named signer"},
 "Team note key":{"default":"Team note key: set up","loading":(NA,"the dialog opens on the team page already loaded"),"empty":(NA,"the key is made when the dialog is confirmed"),"error":(NA,"its announcement is collected and fails like any transaction on the signatures page"),"refusal":"Action review: notes waiting for the team key"}}
LOCALE_FAMS=["Team: a native script DRep","Voting Center: team queue","Action review: waiting for approval","Build the transaction","Signatures: waiting for the others"]
OTHER=["Team: remove a member","Team: a Plutus script DRep, tested","Team: history","Ask for changes","Action review: changes asked","Action review: approved, ready to sign",
       "Edit an approved draft","Signatures: waiting for your wallet","Signatures: the last signature","Signatures: confirmed","Signatures: expired",
       "Signatures: discarded, the draft changed","Signatures: several votes","Signatures: team note key"]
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
            if v["type"]=="text" or links or v["name"] in("Header","Footer","scrim","modal") or v["name"].startswith("input / checkbox"): items.append(it)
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
                    same=[t for t in set(T(b))&set(T(en)) if len(t)>30 and not t.startswith(("Design note","Cardano Voltaire","stake1","drep","An independent public record","ipfs://"))]
                    if len(same)>3: f.append("%s: %d strings left in English, e.g. %r"%(n,len(same),same[0][:50]))
    check("S3","The default of five screens is drawn in German, Japanese, Swahili, Vietnamese and Chinese at 375 and 1280 px with its words translated",f,"%d screens x 5 languages x 2"%len(LOCALE_FAMS))
    f=words(["Team: a native script DRep"],["Native script DRep","Votes need 2 of 3 signers","Drafter","Approver","Signer","Signers come from the script","Invite a member","Team note key"],"team")
    f+=words(["Team: invite a member"],["Stake address or ada handle","Drafter","Approver","Signers come from the script","Send the invitation"],"invite")
    f+=words(["Team: remove a member"],["The team note key is replaced","Notes he could read stay readable to him"],"remove")
    f+=words(["Invitation"],["invited you as an approver","Join the team","Decline","The team sees your name"],"invitation")
    check("S4","A team shows its members with three roles, signers taken from the script, and its approval rule; an invitation names the roles and what the team sees",f,"4 families x 8")
    f=words(["Action review: waiting for approval"],["Team vote","Waiting for approval","Approve","Ask for changes","Approving signs nothing","1 approval needed, from someone other than the drafter"],"review")
    f+=words(["Action review: your own draft"],["You wrote this draft","Another approver has to approve it"],"own draft")
    f+=words(["Ask for changes"],["What should change?","approval already given is cleared"],"changes")
    f+=words(["Action review: changes asked"],["Changes asked","Edit the draft","every approver is asked again"],"changes asked")
    f+=words(["Edit an approved draft"],["her approval is cleared","discarded with the signatures collected so far"],"edit approved")
    f+=words(["Rationale: team draft"],["A team draft is kept on 1694.io","Save for the team","Versions"],"team draft")
    f+=words(["Rationale: a newer version was saved"],["saved a newer version while you were editing","Save mine as the newest"],"conflict")
    check("S5","A draft is reviewed by an approver other than its drafter; approving signs nothing; asking for changes and editing an approved draft clear approvals and discard signatures",f,"7 families x 8")
    f=words(["Build the transaction"],["Who signs","no one else can sign it","To let any 2 of the 3 sign, untick the survey answer","Signatures by","48 hours","Publish and build","Building signs nothing"],"native")
    f+=words(["Build the transaction: a Plutus script DRep"],["Your survey answer cannot be recorded on this action","only when the action itself links the survey","Collateral","no survey answer"],"plutus")
    for n in variants("Build the transaction"):
        b=B.get(n)
        if b:
            boxes=[i for i in b["items"] if i["name"].startswith("input / checkbox")]
            if len(boxes)<4: f.append("%s: %d checkboxes, want the survey answer and three signers"%(n,len(boxes)))
    check("S6","Building names the signers when a survey answer is proven by required signers, states when signatures expire, and refuses a Plutus script's answer on a survey the action does not link",f,"2 families x 8")
    f=words(["Signatures: waiting for the others"],["Collect signatures","1 of 2 signed","Signed","Not signed yet","Waiting for Kwame Mensah","Expires in","What is being signed"],"waiting")
    f+=words(["Signatures: the last signature"],["Sign and submit","Yours is the last signature needed"],"last")
    f+=words(["Signatures: none yet"],["0 of 2 signed","Sign with this wallet"],"none")
    f+=words(["Signatures: expired"],["This transaction expired","Nothing was sent","no longer count","Build it again"],"expired")
    f+=words(["Signatures: discarded, the draft changed"],["This transaction was discarded","no longer count"],"discarded")
    f+=words(["Signatures: not a named signer"],["You are not one of the signers named in this transaction","Build it again with me"],"not named")
    f+=words(["Signatures: confirmed"],["The vote is confirmed","2 of 2 signed"],"confirmed")
    check("S7","The signatures page shows who signed and who is missing, the expiry, the last signature that submits, and what happens on expiry, discarding, a signer not named and a rejection",f,"7 families x 8")
    f=words(["Team note key: set up"],["announced on chain","2 of the 3 signers sign","sealed to each member","1694.io cannot open it"],"set up")
    f+=words(["Signatures: team note key"],["Team note key, version 2","Required signers"],"announcement")
    f+=words(["Action review: notes waiting for the team key"],["locked for you","Locked until the team note key is shared with you"],"waiting")
    check("S8","The team note key is announced by the signers, sealed to each member, replaced when someone leaves, and a new member's notes wait for it",f,"3 families x 8")
    f=words(["Team: a Plutus script DRep"],["Plutus script DRep","Reference input that holds the script","Redeemer","Keys the script checks","Only on actions that link their survey"],"plutus")
    f+=words(["Team: a Plutus script 1694.io cannot build for"],["1694.io cannot build votes for this script","build the transaction with your own tools"],"plutus refused")
    f+=words(["Team: a script that can no longer vote"],["This script can no longer vote"],"timelock")
    check("S9","A Plutus script DRep says how 1694.io builds with it and when it cannot; a script whose time has run out is refused",f,"3 families x 8")
    f=[]; nl=0
    for b in inv["boards"]:
        for i in b["items"]:
            for l in i.get("links",[]):
                nl+=1
                if l.startswith("MISSING") or l not in B: f.append("%s → %s"%(b["name"],l))
    check("S10","Every prototype link opens a board on the page",f,"%d links"%nl)
    f=[b["name"] for b in inv["boards"] if not any(i["name"]=="Header" for i in b["items"]) or not any(i.get("text","").startswith("Design note, not part of the page") for i in b["items"])]
    check("S11","Every board has the site header and a design note that says what on it is sample data",f,"%d boards"%len(inv["boards"]))
    return res
if __name__=="__main__":
    a=sys.argv[1:]
    if a and a[0]=="--from-page":
        op=gzip.open if a[1].endswith(".gz") else open; d=json.load(op(a[1],"rt")); inv=inventory(d.get("objects",d))
        if "--write-inventory" in a: json.dump(inv,open(a[a.index("--write-inventory")+1],"w"),ensure_ascii=False)
    else: inv=json.load(open(a[0]))
    res=run(inv); print(json.dumps({"boards":len(inv["boards"]),"checks":res},ensure_ascii=False,indent=1))
    sys.exit(0 if all(r["result"]=="pass" for r in res) else 1)
