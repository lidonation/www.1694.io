"""Tests for voting_center_support_boards.py on a synthetic inventory: a complete set passes, and each defect is caught."""
import unittest
import voting_center_support_boards as g
def T(text,x=0,y=0,**k): return dict(type="text",name=text[:40],text=text,x=x,y=y,**k)
CHECK=["Check the action against the Constitution","Mark what you have checked. It is your own reading: 1694.io gives no verdict.","Article II, Section 6.1","Appendix I, PARAM-01","Not sure",
       "Add the checklist to my rationale","Saved on this device with your draft, 4 Dec 2026, 14:02"]
WORDS={
 "Report a note":g.REASONS+["What is wrong with it?","Details, optional","0 of 500 characters","Send report","Cancel","It stays on IPFS and linked from its answer on chain, and the answer keeps counting.","The author is not told who reported it."],
 "Report a note for you only":g.REASONS+["What is wrong with it?","Details, optional","0 of 500 characters","Send report","Cancel","1694.io cannot read this note","this browser shares the key to this one note","Share this one note with the reviewers"],
 "Report a note: too many reports today":["You have sent 10 reports in the last 24 hours","You can report this note after 14:20 tomorrow","Hide it for me"],
 "Action review: a note hidden by 1694.io":["Hidden by 1694.io","Reason: Someone’s personal information. The note is still on IPFS. The answer still counts."],
 "Signal: your note was hidden":["Hidden by 1694.io","Reason: Someone’s personal information.","It is still on IPFS. Your answer still counts.","Ask for another review"],
 "Action review: notes hidden by you":["Hidden by you","Show again","Its answer still counts, and nobody is told."],
 "Action review: note reported":["Report sent","Reported by you"],
 "Signal: note limit for this action":["You have sent 3 notes on this action in the last 24 hours","send your answer without a note now, or add a note after 14:20 tomorrow."],
 "Signal: daily note limit":["You have sent 20 notes in the last 24 hours","add notes after 09:05 tomorrow."],
 "Review: a reported note":["Keep the note","Hide it on 1694.io","Reason shown","What this does","Not changed","The author is told","Save decision"],
 "Review: a note shared by its DRep":["Keep the note","Hide it on 1694.io","Reason shown","What this does","Not changed","The author is told","Save decision","Opened with the key Kijani Governance shared","The key opens this one note only."],
 "Review: an appeal":["The author asked for another review","Keep it hidden","Show it again"],
 "Review: Notes reported":["Notes reported","Oldest first."],
 "Review: not on the list":["Page not found","/review/notes"],
 "Notifications: signed out":["Connect your wallet to see notifications."],
 "Notifications: could not load":["We could not load notifications","Try again"],
 "Rationale: with the checklist":CHECK,"Checklist: a protocol parameter change":CHECK,"Checklist: nothing marked yet":CHECK,"Checklist: action closed":CHECK,
 "Rationale: review, with the checklist":["Constitutionality checklist: my own reading, checklist version 1, Constitution in force since epoch 609."],
 "Record: downloads":["Download your record","Your answers","Kijani Governance’s votes","Download CSV","A note for your DRep only is never in them."],
 "Action review: survey responses":["Download every response (CSV)","1,214 responses: whether it counted and, if not, why."],
 "Download: no answers yet":["Nothing to download yet: you have not answered an action."]}
