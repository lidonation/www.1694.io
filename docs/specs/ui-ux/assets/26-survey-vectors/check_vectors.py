#!/usr/bin/env python3
"""Independent self-check for the CIP-179 v5 vectors in vectors.json.

Shares no code with vectors.py: it has its own strict CBOR reader (no cbor2),
its own CDDL-shaped payload parser, validator, dedup and tally. It re-derives
everything from the CBOR hex + tx contexts + off-chain documents and compares
with the expectations recorded in vectors.json. Exits 1 on any mismatch.

    python3 check_vectors.py            # includes live tlock decryption (network + node)
    python3 check_vectors.py --offline  # skip the Drand round-trip
"""
import hashlib
import json
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
OFFLINE = "--offline" in sys.argv
FAILS = []
COUNT = {}


def ok(cond, what, area):
    COUNT[area] = COUNT.get(area, 0) + 1
    if not cond:
        FAILS.append(f"[{area}] {what}")
    return cond


# ------------------------------------------------------------ strict CBOR reader
class M(list):
    """Decoded CBOR map: ordered list of (key, value) pairs."""

    def get(self, k, default=None):
        for kk, vv in self:
            if kk == k and type(kk) is type(k):
                return vv
        return default

    def has(self, k):
        return any(kk == k and type(kk) is type(k) for kk, _ in self)


class CborError(Exception):
    pass


class Reader:
    def __init__(self, data):
        self.d = data
        self.i = 0

    def take(self, n):
        if self.i + n > len(self.d):
            raise CborError("truncated")
        b = self.d[self.i:self.i + n]
        self.i += n
        return b

    def head(self):
        start = self.i
        ib = self.take(1)[0]
        mt, ai = ib >> 5, ib & 31
        if ai < 24:
            val = ai
        elif ai in (24, 25, 26, 27):
            n = 1 << (ai - 24)
            val = int.from_bytes(self.take(n), "big")
            minimum = {24: 24, 25: 256, 26: 65536, 27: 1 << 32}[ai]
            if val < minimum:
                raise CborError(f"non-minimal integer/length at {start}")
        else:
            raise CborError(f"indefinite length or reserved info {ai} at {start} (deterministic CBOR forbids)")
        return mt, val, start

    def item(self, depth=0):
        if depth > 64:
            raise CborError("too deep")
        mt, val, start = self.head()
        if mt == 0:
            return val
        if mt == 1:
            return -1 - val
        if mt == 2:
            b = self.take(val)
            if len(b) > 64:
                raise CborError(f"byte string of {len(b)} > 64 bytes at {start}")
            return bytes(b)
        if mt == 3:
            b = self.take(val)
            if len(b) > 64:
                raise CborError(f"text string of {len(b)} > 64 bytes at {start}")
            return b.decode("utf-8")
        if mt == 4:
            return [self.item(depth + 1) for _ in range(val)]
        if mt == 5:
            out = M()
            prev = None
            for _ in range(val):
                ks = self.i
                k = self.item(depth + 1)
                kb = self.d[ks:self.i]
                if prev is not None and not (prev < kb):
                    raise CborError(f"map keys not strictly ascending (bytewise) at {ks}")
                prev = kb
                out.append((k, self.item(depth + 1)))
            return out
        raise CborError(f"major type {mt} (tag/simple/float) not allowed at {start}")


def decode(data):
    r = Reader(data)
    v = r.item()
    if r.i != len(data):
        raise CborError("trailing bytes")
    return v


def as_json(v):
    """CIP test-vector JSON style."""
    if isinstance(v, M):
        return {(str(k) if isinstance(k, int) else k): as_json(x) for k, x in v}
    if isinstance(v, list):
        return [as_json(x) for x in v]
    if isinstance(v, bytes):
        return v.hex()
    return v


# ------------------------------------------------------------ CDDL-shaped parser
class Bad(Exception):
    pass


def need(c, why):
    if not c:
        raise Bad(why)


def is_uint(x):
    return isinstance(x, int) and not isinstance(x, bool) and x >= 0


def ctext(x):
    if isinstance(x, str):
        return x
    need(isinstance(x, list) and x and all(isinstance(c, str) for c in x), "chunked_text")
    return "".join(x)


