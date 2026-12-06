"""Tests for records_matching_boards.py on a synthetic inventory: a complete set passes, and each defect is caught."""
import unittest
import records_matching_boards as g
def T(text,x=0,y=0,**k): return dict(type="text",name=text[:40],text=text,x=x,y=y,**k)
PANEL=["DReps who vote like you","Of the actions where you answered and the DRep voted, the share where they voted the same way. Shown from 5 shared actions, ordered by agreement only.","Your DRep","Compare every DRep in the directory",
       "93%, 13 of 14 shared actions","86%, 12 of 14 shared actions","50%, 7 of 14 shared actions"]
WORDS={
 "Record":["Alignment with Kijani Governance","12 of 14 actions where you answered and they voted","Kijani Governance did not vote","Counted only … Abstain counts as an answer, like Yes and No.","Read the rationale on IPFS","DRep did not vote","Did not match","Matched"]+PANEL,
 "Record: after changing DRep":["Alignment with Amani Collective","Earlier: Kijani Governance, epochs 598 to 609 · 83%, 10 of 12","With Kijani Governance · epochs 598 to 609"],
 "Redelegate: review":["One vote delegation certificate, signed with your stake key · network fee about ₳ 0.18","What changes","Your answers keep counting.","Continue in wallet","Cancel"],
 "Directory: sort open, with Match":["Votes, fewest first","Match with me, best first","Match with me, lowest first"],
 "Profile: scorecard":["Scorecard","Participation","Rationale","Alignment with their delegators","Voted on 41 of 46 governance actions since registration","Published a rationale with 31 of 41 votes","Voted as most … on 23 of 28 actions","From the chain, up to the end of epoch 612","counted at the action’s end-epoch snapshot"],
 "Profile: scorecard, no delegator signals yet":["No delegator signals yet."],
 "Profile: automatic option, no scorecard":["Always abstain is an automatic option, not a person."]}
CELLS={"desc":["93%","86%","71%","50%","3 shared, too few","1 shared, too few"],"asc":["50%","71%","86%","93%","3 shared, too few","1 shared, too few"]}
def board(name):
    fam=name.split(" — ")[0]; w=int(name.split(" — ")[1]); items=[dict(type="frame",name="Header",x=0,y=0),T("Design note, not part of the page · Sample data")]
    if " · " in fam: return dict(id=name,name=name,x=0,y=0,w=w,h=100,items=items+[T("übersetzt")])
    items+=[T(s) for s in WORDS.get(fam,[])]
    if fam=="Record": items.append(dict(type="rect",name="hotspot",x=0,y=0,links=["Redelegate: review — %d — light"%w]))
    if fam in g.ELIGIBLE:
        cx=w-80 if w>=768 else 300
        if w>=768: items.append(T("Match",w-80,800))
        else: items+=[dict(type="rect",name="card",x=16,y=800+300*i) for i in range(8)]+[T("Match",32,900+300*i) for i in range(8)]
        cells=CELLS["asc" if "lowest" in fam else "desc"]
        if "too few" in fam: cells=["1 shared, too few"]*6
        items+=[T(s,cx,800+100*i) for i,s in enumerate(cells)]+[T("12 of 14",cx,820),T("—",cx,1500)]
    if fam in g.NOT_ELIGIBLE: items.append(T(g.NOT_ELIGIBLE[fam]))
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
    def test_complete_set_passes(self):
        r=self.res(full()); self.assertTrue(all(v=="pass" for v in r.values()),[x for x in g.run(full()) if x["result"]!="pass"])
    def test_missing_state_board_fails_coverage(self):
        self.assertEqual(self.res(self.drop("Match: loading — 768 — dark"))["M1"],"fail")
    def test_missing_family_width_fails(self):
        self.assertEqual(self.res(self.drop("Redelegate: submitted — 1536 — light"))["M2"],"fail")
    def test_missing_language_board_fails(self):
        self.assertEqual(self.res(self.drop("Profile: scorecard · sw — 375 — light"))["M3"],"fail")
    def test_untranslated_language_board_fails(self):
        inv=full(); long=[T("A sentence long enough to count as untranslated text %d"%i) for i in range(4)]
        for b in inv["boards"]:
            if b["name"] in("Record — 1280 — light","Record · de — 1280 — light"): b["items"]+=long
        self.assertEqual(self.res(inv)["M3"],"fail")
    def test_card_without_match_row_fails(self):
        def f(b):
            m=[i for i in b["items"] if i.get("text")=="Match"]; b["items"].remove(m[0])
        self.assertEqual(self.res(self.edit("Directory: Match column — 375 — dark",f))["M4"],"fail")
    def test_cell_without_count_fails(self):
        inv=self.edit("Directory: Match column — 1280 — light",lambda b: b.update(items=[i for i in b["items"] if i.get("text")!="12 of 14"]))
        self.assertEqual(self.res(inv)["M5"],"fail")
    def test_too_few_sorted_among_scored_fails(self):
        def f(b):
            for i in b["items"]:
                if i.get("text")=="3 shared, too few": i["y"]=750
        self.assertEqual(self.res(self.edit("Directory: sorted by Match, lowest first — 1536 — dark",f))["M6"],"fail")
    def test_scored_out_of_order_fails(self):
        def f(b):
            for i in b["items"]:
                if i.get("text")=="50%": i["y"]=750
        self.assertEqual(self.res(self.edit("Directory: sorted by Match, best first — 768 — light",f))["M6"],"fail")
    def test_column_shown_when_not_eligible_fails(self):
        self.assertEqual(self.res(self.edit("Directory: not signed in — 1280 — dark",lambda b: b["items"].append(T("Match"))))["M7"],"fail")
    def test_record_without_did_not_vote_fails(self):
        inv=self.edit("Record — 375 — light",lambda b: b.update(items=[i for i in b["items"] if i.get("text")!="Kijani Governance did not vote"]))
        self.assertEqual(self.res(inv)["M8"],"fail")
    def test_redelegate_straight_to_wallet_fails(self):
        self.assertEqual(self.res(self.edit("Record — 1280 — dark",lambda b: b["items"].append(dict(type="rect",name="hotspot",x=0,y=0,links=["Redelegate: waiting for the wallet — 1280 — dark"]))))["M9"],"fail")
    def test_matches_out_of_order_fails(self):
        self.assertEqual(self.res(self.edit("Record — 768 — light",lambda b: b["items"].append(T("99%, 5 of 5 shared actions"))))["M9"],"fail")
    def test_review_without_fee_fails(self):
        inv=self.edit("Redelegate: review — 375 — dark",lambda b: b.update(items=[i for i in b["items"] if "certificate" not in i.get("text","")]))
        self.assertEqual(self.res(inv)["M10"],"fail")
    def test_scorecard_without_epoch_fails(self):
        inv=self.edit("Profile: scorecard — 1536 — light",lambda b: b.update(items=[i for i in b["items"] if "epoch 612" not in i.get("text","")]))
        self.assertEqual(self.res(inv)["M11"],"fail")
    def test_broken_link_fails(self):
        self.assertEqual(self.res(self.edit("Record — 1280 — light",lambda b: b["items"].append(dict(type="rect",name="hotspot",x=0,y=0,links=["Nowhere — 1280 — light"]))))["M12"],"fail")
    def test_board_without_design_note_fails(self):
        inv=self.edit("Redelegate: review — 375 — light",lambda b: b.update(items=[i for i in b["items"] if not i.get("text","").startswith("Design note")]))
        self.assertEqual(self.res(inv)["M13"],"fail")
if __name__=="__main__": unittest.main()
