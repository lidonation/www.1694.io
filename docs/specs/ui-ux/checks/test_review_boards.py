"""Tests for review_boards.py on a synthetic inventory: a complete set passes, and each defect is caught."""
import copy,unittest
import review_boards as g
def T(text,**k): return dict(type="text",name=text[:40],text=text,top=True,parent="",x=0,y=0,w=100,h=20,**k)
def board(name):
    items=[dict(type="frame",name="Header",top=True,parent="",x=0,y=0,w=10,h=10),T("Design note, not part of the page · Sample data")]
    fam=name.split(" — ")[0]
    if fam in g.DECISIONS: items+=[T("What this writes"),T("In the public Record"),T("The claimant is told")]
    if any(fam==st["no reason"] for st in g.QUEUES.values()) or fam in g.REASON: items.append(T("Write the reason. The claimant reads it."))
    if fam=="Entity: not claimed, links still in force": items+=[T("Not claimed"),T("Claim this profile"),T("stake1uxmsp56…5xe6x")]
    if fam=="Review: Last manager removed": items+=[T("Managers (0)"),T("Not claimed"),T("Wallet links in force (2)")]
    if fam=="Review: Action untied": items+=[T("Governance actions tied (2)"),T("Untied")]
    if fam=="Review: not on the list": items+=[T("Error 404"),T("Page not found")]
    return dict(id=name,name=name,w=1280,h=100,items=items)
def full():
    fams=[f for st in g.QUEUES.values() for f in st.values()]+g.OTHER
    names=["%s — %d — %s"%(f,w,t) for f in dict.fromkeys(fams) for w in g.WIDTHS for t in g.THEMES]
    return {"boards":[board(n) for n in names]}
class Tests(unittest.TestCase):
    def res(self,inv): return {r["id"]:r["result"] for r in g.run(inv)}
    def test_complete_set_passes(self):
        self.assertTrue(all(v=="pass" for v in self.res(full()).values()))
    def test_missing_state_fails(self):
        inv=full(); inv["boards"]=[b for b in inv["boards"] if b["name"]!="Review: Ties, could not save — 375 — dark"]
        self.assertEqual(self.res(inv)["R1"],"fail")
    def test_reason_board_without_message_fails(self):
        inv=full()
        for b in inv["boards"]:
            if b["name"].startswith("Review: Disputes, no reason given — 1280 — light"): b["items"]=[i for i in b["items"] if not i.get("text","").startswith("Write")]
        self.assertEqual(self.res(inv)["R2"],"fail")
    def test_decision_without_writes_fails(self):
        inv=full()
        for b in inv["boards"]:
            if b["name"]=="Review: Claims, in review — 375 — light": b["items"]=[i for i in b["items"] if i.get("text")!="In the public Record"]
        self.assertEqual(self.res(inv)["R3"],"fail")
    def test_header_link_to_review_fails(self):
        inv=full(); inv["boards"][0]["items"].append(dict(type="rect",name="hotspot",parent="Header",top=False,x=0,y=0,w=44,h=44,links=["Review: Claims — 1280 — light"]))
        self.assertEqual(self.res(inv)["R5"],"fail")
    def test_link_to_missing_board_fails(self):
        inv=full(); inv["boards"][0]["items"].append(dict(type="rect",name="hotspot",parent="",top=True,x=0,y=0,w=44,h=44,links=["MISSING:x"]))
        self.assertEqual(self.res(inv)["R7"],"fail")
    def test_missing_design_note_fails(self):
        inv=full(); inv["boards"][3]["items"]=inv["boards"][3]["items"][:1]
        self.assertEqual(self.res(inv)["R8"],"fail")
    def test_word_verified_fails(self):
        inv=full(); inv["boards"][5]["items"].append(T("Verified wallet"))
        self.assertEqual(self.res(inv)["R9"],"fail")
    def test_last_manager_without_claim_button_fails(self):
        inv=full()
        for b in inv["boards"]:
            if b["name"]=="Entity: not claimed, links still in force — 375 — dark": b["items"]=[i for i in b["items"] if i.get("text")!="Claim this profile"]
        self.assertEqual(self.res(inv)["R10"],"fail")
    def test_untie_without_reason_board_fails(self):
        inv=full(); inv["boards"]=[b for b in inv["boards"] if not b["name"].startswith("Review: Untie an action, no reason — 1280 — light")]
        self.assertEqual(self.res(inv)["R2"],"fail")
if __name__=="__main__": unittest.main()