def cbytes(x):
    if isinstance(x, bytes):
        return x
    need(isinstance(x, list) and x and all(isinstance(c, bytes) for c in x), "chunked_bytes")
    return b"".join(x)


def p_cred(x):
    need(isinstance(x, list) and len(x) == 2 and x[0] in (0, 1) and isinstance(x[1], bytes) and len(x[1]) == 28,
         "credential")
    return (x[0], x[1])


def p_anchor(x):
    need(isinstance(x, list) and len(x) == 2 and isinstance(x[1], bytes) and len(x[1]) == 32, "anchor")
    return (ctext(x[0]), x[1])


def p_flag(items, at):
    if len(items) == at:
        return False
    need(len(items) == at + 1 and items[at] in (0, 1), "flag")
    return items[at] == 1


def p_opts(x, external):
    if isinstance(x, list):
        need(len(x) >= 2 and all(isinstance(s, str) for s in x), "options")
        return len(x)
    need(is_uint(x) and x >= 2 and external, "option_count (external-content mode only)")
    return x


def p_question(q, external):
    need(isinstance(q, list) and len(q) >= 3, "question")
    t = q[0]
    ctext(q[1])
    d = {"tag": t}
    if t == 0:
        p_anchor(q[2])
        d["method"] = p_anchor(q[2])
        d["required"] = p_flag(q, 3)
    elif t == 1:
        d["n"] = p_opts(q[2], external)
        d["required"] = p_flag(q, 3)
    elif t in (2, 3):
        need(len(q) >= 5, "multi/ranking length")
        d["n"] = p_opts(q[2], external)
        lo, hi = q[3], q[4]
        need(is_uint(lo) and is_uint(hi) and hi >= 1 and lo <= hi <= d["n"] and (t == 2 or lo >= 1), "min/max")
        d["lo"], d["hi"] = lo, hi
        d["required"] = p_flag(q, 5)
    elif t == 4:
        c = q[2]
        need(isinstance(c, list) and len(c) in (2, 3) and all(isinstance(v, int) for v in c) and c[0] <= c[1],
             "numeric constraints")
        need(len(c) == 2 or c[2] > 0, "step")
        d["lo"], d["hi"], d["step"] = c[0], c[1], (c[2] if len(c) == 3 else 1)
        d["required"] = p_flag(q, 3)
    elif t == 5:
        need(len(q) >= 4, "points length")
        d["n"] = p_opts(q[2], external)
        need(is_uint(q[3]) and q[3] > 0, "budget")
        d["budget"] = q[3]
        d["required"] = p_flag(q, 4)
    elif t == 6:
        need(len(q) >= 5, "rating length (require_all is mandatory)")
        d["n"] = p_opts(q[2], external)
        s = q[3]
        if isinstance(s, list) and s and all(isinstance(v, str) for v in s):
            need(len(s) >= 2, "labels")
            d["ok"] = (lambda n: lambda r: 0 <= r < n)(len(s))
        elif isinstance(s, list):
            need(len(s) in (2, 3) and all(isinstance(v, int) for v in s) and s[0] <= s[1], "grid")
            lo, hi, st = s[0], s[1], (s[2] if len(s) == 3 else 1)
            d["ok"] = lambda r, lo=lo, hi=hi, st=st: lo <= r <= hi and (r - lo) % st == 0
        else:
            need(is_uint(s) and s >= 2 and external, "level count")
            d["ok"] = (lambda n: lambda r: 0 <= r < n)(s)
        need(q[4] in (0, 1), "require_all")
        d["all"] = q[4] == 1
        d["required"] = p_flag(q, 5)
    else:
        raise Bad("question tag")
    return d


def p_definition(m):
    need(isinstance(m, M) and all(m.has(k) for k in range(8)), "definition keys")
    need(m.get(0) == 5, "spec version")
    roles = m.get(4)
    need(isinstance(roles, list) and roles and all(r in (0, 1, 2, 3, 4) for r in roles), "roles")
    external = m.has(8)
    anchor = p_anchor(m.get(8)) if external else None
    mode = m.get(6)
    need(isinstance(mode, list) and (mode == [0] or (len(mode) == 4 and mode[0] == 1 and isinstance(mode[1], bytes)
                                                     and len(mode[1]) == 32 and mode[2] > 0 and mode[3] > 0)), "mode")
    qs = m.get(7)
    need(isinstance(qs, list) and qs, "questions")
    return {"owner": p_cred(m.get(1)), "title": ctext(m.get(2)), "desc": ctext(m.get(3)), "roles": roles,
            "end": m.get(5), "mode": mode, "questions": [p_question(q, external) for q in qs], "anchor": anchor,
            "raw_questions": qs}


