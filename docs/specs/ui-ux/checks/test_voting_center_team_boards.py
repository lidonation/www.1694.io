"""Tests for voting_center_team_boards.py on a synthetic inventory: a complete set passes, and each defect is caught."""
import unittest
import voting_center_team_boards as g
def T(text,x=0,y=0,**k): return dict(type="text",name=text[:40],text=text,x=x,y=y,**k)
BOX=lambda n: dict(type="rect",name="input / checkbox"+("" if n%2 else " / checked"),x=0,y=0)
WORDS={
 "Team: a native script DRep":["Native script DRep","Votes need 2 of 3 signers","Drafter","Approver","Signer","Signers come from the script and cannot be removed here.","Invite a member","Team note key"],
 "Team: invite a member":["Stake address or ada handle","Drafter","Approver","Signers come from the script: 7c1e…a90b","Send the invitation"],
 "Team: remove a member":["The team note key is replaced. This browser makes version 2.","Notes he could read stay readable to him"],
 "Invitation":["Amara Okafor invited you as an approver.","Join the team","Decline","The team sees your name, Wanjiru Kamau"],
 "Action review: waiting for approval":["Team vote","Waiting for approval","Approve","Ask for changes","Approving signs nothing. Signing comes after.","1 approval needed, from someone other than the drafter."],
 "Action review: your own draft":["You wrote this draft","Another approver has to approve it."],
 "Ask for changes":["What should change?","The draft goes back to him, and any approval already given is cleared."],
 "Action review: changes asked":["Changes asked","Edit the draft","When you send it again, every approver is asked again."],
 "Edit an approved draft":["The draft goes back to Drafting and her approval is cleared.","that transaction is discarded with the signatures collected so far."],
 "Rationale: team draft":["A team draft is kept on 1694.io","Save for the team","Versions"],
 "Rationale: a newer version was saved":["Kwame Mensah saved a newer version while you were editing","Save mine as the newest"],
 "Build the transaction":["Who signs","so the 2 who sign are named in the transaction now and no one else can sign it.","To let any 2 of the 3 sign, untick the survey answer.","Signatures by","7 Dec 2026, 10:40 (48 hours).","Publish and build","Building signs nothing."],
 "Build the transaction: a Plutus script DRep":["Your survey answer cannot be recorded on this action","and only when the action itself links the survey.","Collateral","1 vote with its rationale · no survey answer"],
 "Signatures: waiting for the others":["Collect signatures","1 of 2 signed","Signed","Not signed yet","You signed. Waiting for Kwame Mensah.","Expires in 1 day 22 h","What is being signed"],
 "Signatures: the last signature":["Sign and submit","Yours is the last signature needed."],
 "Signatures: none yet":["0 of 2 signed","Sign with this wallet"],
 "Signatures: expired":["This transaction expired","Nothing was sent and nothing was charged.","These signatures no longer count.","Build it again"],
 "Signatures: discarded, the draft changed":["This transaction was discarded","These signatures no longer count."],
 "Signatures: not a named signer":["You are not one of the signers named in this transaction","Build it again with me"],
 "Signatures: confirmed":["The vote is confirmed","2 of 2 signed"],
 "Team note key: set up":["The public half is announced on chain in a transaction that 2 of the 3 signers sign.","The private half is sealed to each member’s own note key and kept on 1694.io. 1694.io cannot open it."],
 "Signatures: team note key":["Team note key, version 2, for Umoja Collective","Required signers Amara Okafor and Kwame Mensah"],
 "Action review: notes waiting for the team key":["7 notes for the DRep only are locked for you","Locked until the team note key is shared with you."],
 "Team: a Plutus script DRep":["Plutus script DRep","Reference input that holds the script","Redeemer for a vote","Keys the script checks","Only on actions that link their survey"],
 "Team: a Plutus script 1694.io cannot build for":["1694.io cannot build votes for this script","To vote, build the transaction with your own tools."],
 "Team: a script that can no longer vote":["This script can no longer vote"]}
def board(name):
    fam=name.split(" — ")[0]; w=int(name.split(" — ")[1]); items=[dict(type="frame",name="Header",x=0,y=0),T("Design note, not part of the page · Sample data")]
    if " · " in fam: return dict(id=name,name=name,x=0,y=0,w=w,h=100,items=items+[T("übersetzt")])
    items+=[T(s) for s in WORDS.get(fam,[])]
    if fam=="Build the transaction": items+=[BOX(i) for i in range(4)]
    return dict(id=name,name=name,x=0,y=0,w=w,h=100,items=items)
