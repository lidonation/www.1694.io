"""Tests for delegator_signal_boards.py on a synthetic inventory: a complete set passes, and each defect is caught."""
import unittest
import delegator_signal_boards as g
def T(text,**k): return dict(type="text",name=text[:40],text=text,**k)
T10,T11="Signal: review, sponsored transaction 10 of 10","Signal: review, transaction 11, you pay"
EXTRA={
 "Signal":["of your 10 sponsored transactions are left","Review and sign"],
 "Signal: review":["left after this one","Your answers and your stake address are public on chain for good."],
 T10:["Sponsored transaction 10 of 10 for this wallet","This is your last sponsored transaction"],
 T11:["You have used the 10 transactions 1694.io pays for each wallet.","I pay the fee","Donation, in ada","₳ 2 or more."],
 "Signal: donation of ₳ 10":["donation ₳ 10"],
 "Signal: donation under ₳ 2":["The donation is at least ₳ 2.","Sign and submit"],
 "Signal: public-forever warning":["Your answers are public, for good","Do not show this again until I sign out","I understand, continue"],
 "Signal: writing a note":["131 of 5,000 characters","Who can read the note","Everyone","Kijani Governance only"],
 "Signal: note too long":["The limit is 5,000."],
 "Signal: DRep has no note key":["Kijani Governance has not set up a note key yet"],
 "Note key (delegator): set up":["The message you will sign","Sign this only on 1694.io","It is a message, not a transaction.","Nothing is published: only you need this key."],
 "Note key (delegator): waiting for the wallet":["The message you will sign","Sign this only on 1694.io","It is a message, not a transaction.","Nothing is published: only you need this key."],
 "Signal: note for your DRep only":["The first time, you set up your note key"],
 "Signal: notes to resend after redelegating":["You now delegate to Amani Collective","Review and resend 2 notes"],
 "Resend: review":["Note resealed for Amani Collective only"],
 "Resend: new DRep has no note key":["Amani Collective has not set up a note key yet"]}
def board(name,x=0,y=0):
    fam=name.split(" — ")[0]; items=[dict(type="frame",name="Header"),T("Design note, not part of the page · Sample data")]
    if " · " in fam: return dict(id=name,name=name,x=x,y=y,w=1280,h=100,items=items+[T("übersetzt")])
    for k,(f,words) in g.SIGN_STATES.items():
        if f==fam: items+=[T(w) for w in words]
    items+=[T(w) for w in g.REFUSALS.get(fam,[])]+[T(w) for w in EXTRA.get(fam,[])]
    if fam=="Signal: donation under ₳ 2": items.append(dict(type="rect",name="button / disabled"))
    if fam=="Signal: DRep has no note key": items.append(dict(type="rect",name="input / radio / disabled"))
    return dict(id=name,name=name,x=x,y=y,w=int(name.split(" — ")[1]),h=100,items=items)
def full():
    bs=[]
    for f in g.families():
        if f==T11: continue
        for w in g.WIDTHS:
            for t in g.THEMES:
                y=g.families().index(f)*1000; x=g.WIDTHS.index(w)*4000+g.THEMES.index(t)*2000
                bs.append(board("%s — %d — %s"%(f,w,t),x,y))
                if f==T10: bs.append(board("%s — %d — %s"%(T11,w,t),x+w+60,y))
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
        r=self.res(full()); self.assertTrue(all(v=="pass" for v in r.values()),r)
    def test_missing_state_board_fails_coverage(self):
        self.assertEqual(self.res(self.drop("Signal: loading — 768 — dark"))["D1"],"fail")
    def test_missing_family_width_fails(self):
        self.assertEqual(self.res(self.drop("Account menu: delegator — 1536 — light"))["D2"],"fail")
    def test_missing_language_board_fails(self):
        self.assertEqual(self.res(self.drop("Signal: review · sw — 375 — light"))["D3"],"fail")
    def test_untranslated_language_board_fails(self):
        en=[b for b in full()["boards"] if b["name"]=="Signal — 1280 — light"][0]
        def f(b): b["items"]+=[T("A sentence long enough to count as untranslated text %d"%i) for i in range(4)]
        inv=self.edit("Signal · de — 1280 — light",f)
        for b in inv["boards"]:
            if b["name"]=="Signal — 1280 — light": b["items"]+=[T("A sentence long enough to count as untranslated text %d"%i) for i in range(4)]
        self.assertEqual(self.res(inv)["D3"],"fail")
    def test_signing_outcome_without_catalog_words_fails(self):
        inv=self.edit("Signal: declined in the wallet — 375 — light",lambda b: b.update(items=[i for i in b["items"] if i.get("text")!="You declined in your wallet"]))
        self.assertEqual(self.res(inv)["D4"],"fail")
    def test_refusal_with_sign_button_fails(self):
        inv=self.edit("Signal: no DRep delegation — 1280 — dark",lambda b: b["items"].append(T("Sign and submit")))
        self.assertEqual(self.res(inv)["D5"],"fail")
    def test_sign_button_behind_a_dialog_scrim_is_ignored(self):
        def f(b): b["items"]=[T("Review and sign"),dict(type="rect",name="scrim")]+b["items"]
        self.assertEqual(self.res(self.edit("Signal: survey closed while reviewing — 375 — light",f))["D5"],"pass")
    def test_tenth_and_eleventh_apart_fails(self):
        inv=self.edit(T11+" — 1280 — light",lambda b: b.update(y=b["y"]+5000))
        self.assertEqual(self.res(inv)["D6"],"fail")
    def test_donation_under_two_with_live_button_fails(self):
        inv=self.edit("Signal: donation under ₳ 2 — 375 — dark",lambda b: b.update(items=[i for i in b["items"] if i["name"]!="button / disabled"]))
        self.assertEqual(self.res(inv)["D7"],"fail")
    def test_anonymous_option_fails(self):
        inv=self.edit("Signal: writing a note — 768 — light",lambda b: b["items"].append(T("Anonymous")))
        self.assertEqual(self.res(inv)["D8"],"fail")
    def test_drep_only_enabled_without_key_fails(self):
        inv=self.edit("Signal: DRep has no note key — 1536 — light",lambda b: b.update(items=[i for i in b["items"] if i["name"]!="input / radio / disabled"]))
        self.assertEqual(self.res(inv)["D9"],"fail")
    def test_key_setup_without_warning_fails(self):
        inv=self.edit("Note key (delegator): set up — 375 — light",lambda b: b.update(items=[i for i in b["items"] if i.get("text")!="Sign this only on 1694.io"]))
        self.assertEqual(self.res(inv)["D10"],"fail")
    def test_resend_without_prompt_fails(self):
        self.assertEqual(self.res(self.drop("Signal: notes to resend after redelegating — 375 — dark"))["D11"],"fail")
    def test_broken_link_fails(self):
        inv=self.edit("Signal — 1280 — light",lambda b: b["items"].append(dict(type="rect",name="hotspot",links=["Nowhere — 1280 — light"])))
        self.assertEqual(self.res(inv)["D12"],"fail")
    def test_board_without_design_note_fails(self):
        inv=self.edit("Signal: review — 375 — light",lambda b: b.update(items=[i for i in b["items"] if not i.get("text","").startswith("Design note")]))
        self.assertEqual(self.res(inv)["D13"],"fail")
if __name__=="__main__": unittest.main()