def p_answer(a):
    need(isinstance(a, list) and len(a) == 3 and is_uint(a[0]) and is_uint(a[1]), "answer item")
    t, q, v = a
    if t == 1:
        need(is_uint(v), "single")
    elif t in (2, 3):
        need(isinstance(v, list) and all(is_uint(x) for x in v) and (t == 2 or v), "indices")
    elif t == 4:
        need(isinstance(v, int), "numeric")
    elif t in (5, 6):
        need(isinstance(v, list) and v and all(isinstance(p, list) and len(p) == 2 and is_uint(p[0])
                                               and isinstance(p[1], int) for p in v), "pairs")
        need(t == 6 or all(p[1] >= 0 for p in v), "points >= 0")
    else:
        need(t == 0, "answer tag")
    return (t, q, v)


def p_response(m):
    need(isinstance(m, M) and all(m.has(k) for k in range(5)), "response keys")
    need(m.get(0) == 5, "spec version")
    ref = m.get(1)
    need(isinstance(ref, list) and len(ref) == 2 and isinstance(ref[0], bytes) and len(ref[0]) == 32
         and is_uint(ref[1]) and ref[1] <= 0xFFFF, "survey_ref")
    need(m.get(2) in (0, 1, 2, 3, 4), "role")
    body = m.get(4)
    if isinstance(body, list) and body and isinstance(body[0], list):
        answers, sealed = [p_answer(a) for a in body], None
    else:
        answers, sealed = None, cbytes(body)
    rationale = p_anchor(m.get(5)) if m.has(5) else None
    return {"ref": (ref[0], ref[1]), "role": m.get(2), "cred": p_cred(m.get(3)), "answers": answers,
            "sealed": sealed, "rationale": rationale}


# ------------------------------------------------------------ chain helpers
def epoch(slot):
    return 208 + (slot - 4492800) // 432000


def all_txs(v):
    for s in v["sets"]:
        for t in s["transactions"]:
            yield s["id"], t
    for t in v["sealed"]["transactions"]:
        yield "sealed", t
    for x in v["invalid"]:
        yield x["id"], x["transaction"]


def tlock_decrypt(ct):
    r = subprocess.run(["node", os.path.join(HERE, "tlock.js"), "decrypt", ct.hex()], capture_output=True, text=True,
                       cwd=HERE)
    if r.returncode != 0:
        return None, r.stderr.strip()
    return bytes.fromhex(r.stdout.strip().splitlines()[-1]), None