def full():
    bs=[board("%s — %d — %s"%(f,w,t)) for f in g.families() for w in g.WIDTHS for t in g.THEMES]
    bs+=[board("%s · %s — %d — light"%(f,lg,w)) for f in g.LOCALE_FAMS for lg in g.LANGS for w in (375,1280)]
    return {"boards":bs}
class Tests(unittest.TestCase):
    def res(self,inv): return {r["id"]:r["result"] for r in g.run(inv)}
    def drop(self,name):
        inv=full(); inv["boards"]=[b for b in inv["boards"] if b["name"]!=name]; return inv
    def edit(self,name,fn):
        inv=full()
        for b in inv["boards"]:
            if b["name"]==name: fn(b)
        return inv
    def without(self,name,word): return self.edit(name,lambda b: b.update(items=[i for i in b["items"] if word not in i.get("text","")]))
    def test_complete_set_passes(self):
        r=self.res(full()); self.assertTrue(all(v=="pass" for v in r.values()),[x for x in g.run(full()) if x["result"]!="pass"])
    def test_missing_state_board_fails_coverage(self):
        self.assertEqual(self.res(self.drop("Signatures: loading — 768 — dark"))["S1"],"fail")
    def test_missing_family_width_fails(self):
        self.assertEqual(self.res(self.drop("Signatures: expired — 1536 — light"))["S2"],"fail")
    def test_missing_language_board_fails(self):
        self.assertEqual(self.res(self.drop("Build the transaction · sw — 375 — light"))["S3"],"fail")
    def test_language_board_left_in_english_fails(self):
        en=[i for i in full()["boards"] if i["name"]=="Team: a native script DRep — 1280 — light"][0]["items"]
        inv=self.edit("Team: a native script DRep · de — 1280 — light",lambda b: b.update(items=b["items"]+[dict(i) for i in en if i.get("text")]+[T("A long sentence still in English number %d here"%k) for k in range(4)]))
        for b in inv["boards"]:
            if b["name"]=="Team: a native script DRep — 1280 — light": b["items"]+=[T("A long sentence still in English number %d here"%k) for k in range(4)]
        self.assertEqual(self.res(inv)["S3"],"fail")
    def test_signers_not_from_the_script_fails(self):
        self.assertEqual(self.res(self.without("Team: a native script DRep — 375 — light","Signers come from the script"))["S4"],"fail")
    def test_approval_that_signs_fails(self):
        self.assertEqual(self.res(self.without("Action review: waiting for approval — 768 — dark","Approving signs nothing"))["S5"],"fail")
    def test_own_draft_refusal_missing_fails(self):
        self.assertEqual(self.res(self.without("Action review: your own draft — 1280 — dark","You wrote this draft"))["S5"],"fail")
    def test_build_without_named_signers_fails(self):
        self.assertEqual(self.res(self.without("Build the transaction — 1536 — light","no one else can sign it"))["S6"],"fail")
    def test_build_missing_signer_boxes_fails(self):
        inv=self.edit("Build the transaction — 375 — dark",lambda b: b.update(items=[i for i in b["items"] if not i["name"].startswith("input / checkbox")]))
        self.assertEqual(self.res(inv)["S6"],"fail")
    def test_plutus_answer_on_unlinked_survey_fails(self):
        self.assertEqual(self.res(self.without("Build the transaction: a Plutus script DRep — 1280 — light","cannot be recorded"))["S6"],"fail")
    def test_signatures_without_missing_signer_fails(self):
        self.assertEqual(self.res(self.without("Signatures: waiting for the others — 375 — light","Not signed yet"))["S7"],"fail")
    def test_expiry_that_does_not_say_nothing_was_sent_fails(self):
        self.assertEqual(self.res(self.without("Signatures: expired — 768 — light","Nothing was sent"))["S7"],"fail")
    def test_note_key_not_announced_by_signers_fails(self):
        self.assertEqual(self.res(self.without("Team note key: set up — 1280 — light","2 of the 3 signers sign"))["S8"],"fail")
    def test_plutus_refusal_missing_fails(self):
        self.assertEqual(self.res(self.without("Team: a Plutus script 1694.io cannot build for — 1536 — dark","cannot build votes"))["S9"],"fail")
    def test_broken_link_fails(self):
        inv=self.edit("Signatures: none yet — 1280 — light",lambda b: b["items"].append(dict(type="rect",name="hotspot",x=0,y=0,links=["Nowhere — 1280 — light"])))
        self.assertEqual(self.res(inv)["S10"],"fail")
    def test_missing_design_note_fails(self):
        inv=self.edit("Invitation — 375 — light",lambda b: b.update(items=[i for i in b["items"] if not i.get("text","").startswith("Design note")]))
        self.assertEqual(self.res(inv)["S11"],"fail")
if __name__=="__main__": unittest.main()
