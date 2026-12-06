"""Tests for voting_center_boards.py on a synthetic inventory: a complete set passes, and each defect is caught."""
import unittest
import voting_center_boards as g
def T(text,**k): return dict(type="text",name=text[:40],text=text,**k)
def board(name):
    fam=name.split(" — ")[0]; items=[dict(type="frame",name="Header"),T("Design note, not part of the page · Sample data")]
    if " · " in fam: return dict(id=name,name=name,w=1280,h=100,items=items+[T("übersetzt")])
    for k,(f,words) in g.VOTE_STATES.items():
        if f==fam: items+=[T(w) for w in words]
    items+=[T(w) for w in g.EXAMPLES.get(fam,[])]
    if fam in g.EXAMPLES: items+=[T("By stake"),T("By stake: 1694.io weighting, stake at epoch 612. It is our own figure, not a result of the survey.")]
    if fam=="Batch: review, two transactions": items+=[T("Transaction 1 of 2 · 5 votes"),T("Transaction 2 of 2 · 3 votes"),T("A transaction holds 16,384 bytes. You will sign twice.")]
    if fam.startswith("Note key: set up") or fam=="Note key: waiting for the wallet": items+=[T("Sign this only on 1694.io"),T("The message you will sign"),T("It is a message, not a transaction. It moves no ada.")]
    if fam=="Action review: notes locked": items+=[T("7 notes are for you only, and locked"),T("Set up note key")]
    return dict(id=name,name=name,w=1280,h=100,items=items)
def full():
    names=["%s — %d — %s"%(f,w,t) for f in g.families() for w in g.WIDTHS for t in g.THEMES]
    names+=["%s · %s — %d — light"%(f,lg,w) for f in g.LOCALE_FAMS for lg in g.LANGS for w in (375,1280)]
    return {"boards":[board(n) for n in names]}
class Tests(unittest.TestCase):
    def res(self,inv): return {r["id"]:r["result"] for r in g.run(inv)}
    def drop(self,name):
        inv=full(); inv["boards"]=[b for b in inv["boards"] if b["name"]!=name]; return inv
    def edit(self,name,fn):
        inv=full()
        for b in inv["boards"]:
            if b["name"]==name: fn(b)
        return inv
    def test_complete_set_passes(self):
        self.assertTrue(all(v=="pass" for v in self.res(full()).values()))
    def test_missing_state_fails(self):
        self.assertEqual(self.res(self.drop("Batch: nothing ready — 768 — dark"))["V1"],"fail")
    def test_missing_width_of_another_family_fails(self):
        r=self.res(self.drop("Rationale: published — 1536 — light")); self.assertEqual(r["V2"],"fail"); self.assertEqual(r["V1"],"pass")
    def test_missing_language_fails(self):
        self.assertEqual(self.res(self.drop("Vote: review · sw — 375 — light"))["V3"],"fail")
    def test_untranslated_language_board_fails(self):
        en=["A sentence left in plain English number %d here"%i for i in range(5)]
        inv=full()
        for b in inv["boards"]:
            if b["name"] in("Voting Center — 1280 — light","Voting Center · de — 1280 — light"): b["items"]+=[T(s) for s in en]
        self.assertEqual(self.res(inv)["V3"],"fail")
    def test_vote_outcome_without_catalog_words_fails(self):
        inv=self.edit("Vote: not confirmed in time — 375 — light",lambda b: b.update(items=[i for i in b["items"] if i.get("text")!="Check again"]))
        self.assertEqual(self.res(inv)["V4"],"fail")
    def test_worked_example_without_numbers_fails(self):
        inv=self.edit("Action review: too close to call — 1280 — dark",lambda b: b.update(items=[i for i in b["items"] if "2.7 points" not in i.get("text","")]))
        self.assertEqual(self.res(inv)["V5"],"fail")
    def test_flag_with_no_signal_fails(self):
        inv=self.edit("Action review: no signals yet — 375 — light",lambda b: b["items"].append(T("Low confidence")))
        self.assertEqual(self.res(inv)["V5"],"fail")
    def test_split_without_three_in_second_fails(self):
        inv=self.edit("Batch: review, two transactions — 768 — light",lambda b: b.update(items=[i for i in b["items"] if "2 of 2" not in i.get("text","")]))
        self.assertEqual(self.res(inv)["V6"],"fail")
    def test_stake_without_weighting_label_fails(self):
        inv=self.edit("Action review — 1280 — light",lambda b: b.update(items=[i for i in b["items"] if "1694.io weighting" not in i.get("text","")]))
        self.assertEqual(self.res(inv)["V7"],"fail")
    def test_key_setup_without_warning_fails(self):
        inv=self.edit("Note key: set up — 375 — dark",lambda b: b.update(items=[i for i in b["items"] if i.get("text")!="Sign this only on 1694.io"]))
        self.assertEqual(self.res(inv)["V8"],"fail")
    def test_broken_link_fails(self):
        inv=self.edit("Voting Center — 375 — light",lambda b: b["items"].append(dict(type="rect",name="hotspot",links=["No such board — 375 — light"])))
        self.assertEqual(self.res(inv)["V9"],"fail")
    def test_board_without_design_note_fails(self):
        inv=self.edit("Reply: write — 1280 — light",lambda b: b.update(items=[i for i in b["items"] if not i.get("text","").startswith("Design note")]))
        self.assertEqual(self.res(inv)["V10"],"fail")
if __name__=="__main__": unittest.main()