# ------------------------------------------------------------ main check
def main():
    v = json.load(open(os.path.join(HERE, "vectors.json")))
    docs = {}
    for d in v["documents"]:
        raw = open(os.path.join(HERE, d["path"]), "rb").read()
        h = hashlib.blake2b(raw, digest_size=32).hexdigest()
        ok(h == d["blake2b256"], f"document hash {d['path']}", "documents")
        docs[d["uri"]] = (d["path"], h, raw)

    surveys, cancels, responses = {}, [], []
    seen_ids = set()
    for sid, t in all_txs(v):
        ctx = t["txContext"]
        area = "cbor"
        ok(ctx["txId"] not in seen_ids, f"{sid}/{t['label']} unique tx id", "chain")
        seen_ids.add(ctx["txId"])
        ok(len(bytes.fromhex(ctx["txId"])) == 32, f"{sid}/{t['label']} tx id length", "chain")
        ok(epoch(ctx["slot"]) == ctx["epoch"], f"{sid}/{t['label']} epoch of slot", "chain")
        ok(all(len(bytes.fromhex(s)) == 28 for s in ctx["requiredSigners"]), "signer length", "chain")
        try:
            meta = decode(bytes.fromhex(t["metadataCborHex"]))
            payload = decode(bytes.fromhex(t["payloadCborHex"]))
        except CborError as e:
            ok(False, f"{sid}/{t['label']} CBOR: {e}", area)
            continue
        ok(isinstance(meta, M) and len(meta) == 1 and meta[0][0] == 17, f"{sid}/{t['label']} {{17: payload}}", area)
        ok(t["metadataCborHex"] == "a111" + t["payloadCborHex"], f"{sid}/{t['label']} metadata = a111 + payload", area)
        ok(as_json(meta) == t["payloadJson"], f"{sid}/{t['label']} JSON form matches CBOR", area)
        ok(isinstance(payload, list) and len(payload) == 2 and payload[0] in (0, 1, 2) and payload[1],
           f"{sid}/{t['label']} payload shape", area)
        kind = {0: "definitions", 1: "responses", 2: "cancellations"}[payload[0]]
        ok(kind == t["kind"], f"{sid}/{t['label']} kind", area)
        signers = {bytes.fromhex(s) for s in ctx["requiredSigners"]}
        txid = bytes.fromhex(ctx["txId"])
        pos_base = (ctx["slot"], ctx["txIndexInBlock"])
        for i, item in enumerate(payload[1]):
            meta_i = t["items"][i]
            try:
                if kind == "definitions":
                    d = p_definition(item)
                    ok(d["owner"][0] == 0 and d["owner"][1] in signers, f"{sid} definition owner proof", "definitions")
                    ok(d["end"] > ctx["epoch"], f"{sid} end_epoch in the future at inclusion", "definitions")
                    for q in d["questions"]:
                        if q["tag"] == 0:
                            u, h = q["method"]
                            ok(u in docs and docs[u][1] == h.hex(), f"{sid} custom method anchor -> document", "documents")
                    if d["anchor"]:
                        u, h = d["anchor"]
                        ok(u in docs and docs[u][1] == h.hex(), f"{sid} presentation anchor -> document", "documents")
                        pres = json.loads(docs[u][2])
                        ok(pres["specVersion"] == 5 and pres["kind"] == "cardano-survey-presentation"
                           and len(pres["questions"]) == len(d["questions"]), f"{sid} presentation shape", "documents")
                        for q, pq in zip(d["questions"], pres["questions"]):
                            if "n" in q:
                                ok(len(pq.get("options", [])) == q["n"], f"{sid} presentation option count", "documents")
                    surveys[(txid, i)] = dict(d, tx=ctx, cancelled=False)
                elif kind == "cancellations":
                    need(isinstance(item, list) and len(item) == 2 and isinstance(item[0], bytes) and len(item[0]) == 32,
                         "survey_ref")
                    cancels.append(((item[0], item[1]), signers, ctx["epoch"], meta_i, sid))
                else:
                    r = p_response(item)
                    r.update(tx=txid, pos=pos_base + (i,), epoch=ctx["epoch"], signers=signers,
                             votes=ctx.get("votingProcedures", []), meta=meta_i, where=f"{sid}/{t['label']}#{i}")
                    if r["rationale"]:
                        u, h = r["rationale"]
                        ok(u in docs and docs[u][1] == h.hex(), f"{sid} rationale anchor -> document", "documents")
                    responses.append(r)
            except Bad as e:
                ok(False, f"{sid}/{t['label']}#{i} parse: {e}", "parse")

    # cancellations (chain order does not matter for effectiveness here)
    for ref, signers, ep, meta_i, sid in cancels:
        s = surveys.get(ref)
        eff = s is not None and s["owner"][0] == 0 and s["owner"][1] in signers and ep <= s["end"]
        ok(eff == meta_i["expected"]["effective"], f"{sid} cancellation effectiveness", "cancellations")
        if eff:
            s["cancelled"] = True

    # governance links
    links = {}
    for g in v["governanceLink"]["variants"]:
        a = g["action"]
        raw = open(os.path.join(HERE, g["anchorPath"]), "rb").read()
        ok(hashlib.blake2b(raw, digest_size=32).hexdigest() == g["anchorBlake2b256"] == a["anchor"]["dataHash"],
           f"{g['id']} anchor hash", "governance")
        doc = json.loads(raw)
        ctxdoc = json.load(open(os.path.join(HERE, "documents", "cip-0179.common.jsonld")))["@context"]
        ok(doc["@context"] == ctxdoc, f"{g['id']} @context is cip-0179.common.jsonld", "governance")
        ok(ctxdoc["body"]["@context"]["cip179"]["@context"].keys() >= {"specVersion", "kind", "surveyTxId",
                                                                         "surveyIndex"}, "cip179 terms mapped",
           "governance")
        c = doc.get("body", {}).get("cip179", {})
        linked, reason = True, None
        if c.get("kind") != "survey-link":
            linked, reason = False, "kind"
        elif not (isinstance(c.get("surveyIndex"), int) and c["surveyIndex"] >= 0):
            linked, reason = False, "missing_survey_index"
        else:
            sref = (bytes.fromhex(c["surveyTxId"].lower()), c["surveyIndex"])
            s = surveys.get(sref)
            if s is None:
                linked, reason = False, "survey_not_found"
            elif s["end"] != a["proposedInEpoch"] + a["govActionLifetime"]:
                linked, reason = False, "end_epoch_mismatch"
        ok(a["expiryEpoch"] == a["proposedInEpoch"] + a["govActionLifetime"], f"{g['id']} expiry", "governance")
        ok((linked, reason) == (g["expected"]["linked"], g["expected"]["reason"]), f"{g['id']} link outcome",
           "governance")
        if linked:
            links.setdefault(sref, set()).add((a["govActionId"]["txId"], a["govActionId"]["govActionIx"]))

    # sealed reveal
    revealed = {}
    reveal_ok = None
    for r in responses:
        if r["sealed"] is None:
            continue
        s = surveys.get(r["ref"])
        mode = s["mode"]
        pad = mode[3]
        rec = r["meta"]["sealed"]
        ok(rec["round"] == mode[2], f"{r['where']} round matches survey", "sealed")
        ok(r["sealed"][:21] == b"age-encryption.org/v1", f"{r['where']} raw de-armored age header", "sealed")
        ok(b"-----BEGIN" not in r["sealed"], f"{r['where']} not armored", "sealed")
        ok(f"tlock {mode[2]} {mode[1].hex()}".encode() in r["sealed"][:200], f"{r['where']} tlock stanza names round+chain",
           "sealed")
        padded = bytes.fromhex(rec["paddedPlaintextHex"])
        # what the plaintext must be (from the recorded answers, independently encoded check below)
        published = round_published(rec["round"])
        if OFFLINE:
            if not published:
                continue
            plain = padded
        else:
            plain, err = tlock_decrypt(r["sealed"])
            if published:
                if ok(plain is not None, f"{r['where']} decrypts ({err})", "sealed"):
                    ok(plain == padded, f"{r['where']} decrypted plaintext == recorded", "sealed")
                    reveal_ok = (reveal_ok is not False)
                else:
                    reveal_ok = False
            else:
                ok(plain is None and "too early" in (err or ""), f"{r['where']} not yet decryptable", "sealed")
                continue
        ok(len(plain) == max(pad, len(plain)) and len(plain) >= pad, f"{r['where']} padded to padding_size", "sealed")
        rd = Reader(plain)
        first = rd.item()
        ok(all(b == 0 for b in plain[rd.i:]), f"{r['where']} padding is zeros", "sealed")
        ok(plain[:rd.i].hex() == rec["plaintextCborHex"], f"{r['where']} first CBOR item", "sealed")
        ok(first == rec["answersJson"], f"{r['where']} answers", "sealed")
        revealed[r["where"]] = [p_answer(a) for a in first]

    # decisions
    VOTER_ROLE = {0: 2, 1: 2, 2: 0, 3: 0, 4: 1}

    def judge(r, reveal):
        s = surveys.get(r["ref"])
        checks = [
            ("self_reference", lambda: r["ref"][0] == r["tx"]),
            ("survey_not_found", lambda: s is None),
            ("survey_cancelled", lambda: s["cancelled"]),
            ("after_end_epoch", lambda: r["epoch"] > s["end"]),
            ("role_not_eligible", lambda: r["role"] not in s["roles"]),
            ("answer_shape_mismatch", lambda: (s["mode"][0] == 1) != (r["sealed"] is not None)),
        ]
        for reason, failed in checks:
            if failed():
                return False, reason, None
        answers = r["answers"] if r["sealed"] is None else (revealed.get(r["where"]) if reveal else None)
        if answers is not None:
            problem = answer_problem(answers, s["questions"])
            if problem:
                return False, problem, None
        linked = links.get(r["ref"], set())
        bound = any(tuple(vp["voter"]["credential"]) == (r["cred"][0], r["cred"][1].hex())
                    and VOTER_ROLE[vp["voter"]["tag"]] == r["role"]
                    and any((p["govActionId"]["txId"], p["govActionId"]["govActionIx"]) in linked for p in vp["procedures"])
                    for vp in r["votes"])
        if bound:
            proof = "vote_binding"
        elif r["cred"][0] == 0 and r["cred"][1] in r["signers"]:
            proof = "required_signers"
        else:
            return False, "no_proof", None
        if not r["meta"]["roleHeldAtInclusion"]:
            return False, "role_not_held", proof
        if r["sealed"] is not None and answers is None:
            return False, "sealed_not_revealed", proof
        if not r["meta"]["roleHeldAtEndEpoch"]:
            return False, "role_lost_at_end_epoch", proof
        return True, None, proof

    def answer_problem(answers, qs):
        idx = [a[1] for a in answers]
        if len(idx) != len(set(idx)):
            return "duplicate_question"
        for t, qi, val in answers:
            if qi >= len(qs):
                return "unknown_question"
            q = qs[qi]
            if t != q["tag"]:
                return "wrong_answer_tag"
            n = q.get("n")
            if t == 1 and not val < n:
                return "invalid_option"
            if t in (2, 3):
                if len(set(val)) < len(val) or any(x >= n for x in val):
                    return "invalid_option"
                if len(val) < q["lo"] or len(val) > q["hi"]:
                    return "selection_count"
            if t == 4:
                if val < q["lo"] or val > q["hi"]:
                    return "numeric_out_of_range"
                if (val - q["lo"]) % q["step"] != 0:
                    return "numeric_step"
            if t in (5, 6):
                opts = [p[0] for p in val]
                if len(set(opts)) < len(opts) or any(o >= n for o in opts):
                    return "invalid_option"
                if t == 5 and sum(p[1] for p in val) != q["budget"]:
                    return "points_budget"
                if t == 6:
                    if not all(q["ok"](p[1]) for p in val):
                        return "rating_out_of_scale"
                    if q["all"] and len(val) != n:
                        return "rating_incomplete"
        for k, q in enumerate(qs):
            if q["required"] and k not in idx:
                return "missing_required"
        return None

    decided = {}
    for r in responses:
        got = judge(r, True)
        exp = r["meta"]["expected"]
        ok(got == (exp["counted"], exp["reason"], exp["proof"]), f"{r['where']} decision {got} vs {exp}", "decisions")
        if r["meta"].get("intendedReason"):
            ok(got[1] == r["meta"]["intendedReason"], f"{r['where']} intended reason", "invalid")
        gw = judge(r, False)
        ref = r["meta"].get("expectedGatewayReference", exp)
        ok(gw == (ref["counted"], ref["reason"], ref["proof"]), f"{r['where']} gateway-reference decision", "decisions")
        decided[r["where"]] = got

    # reasons coverage
    wanted = {"role_not_eligible", "after_end_epoch", "survey_cancelled", "missing_required", "wrong_answer_tag",
              "points_budget", "selection_count", "numeric_out_of_range", "numeric_step", "rating_out_of_scale",
              "rating_incomplete", "duplicate_question", "unknown_question", "invalid_option", "no_proof",
              "role_not_held", "role_lost_at_end_epoch", "sealed_not_revealed", "self_reference"}
    got_reasons = [x["reason"] for x in v["invalid"]]
    ok(set(got_reasons) == wanted and len(got_reasons) == len(wanted), "each required reason exactly once", "invalid")

    # tallies
    def tally(ref, reveal):
        s = surveys[ref]
        rs = sorted((r for r in responses if r["ref"] == ref), key=lambda r: r["pos"])
        audit = []
        best = {}
        for r in rs:
            c, why, proof = judge(r, reveal)
            audit.append((r, c, why, proof))
            if c:
                best[(r["role"], r["cred"])] = r  # sorted ascending, so the last write is the latest
        if s["cancelled"]:
            return {"status": "cancelled", "audit": audit}
        out = {}
        for role in sorted(set(s["roles"])):
            win = sorted((r for (ro, _), r in best.items() if ro == role), key=lambda r: r["pos"])
            qs_out = []
            for k, q in enumerate(s["questions"]):
                present = []
                for r in win:
                    ans = r["answers"] if r["sealed"] is None else revealed[r["where"]]
                    hit = [a for a in ans if a[1] == k]
                    if hit:
                        present.append((r, hit[0][2]))
                row = {"respondents": len(win), "answered": len(present), "abstain": len(win) - len(present)}
                vals = [x for _, x in present]
                n = q.get("n")
                if q["tag"] == 0:
                    row["values"] = [(r["cred"][1].hex(), as_json(x)) for r, x in present]
                elif q["tag"] == 1:
                    row["optionCounts"] = [vals.count(o) for o in range(n)]
                elif q["tag"] == 2:
                    row["optionCounts"] = [len([x for x in vals if o in x]) for o in range(n)]
                    row["noneSelected"] = len([x for x in vals if x == []])
                elif q["tag"] == 3:
                    row["firstPreference"] = [len([x for x in vals if x[0] == o]) for o in range(n)]
                    row["rankedCount"] = [len([x for x in vals if o in x]) for o in range(n)]
                    pw = []
                    for i in range(n):
                        line = []
                        for j in range(n):
                            c = 0
                            for x in vals:
                                ri = x.index(i) if i in x else None
                                rj = x.index(j) if j in x else None
                                if i != j and ri is not None and (rj is None or ri < rj):
                                    c += 1
                            line.append(c)
                        pw.append(line)
                    row["pairwise"] = pw
                elif q["tag"] == 4:
                    sv = sorted(vals)
                    if sv:
                        h = len(sv) // 2
                        twice = 2 * sv[h] if len(sv) % 2 else sv[h - 1] + sv[h]
                        med = str(twice // 2) if twice % 2 == 0 else ("-" if twice < 0 else "") + str(abs(twice) // 2) + ".5"
                    else:
                        med = None
                    row.update(count=len(sv), min=sv[0] if sv else None, max=sv[-1] if sv else None, sum=sum(sv),
                               median=med)
                elif q["tag"] == 5:
                    tot = [0] * n
                    for x in vals:
                        for o, p in x:
                            tot[o] += p
                    row["pointsTotal"] = tot
                elif q["tag"] == 6:
                    opts = []
                    for o in range(n):
                        rr = [p[1] for x in vals for p in x if p[0] == o]
                        dist = {}
                        for k2 in sorted(set(rr)):
                            dist[str(k2)] = rr.count(k2)
                        opts.append({"option": o, "rated": len(rr), "sum": sum(rr), "distribution": dist})
                    row["options"] = opts
                qs_out.append(row)
            out[str(role)] = {"respondents": len(win), "questions": qs_out}
        return {"status": "active", "audit": audit, "byRole": out}

    def compare(exp, ref, reveal, where):
        if not ok(ref in surveys, f"{where} survey decoded", "tallies"):
            return
        got = tally(ref, reveal)
        ok(got["status"] == exp["status"], f"{where} status", "tallies")
        ea = [(a["txId"], a["responseIndex"], a["counted"], a["reason"], a["proof"], a["wins"]) for a in exp["audit"]]
        winners = set()
        if got["status"] == "active":
            for role in got["byRole"]:
                pass
        best = {}
        for r, c, why, proof in got["audit"]:
            if c:
                best[(r["role"], r["cred"])] = r
        wins = {id(r) for r in best.values()}
        ga = [(r["tx"].hex(), r["pos"][2], c, why, proof, id(r) in wins) for r, c, why, proof in got["audit"]]
        ok(ga == ea, f"{where} audit (decisions + dedup winners)", "tallies")
        if got["status"] != "active":
            return
        for role, rg in got["byRole"].items():
            re_ = exp["byRole"].get(role)
            if not ok(re_ is not None, f"{where} role {role} present", "tallies"):
                continue
            ok(rg["respondents"] == re_["respondents"], f"{where} role {role} respondents", "tallies")
            for k, (qg, qe) in enumerate(zip(rg["questions"], re_["questions"])):
                qe2 = {x: y for x, y in qe.items() if x not in ("tag", "type")}
                if "values" in qe2:
                    qe2["values"] = [(x["credential"], x["valueJson"]) for x in qe2["values"]]
                    for x in qe["values"]:
                        ok(as_json(decode(bytes.fromhex(x["valueCborHex"]))) == x["valueJson"],
                           f"{where} custom value hex", "tallies")
                ok(qg == qe2, f"{where} role {role} q{k}: got {qg} expected {qe2}", "tallies")
        ok(set(got["byRole"]) == set(exp["byRole"]), f"{where} role set", "tallies")

    for s in v["sets"]:
        for t in s["expectedTallies"]:
            ref = (bytes.fromhex(t["surveyRef"][0]), t["surveyRef"][1])
            compare(t, ref, True, f"{s['id']} {t['surveyRef'][1]}")
        # set-level coverage requirements
        live = (bytes.fromhex(s["expectedTallies"][0]["surveyRef"][0]), 0)
        draft = (live[0], 1)
        rs = [r for r in responses if r["ref"] == live and decided[r["where"]][0]]
        ok(len({r["cred"] for r in rs}) >= 4 and len({r["role"] for r in rs}) >= 2,
           f"{s['id']} >= 4 counted credentials across >= 2 roles", "coverage")
        ex = s["expectedTallies"][0]
        ok(any(q["abstain"] > 0 for r in ex["byRole"].values() for q in r["questions"]), f"{s['id']} has an abstain",
           "coverage")
        ok(any(q["abstain"] > 0 for r in ex["byRole"].values() for q in r["questions"][:1]) or
           surveys[live]["questions"][0]["required"], f"{s['id']} q0 abstain unless required", "coverage")
        ok(any(a.get("supersededBy") for a in ex["audit"]), f"{s['id']} has a superseded duplicate", "coverage")
        ok(surveys[draft]["cancelled"], f"{s['id']} draft cancelled", "coverage")
        if s["questionType"] == 2:
            ok(any(q.get("noneSelected", 0) > 0 for r in ex["byRole"].values() for q in r["questions"]),
               "multi-select has a none_selected answer", "coverage")
        ok(surveys[live]["questions"][0]["tag"] == s["questionType"], f"{s['id']} q0 type", "coverage")
    ok(any(sv["anchor"] and any(q.get("n") and not isinstance(sv["raw_questions"][k][2], list)
                                for k, q in enumerate(sv["questions"])) for sv in surveys.values()),
       "an external-content survey with option_count exists", "coverage")

    sv = v["sealed"]
    for t in sv["expectedTallies"]:
        compare(t, (bytes.fromhex(t["surveyRef"][0]), t["surveyRef"][1]), True, "sealed after reveal")
    for t in sv["expectedTalliesGatewayReference"]:
        compare(t, (bytes.fromhex(t["surveyRef"][0]), t["surveyRef"][1]), False, "sealed gateway-reference")

    # summary
    print("check_vectors.py summary")
    for k in sorted(COUNT):
        print(f"  {k:14s} {COUNT[k]:5d} checks")
    print(f"  responses decided: {len(responses)}; surveys: {len(surveys)}; cancellations: {len(cancels)}; "
          f"governance variants: {len(v['governanceLink']['variants'])}; documents: {len(docs)}")
    if OFFLINE:
        print("  tlock round-trip: SKIPPED (--offline)")
    else:
        print(f"  tlock round-trip: {'OK' if reveal_ok else 'FAILED'} "
              f"({sum(1 for r in responses if r['sealed'] is not None and r['where'] in revealed)} decrypted against live "
              f"quicknet beacons; future-round ciphertext refused as too early)")
    if FAILS:
        print(f"FAILED: {len(FAILS)} mismatches")
        for f in FAILS[:60]:
            print("  - " + f)
        sys.exit(1)
    print(f"ALL OK: {sum(COUNT.values())} checks passed")


def round_published(rnd):
    """Quicknet round time = genesis + (round - 1) * period, against the local clock."""
    import time
    return 1692803367 + (rnd - 1) * 3 <= time.time()


if __name__ == "__main__":
    main()
