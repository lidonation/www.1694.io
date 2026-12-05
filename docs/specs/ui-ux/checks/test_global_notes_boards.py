"""Tests for global_notes_boards.py on a small synthetic inventory: a clean board passes, and each defect the
5 December 2026 pass fixed is caught."""
import copy,unittest
import global_notes_boards as g

def board(state="signed out",w=1280,theme="light",reader_sentence=None,cards=10,total="20",extra=()):
    T=lambda name,text,y,parent="",top=True,**k:dict(type="text",name=name,text=text,x=0,y=y,w=300,h=24,parent=parent,top=top,**k)
    items=[dict(type="frame",name="Header",x=0,y=0,w=w,h=72,parent="",top=True),T("DReps","DReps",20,"Header",False),
           T("h1 / Notes","Notes",150),T("lead","Notes written by DReps on 1694.io. They are not on chain.",200)]
    if w>=768: items.append(T("breadcrumbs","Home  ›  Notes",104))
    items.append(T("reader visibility sentence",reader_sentence or (g.SO if g.READER[state]=="out" else g.SI),250))
    if g.READER[state]=="out": items.append(T("Sign in","Sign in",290))
    if cards:
        items.append(T("visible count",f"Showing 10 of {total}",340))
        for i in range(cards):
            y=400+i*300
            items+= [dict(type="frame",name=f"Global note {i+1}",x=0,y=y,w=500,h=280,parent="",top=True),T(f"author {i}","Ada Lovelace",y+10),T(f"author id {i}","drep1y2x…k9qf4",y+40),
                     dict(type="frame",name="card",x=0,y=y+60,w=500,h=200,parent="",top=True),T("date",f"{24-i} November 2026",y+70,"card",False),T("h3 / t",f"Title {i}",y+90,"card",False),
                     T("Read note","Read note",y+240,"card",False),dict(type="rect",name="link underline",x=0,y=y+262,w=60,h=1,parent="card",top=False)]
    items+= [dict(type="frame",name="Footer",x=0,y=3600,w=w,h=600,parent="",top=True),T("Notes","Notes",3700,"Footer",False)]
    items+= list(extra)
    return {"page":"17 Global Notes","id":"b","name":f"Global Notes: {state} — {w} — {theme}","w":w,"h":4200,"items":items}

class T(unittest.TestCase):
    def results(self,boards): return {r["id"]:r["result"] for r in g.run({"boards":boards},{})}
    def test_clean_board_passes_content_checks(self):
        r=self.results([board()])
        for cid in ("C2","C3","C4","C5","C6","C7","C8","C9","C10","C11","C13"): self.assertEqual(r[cid],"pass",cid)
    def test_owner_action_on_a_card_fails(self):
        b=board(); b["items"].append(dict(type="text",name="Edit",text="Edit",x=0,y=650,w=30,h=20,parent="card",top=False))
        self.assertEqual(self.results([b])["C6"],"fail")
    def test_underline_left_from_a_hidden_action_fails(self):
        b=board(); b["items"]+= [dict(type="text",name="Delete",text="Delete",x=0,y=650,w=30,h=20,parent="card",top=False,hidden=True),dict(type="rect",name="link underline",x=0,y=672,w=30,h=1,parent="card",top=False)]
        self.assertEqual(self.results([b])["C6"],"fail")
    def test_no_name_shown_twice_fails(self):
        b=board(); i=next(x for x in b["items"] if x["name"]=="author 0"); i["text"]="drep1y2x…k9qf4"
        self.assertEqual(self.results([b])["C13"],"fail")
    def test_signed_in_sentence_on_a_signed_out_board_fails(self):
        self.assertEqual(self.results([board(reader_sentence=g.SI)])["C2"],"fail")
    def test_wrong_count_fails(self):
        self.assertEqual(self.results([board(state="delegator",total="20")])["C3"],"fail")
    def test_write_a_note_as_plain_text_fails(self):
        b=board(state="owner",total="23"); b["items"].append(dict(type="text",name="Write a note",text="Write a note",x=0,y=300,w=100,h=24,parent="",top=True))
        self.assertEqual(self.results([b])["C8"],"fail")
    def test_restricted_title_for_a_signed_out_reader_fails(self):
        b=board(); next(x for x in b["items"] if x["name"]=="h3 / t")["text"]="Delegator briefing"
        self.assertEqual(self.results([b])["C5"],"fail")
    def test_home_footer_without_the_link_fails(self):
        home={"page":"12 Prototype","id":"h","name":"Home","w":1280,"h":3800,"items":[dict(type="text",name="Notes",text="Notes",x=340,y=3678,w=41,h=21,parent="",top=True)]}
        r={x["id"]:x for x in g.run({"boards":[home]},{})}
        self.assertEqual(r["C16"]["result"],"fail")

if __name__=="__main__": unittest.main()