for fam,need in g.TRIGGERS.items(): WORDS[fam]=need+["Notifications","Mark as read","Mark all read","2 hours ago · epoch 612 · Unread","3"]
WORDS["Notifications: DRep"]=WORDS["Notifications: DRep"][:-1]+["1"]
def board(name):
    fam=name.split(" — ")[0]; w=int(name.split(" — ")[1]); items=[dict(type="frame",name="Header",x=0,y=0),T("Design note, not part of the page · Sample data")]
    if " · " in fam: return dict(id=name,name=name,x=0,y=0,w=w,h=100,items=items+[T("übersetzt")])
    items+=[T(s) for s in WORDS.get(fam,[])]
    if fam in("Rationale: with the checklist","Checklist: a protocol parameter change","Checklist: nothing marked yet","Checklist: action closed"):
        items+=[dict(type="rect",name="mark / Yes",x=0,y=0),dict(type="rect",name="mark / Yes / selected",x=0,y=0)]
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
        self.assertEqual(self.res(self.drop("Checklist: loading — 768 — dark"))["S1"],"fail")
    def test_missing_family_width_fails(self):
        self.assertEqual(self.res(self.drop("Review: an appeal — 1536 — light"))["S2"],"fail")
    def test_missing_language_board_fails(self):
        self.assertEqual(self.res(self.drop("Record: downloads · sw — 375 — light"))["S3"],"fail")
    def test_reviewer_screen_in_another_language_fails(self):
        inv=full(); inv["boards"].append(board("Review: Notes reported · de — 1280 — light"))
        self.assertEqual(self.res(inv)["S3"],"fail")
    def test_report_missing_a_reason_fails(self):
        self.assertEqual(self.res(self.without("Report a note — 375 — light","Illegal content"))["S4"],"fail")
    def test_private_report_without_key_consent_fails(self):
        self.assertEqual(self.res(self.without("Report a note for you only — 1280 — dark","Share this one note"))["S4"],"fail")
    def test_hidden_note_without_chain_copy_fails(self):
        self.assertEqual(self.res(self.without("Signal: your note was hidden — 768 — light","still on IPFS"))["S5"],"fail")
    def test_rate_limit_without_time_fails(self):
        self.assertEqual(self.res(self.without("Signal: daily note limit — 375 — dark","09:05"))["S6"],"fail")
    def test_decision_without_what_it_writes_fails(self):
        self.assertEqual(self.res(self.without("Review: a reported note — 1280 — light","The author is told"))["S7"],"fail")
    def test_missing_trigger_fails(self):
        self.assertEqual(self.res(self.without("Notifications: delegator — 1536 — dark","replied"))["S8"],"fail")
    def test_more_unread_than_the_bell_count_fails(self):
        def f(b): b["items"]+=[T("Yesterday · epoch 612 · Unread") for _ in range(3)]
        self.assertEqual(self.res(self.edit("Notifications: delegator — 768 — light",f))["S8"],"fail")
    def test_checklist_with_a_verdict_fails(self):
        self.assertEqual(self.res(self.edit("Rationale: with the checklist — 1280 — light",lambda b: b["items"].append(T("Unconstitutional: 1 item failed"))))["S9"],"fail")
    def test_checklist_item_without_citation_fails(self):
        def f(b): b["items"]=[i for i in b["items"] if not g.CITE.match(i.get("text",""))]
        self.assertEqual(self.res(self.edit("Checklist: nothing marked yet — 375 — light",f))["S9"],"fail")
    def test_downloads_without_private_note_rule_fails(self):
        self.assertEqual(self.res(self.without("Record: downloads — 375 — light","never in them"))["S10"],"fail")
    def test_broken_link_fails(self):
        self.assertEqual(self.res(self.edit("Record: downloads — 1280 — light",lambda b: b["items"].append(dict(type="rect",name="hotspot",x=0,y=0,links=["Nowhere — 1280 — light"]))))["S11"],"fail")
    def test_board_without_design_note_fails(self):
        inv=self.edit("Report a note — 375 — light",lambda b: b.update(items=[i for i in b["items"] if not i.get("text","").startswith("Design note")]))
        self.assertEqual(self.res(inv)["S12"],"fail")
    def test_scopes_count_the_families_checked(self):
        sc={r["id"]:r["scope"] for r in g.run(full())}
        self.assertEqual(sc["S4"],"3 families x 8"); self.assertEqual(sc["S9"],"5 families x 8")
if __name__=="__main__": unittest.main()
