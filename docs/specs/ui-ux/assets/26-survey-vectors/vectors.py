#!/usr/bin/env python3
"""CIP-179 (spec version 5, metadata label 17) shared test vectors for 1694.io #562.

Writes vectors.json (machine-readable) and vectors.md (human-readable), plus the
off-chain documents under documents/ whose blake2b-256 hashes the payloads carry.

Dependencies: Python 3 standard library + cbor2. The one non-deterministic input,
the sealed (tlock) ciphertexts, is cached in sealed_ciphertexts.json; when a
needed ciphertext is missing the generator calls `node tlock.js encrypt` (needs
`npm install` in this directory) and caches it, so reruns are byte-identical.

    python3 vectors.py            # regenerate
    python3 check_vectors.py      # independent re-decode + re-tally
"""
from __future__ import annotations

import hashlib
import json
import os
import subprocess
import sys
from fractions import Fraction

import cbor2

HERE = os.path.dirname(os.path.abspath(__file__))
DOCS = os.path.join(HERE, "documents")
CACHE = os.path.join(HERE, "sealed_ciphertexts.json")

SPEC = 5
LABEL = 17
QUICKNET = bytes.fromhex("52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971")
QUICKNET_GENESIS = 1692803367
QUICKNET_PERIOD = 3

# ---------------------------------------------------------------- chain model
# Mainnet Shelley-era slot arithmetic (432000-slot epochs, 1 slot = 1 s).
SHELLEY_SLOT, SHELLEY_EPOCH, SHELLEY_TIME, EPOCH_LEN = 4492800, 208, 1596059091, 432000


def epoch_of(slot: int) -> int:
    return SHELLEY_EPOCH + (slot - SHELLEY_SLOT) // EPOCH_LEN


def slot_at(epoch: int, offset: int = 0) -> int:
    return SHELLEY_SLOT + (epoch - SHELLEY_EPOCH) * EPOCH_LEN + offset


def drand_round_at(posix: int) -> int:
    """First quicknet round published at or after `posix`."""
    return -(-(posix - QUICKNET_GENESIS) // QUICKNET_PERIOD) + 1


END_EPOCH = 660          # every survey closes at the end of epoch 660
DEF_EPOCH = 650          # definitions are included in epoch 650
ROLE_NAMES = {0: "DRep", 1: "SPO", 2: "CC", 3: "Stakeholder", 4: "Keyholder"}
TYPE_NAMES = {0: "custom", 1: "single-choice", 2: "multi-select", 3: "ranking",
              4: "numeric-range", 5: "points-allocation", 6: "rating"}

# ------------------------------------------------------------- fake identities


def tx_id(group: int, n: int) -> bytes:
    """32-byte fake tx id: c179 | group | n | 28 zero bytes."""
    return bytes([0xC1, 0x79, group, n]) + bytes(28)


def key(prefix: int, idx: int) -> bytes:
    """28-byte fake key hash: 27 x prefix | idx."""
    return bytes([prefix]) * 27 + bytes([idx])


OWNER = key(0xCD, 0xCD)            # cdcd...cd, survey owner everywhere
DREP = {i: key(0xD0, i) for i in range(1, 8)}
STAKE = {i: key(0x5A, i) for i in range(1, 8)}
SPO_COLD = key(0x50, 1)
BAD = {i: key(0xEE, i) for i in range(1, 32)}   # credentials used by invalid vectors


def cred(h: bytes, script: bool = False) -> list:
    return [1 if script else 0, h]


# ------------------------------------------------------------ CBOR + chunking


def chunk_text(s: str):
    """bounded_text when <= 64 UTF-8 bytes, else an array of <= 64-byte chunks."""
    raw = s.encode()
    if len(raw) <= 64:
        return s
    out, cur = [], b""
    for ch in s:
        b = ch.encode()
        if len(cur) + len(b) > 64:
            out.append(cur.decode())
            cur = b""
        cur += b
    out.append(cur.decode())
    return out


def chunk_bytes(b: bytes):
    return b if len(b) <= 64 else [b[i:i + 64] for i in range(0, len(b), 64)]


def canon(v):
    """Deterministic shape: map keys sorted by their encoded bytes (RFC 8949 4.2.1)."""
    if isinstance(v, dict):
        items = sorted(((canon(k), canon(x)) for k, x in v.items()), key=lambda kv: cbor2.dumps(kv[0]))
        return dict(items)
    if isinstance(v, list):
        return [canon(x) for x in v]
    return v


def enc(v) -> bytes:
    return cbor2.dumps(canon(v))


def to_json(v):
    """CIP-179 test-vector JSON style: int map keys as strings, bytes as lowercase hex."""
    if isinstance(v, dict):
        return {str(k): to_json(x) for k, x in canon(v).items()}
    if isinstance(v, list):
        return [to_json(x) for x in v]
    if isinstance(v, bytes):
        return v.hex()
    return v


def blake2b_256(b: bytes) -> bytes:
    return hashlib.blake2b(b, digest_size=32).digest()


def write_doc(name: str, obj) -> tuple[str, bytes]:
    os.makedirs(DOCS, exist_ok=True)
    raw = (json.dumps(obj, indent=2, ensure_ascii=False) + "\n").encode()
    with open(os.path.join(DOCS, name), "wb") as f:
        f.write(raw)
    return f"documents/{name}", raw


DOCUMENTS: list[dict] = []


def document(name: str, uri: str, obj, purpose: str) -> list:
    """Write an off-chain document and return its content_anchor [uri, blake2b-256]."""
    path, raw = write_doc(name, obj)
    h = blake2b_256(raw)
    DOCUMENTS.append({"path": path, "uri": uri, "blake2b256": h.hex(), "bytes": len(raw), "purpose": purpose})
    return [chunk_text(uri), h]


# ------------------------------------------------------------ payload builders


def definition(title, description, roles, questions, *, end_epoch=END_EPOCH, mode=None, anchor=None):
    questions = [[q[0], chunk_text(q[1])] + q[2:] if isinstance(q[1], str) else q for q in questions]
    d = {0: SPEC, 1: cred(OWNER), 2: chunk_text(title), 3: chunk_text(description),
         4: roles, 5: end_epoch, 6: mode or [0], 7: questions}
    if anchor is not None:
        d[8] = anchor
    return d


def response(survey_ref, role, credential, answers, rationale=None):
    r = {0: SPEC, 1: survey_ref, 2: role, 3: credential, 4: answers}
    if rationale is not None:
        r[5] = rationale
    return r


AUX_PROMPT = "Have you read the background brief?"


def aux_single(required_flag=None, external=False):
    q = [1, "" if external else AUX_PROMPT, 2 if external else ["Yes", "No"]]
    if required_flag is not None:
        q.append(required_flag)
    return q


# ------------------------------------------------------------- reference model
# The generator's own validator/tally. check_vectors.py re-implements both
# independently from the CBOR bytes.


def q_info(q):
    tag = q[0]
    info = {"tag": tag}
    if tag == 0:
        info["required"] = len(q) > 3 and q[3] == 1
    elif tag in (1,):
        info.update(count=len(q[2]) if isinstance(q[2], list) else q[2], required=len(q) > 3 and q[3] == 1)
    elif tag in (2, 3):
        info.update(count=len(q[2]) if isinstance(q[2], list) else q[2], min=q[3], max=q[4],
                    required=len(q) > 5 and q[5] == 1)
    elif tag == 4:
        c = q[2]
        info.update(min=c[0], max=c[1], step=c[2] if len(c) > 2 else None, required=len(q) > 3 and q[3] == 1)
    elif tag == 5:
        info.update(count=len(q[2]) if isinstance(q[2], list) else q[2], budget=q[3],
                    required=len(q) > 4 and q[4] == 1)
    elif tag == 6:
        s = q[3]
        if isinstance(s, list) and all(isinstance(x, str) for x in s):
            scale = ("labels", len(s))
        elif isinstance(s, list):
            scale = ("grid", s[0], s[1], s[2] if len(s) > 2 else None)
        else:
            scale = ("count", s)
        info.update(count=len(q[2]) if isinstance(q[2], list) else q[2], scale=scale,
                    require_all=q[4] == 1, required=len(q) > 5 and q[5] == 1)
    return info


def rating_ok(r, scale):
    if scale[0] == "grid":
        _, lo, hi, st = scale
        return lo <= r <= hi and (st is None or (r - lo) % st == 0)
    return 0 <= r < scale[1]


def answer_problem(a, qi):
    tag, _, v = a
    if tag != qi["tag"]:
        return "wrong_answer_tag"
    n = qi.get("count", 0)

    def fit(idx):
        return len(set(idx)) == len(idx) and all(i < n for i in idx)

    if tag == 1:
        return "invalid_option" if v >= n else None
    if tag in (2, 3):
        if not fit(v):
            return "invalid_option"
        if not qi["min"] <= len(v) <= qi["max"]:
            return "selection_count"
        return None
    if tag == 4:
        if not qi["min"] <= v <= qi["max"]:
            return "numeric_out_of_range"
        if qi["step"] and (v - qi["min"]) % qi["step"]:
            return "numeric_step"
        return None
    if tag == 5:
        if not fit([o for o, _ in v]):
            return "invalid_option"
        return "points_budget" if sum(p for _, p in v) != qi["budget"] else None
    if tag == 6:
        if not fit([o for o, _ in v]):
            return "invalid_option"
        if not all(rating_ok(r, qi["scale"]) for _, r in v):
            return "rating_out_of_scale"
        if qi["require_all"] and len(v) != n:
            return "rating_incomplete"
    return None


def answers_problem(answers, qinfos):
    qs = [a[1] for a in answers]
    if len(set(qs)) != len(qs):
        return "duplicate_question"
    for a in answers:
        if a[1] >= len(qinfos):
            return "unknown_question"
        p = answer_problem(a, qinfos[a[1]])
        if p:
            return p
    if any(qi["required"] and i not in qs for i, qi in enumerate(qinfos)):
        return "missing_required"
    return None


# ------------------------------------------------------------------ registry
SURVEYS: dict[tuple, dict] = {}       # (txid, idx) -> {"def", "tx", "cancelled_by", "links"}
TXS: list[dict] = []                  # every transaction, chain order assigned at build time
ACTIONS: dict[str, dict] = {}         # "txid#ix" -> action info


class Tx:
    def __init__(self, group, n, epoch, offset, tx_index, kind, payload_items, *, signers=(), votes=(),
                 description="", label=""):
        self.id = tx_id(group, n)
        self.slot = slot_at(epoch, offset)
        self.tx_index = tx_index
        self.kind = kind
        self.items = payload_items          # list of dicts (definitions/responses) or survey_refs
        self.signers = list(signers)
        self.votes = list(votes)            # [{"voterTag", "credential", "action"}]
        self.description = description
        self.label = label
        self.item_meta: list[dict] = [{} for _ in payload_items]

    @property
    def payload(self):
        return [{"definitions": 0, "responses": 1, "cancellations": 2}[self.kind], self.items]

    def context(self):
        ctx = {"txId": self.id.hex(), "slot": self.slot, "epoch": epoch_of(self.slot),
               "txIndexInBlock": self.tx_index,
               "requiredSigners": [s.hex() for s in self.signers]}
        if self.votes:
            ctx["votingProcedures"] = [
                {"voter": {"tag": v["voterTag"], "role": {0: 2, 1: 2, 2: 0, 3: 0, 4: 1}[v["voterTag"]],
                           "credential": to_json(v["credential"])},
                 "procedures": [{"govActionId": {"txId": v["action"].split("#")[0],
                                                 "govActionIx": int(v["action"].split("#")[1])},
                                 "vote": v.get("vote", "yes")}]}
                for v in self.votes]
        return ctx

    def encoded(self):
        payload = self.payload
        meta = {LABEL: payload}
        return {"payloadJson": to_json(meta), "metadataCborHex": enc(meta).hex(), "payloadCborHex": enc(payload).hex()}


def register_definitions(tx: Tx):
    for i, d in enumerate(tx.items):
        SURVEYS[(tx.id, i)] = {"def": d, "tx": tx, "cancelled_by": None}
        tx.item_meta[i] = {"surveyRef": [tx.id.hex(), i], "ownerProof": "owner key hash in requiredSigners",
                           "expected": {"valid": True}}


def register_cancellation(tx: Tx):
    for i, ref in enumerate(tx.items):
        s = SURVEYS[(ref[0], ref[1])]
        owner = s["def"][1]
        proven = owner[0] == 0 and owner[1] in tx.signers
        in_time = epoch_of(tx.slot) <= s["def"][5]
        effective = proven and in_time
        if effective:
            s["cancelled_by"] = tx
        tx.item_meta[i] = {"surveyRef": [ref[0].hex(), ref[1]],
                           "ownerProof": ("owner key hash %s in requiredSigners" % owner[1].hex()) if proven
                           else "owner key hash NOT in requiredSigners (signed by someone else)",
                           "expected": {"effective": effective,
                                        "reason": None if effective else ("no_owner_proof" if not proven else "after_end_epoch")}}


def resp_meta(tx: Tx, i: int, *, held=True, held_end=True, intended=None, note=""):
    tx.item_meta[i].update({"responseIndex": i, "roleHeldAtInclusion": held, "roleHeldAtEndEpoch": held_end,
                            "intendedReason": intended, "note": note})


def decide(tx: Tx, i: int, *, revealed: bool):
    """Mirror of the gateway's decide() check order. Returns (counted, reason, proof)."""
    r = tx.items[i]
    m = tx.item_meta[i]
    ref = (r[1][0], r[1][1])
    if ref[0] == tx.id:
        return False, "self_reference", None
    s = SURVEYS.get(ref)
    if s is None:
        return False, "survey_not_found", None
    d = s["def"]
    if s["cancelled_by"] is not None:
        return False, "survey_cancelled", None
    if epoch_of(tx.slot) > d[5]:
        return False, "after_end_epoch", None
    if r[2] not in d[4]:
        return False, "role_not_eligible", None
    sealed_survey = d[6][0] == 1
    sealed_resp = not isinstance(r[4], list) or not r[4] or not isinstance(r[4][0], list)
    if sealed_survey != sealed_resp:
        return False, "answer_shape_mismatch", None
    answers = r[4] if not sealed_resp else (m["sealed"]["answers"] if revealed and m["sealed"]["revealable"] else None)
    qinfos = [q_info(q) for q in d[7]]
    if answers is not None:
        p = answers_problem(answers, qinfos)
        if p:
            return False, p, None
    linked = {a for a, info in ACTIONS.items() if info["linked_to"] == ref}
    voter_role = {0: 2, 1: 2, 2: 0, 3: 0, 4: 1}
    binding = any(v["credential"] == r[3] and voter_role[v["voterTag"]] == r[2] and v["action"] in linked
                  for v in tx.votes)
    proof = "vote_binding" if binding else ("required_signers" if r[3][0] == 0 and r[3][1] in tx.signers else None)
    if proof is None:
        return False, "no_proof", None
    if not m["roleHeldAtInclusion"]:
        return False, "role_not_held", proof
    if sealed_resp and answers is None:
        return False, "sealed_not_revealed", proof
    if not m["roleHeldAtEndEpoch"]:
        return False, "role_lost_at_end_epoch", proof
    return True, None, proof


# ------------------------------------------------------------------ tallies


def median_str(vals):
    v = sorted(vals)
    n = len(v)
    if n == 0:
        return None
    m = Fraction(v[n // 2]) if n % 2 else Fraction(v[n // 2 - 1] + v[n // 2], 2)
    if m.denominator == 1:
        return str(m.numerator)
    return ("-" if m < 0 else "") + f"{abs(m.numerator) // 2}.5"


def tally_question(qi, answers_list):
    """answers_list: list of (credential_hex, answer or None) for winning responses of one role."""
    present = [(c, a) for c, a in answers_list if a is not None]
    out = {"tag": qi["tag"], "type": TYPE_NAMES[qi["tag"]], "respondents": len(answers_list),
           "answered": len(present), "abstain": len(answers_list) - len(present)}
    n = qi.get("count")
    vals = [a[2] for _, a in present]
    if qi["tag"] == 0:
        out["values"] = [{"credential": c, "valueJson": to_json(a[2]), "valueCborHex": enc(a[2]).hex()} for c, a in present]
    elif qi["tag"] == 1:
        out["optionCounts"] = [sum(1 for v in vals if v == o) for o in range(n)]
    elif qi["tag"] == 2:
        out["optionCounts"] = [sum(1 for v in vals if o in v) for o in range(n)]
        out["noneSelected"] = sum(1 for v in vals if len(v) == 0)
    elif qi["tag"] == 3:
        out["firstPreference"] = [sum(1 for v in vals if v[0] == o) for o in range(n)]
        out["rankedCount"] = [sum(1 for v in vals if o in v) for o in range(n)]
        M = [[0] * n for _ in range(n)]
        for v in vals:
            pos = {o: k for k, o in enumerate(v)}
            for i in range(n):
                for j in range(n):
                    if i != j and i in pos and (j not in pos or pos[i] < pos[j]):
                        M[i][j] += 1
        out["pairwise"] = M
    elif qi["tag"] == 4:
        out.update(count=len(vals), min=min(vals) if vals else None, max=max(vals) if vals else None,
                   sum=sum(vals), median=median_str(vals))
    elif qi["tag"] == 5:
        out["pointsTotal"] = [sum(p for v in vals for o, p in v if o == k) for k in range(n)]
    elif qi["tag"] == 6:
        per = []
        for k in range(n):
            rs = [r for v in vals for o, r in v if o == k]
            dist = {}
            for r in sorted(rs):
                dist[str(r)] = dist.get(str(r), 0) + 1
            per.append({"option": k, "rated": len(rs), "sum": sum(rs), "distribution": dist})
        out["options"] = per
    return out


def all_response_items():
    for tx in TXS:
        if tx.kind == "responses":
            for i in range(len(tx.items)):
                yield tx, i


def position(tx, i):
    return (tx.slot, tx.tx_index, i)


def survey_tally(ref, *, revealed=True):
    s = SURVEYS[ref]
    d = s["def"]
    audit, counted = [], []
    for tx, i in sorted(all_response_items(), key=lambda ti: position(*ti)):
        r = tx.items[i]
        if (r[1][0], r[1][1]) != ref:
            continue
        ok, reason, proof = decide(tx, i, revealed=revealed)
        entry = {"txId": tx.id.hex(), "responseIndex": i, "slot": tx.slot, "txIndexInBlock": tx.tx_index,
                 "role": r[2], "credential": to_json(r[3]), "counted": ok, "reason": reason, "proof": proof}
        audit.append(entry)
        if ok:
            counted.append((tx, i, entry))
    winners = {}
    for tx, i, entry in counted:
        k = (tx.items[i][2], tx.items[i][3][0], tx.items[i][3][1])
        if k not in winners or position(tx, i) > position(*winners[k][:2]):
            winners[k] = (tx, i, entry)
    win_ids = {id(w[2]) for w in winners.values()}
    for e in audit:
        e["wins"] = id(e) in win_ids
        if e["counted"] and not e["wins"]:
            e["supersededBy"] = next(f"{w[0].id.hex()}#{w[1]}" for k, w in winners.items()
                                     if k == (e["role"], e["credential"][0], bytes.fromhex(e["credential"][1])))
    qinfos = [q_info(q) for q in d[7]]
    by_role = {}
    for role in sorted(set(d[4])):
        rows = sorted((w for k, w in winners.items() if k[0] == role), key=lambda w: position(w[0], w[1]))
        ans_lists = []
        for qi_idx, qi in enumerate(qinfos):
            lst = []
            for tx, i, _ in rows:
                r = tx.items[i]
                answers = r[4] if isinstance(r[4], list) and r[4] and isinstance(r[4][0], list) else tx.item_meta[i]["sealed"]["answers"]
                a = next((a for a in answers if a[1] == qi_idx), None)
                lst.append((to_json(r[3])[1], a))
            ans_lists.append(tally_question(qi, lst))
        by_role[str(role)] = {"roleName": ROLE_NAMES[role], "respondents": len(rows), "questions": ans_lists}
    status = "cancelled" if s["cancelled_by"] is not None else "active"
    out = {"surveyRef": [ref[0].hex(), ref[1]], "status": status, "audit": audit}
    if status == "active":
        out["byRole"] = by_role
    else:
        out["cancelledBy"] = s["cancelled_by"].id.hex()
    return out


# ================================================================= the vectors
SETS: list[dict] = []
INVALID: list[dict] = []


def new_set(tag, group, title, description, roles, q0, aux, *, anchor=None, draft_anchor=None, title1=None,
            external=False):
    qs = [q0, aux]
    d0 = definition(title, description, roles, qs, anchor=anchor)
    d1 = definition("" if external else (title1 or title + " (draft, withdrawn)"),
                    "" if external else "Superseded draft; cancelled by its owner.", roles, [q0],
                    anchor=draft_anchor or anchor)
    tdef = Tx(group, 0, DEF_EPOCH, 3600, 4, "definitions", [d0, d1], signers=[OWNER],
              description="Survey definitions: index 0 is the live survey, index 1 is a draft that gets cancelled.",
              label="definitions")
    TXS.append(tdef)
    register_definitions(tdef)
    s = {"id": f"q{tag}-{TYPE_NAMES[tag]}", "questionType": tag, "group": group, "defTx": tdef,
         "txs": [tdef], "live": (tdef.id, 0), "draft": (tdef.id, 1)}
    SETS.append(s)
    return s


def add_resp_tx(s, n, epoch, offset, tx_index, responses, *, signers=None, votes=(), description="", metas=None):
    tx = Tx(s["group"], n, epoch, offset, tx_index, "responses", responses,
            signers=signers if signers is not None else [r[3][1] for r in responses],
            votes=votes, description=description, label=f"responses-{n}")
    for i in range(len(responses)):
        resp_meta(tx, i, **((metas or {}).get(i, {})))
    TXS.append(tx)
    s["txs"].append(tx)
    return tx


def add_cancel_tx(s, n, epoch, refs, signers, description):
    tx = Tx(s["group"], n, epoch, 7200, 1, "cancellations", [[r[0], r[1]] for r in refs], signers=signers,
            description=description, label=f"cancellation-{n}")
    TXS.append(tx)
    s["txs"].append(tx)
    register_cancellation(tx)
    return tx


def R(s, role, h, answers, rationale=None, ref=None):
    return response(list(ref or s["live"]), role, cred(h), answers, rationale)


def build_sets():
    # ---------------------------------------------------------------- custom (0)
    method_anchor = document(
        "custom-method-roadmap-order.schema.json",
        "https://vectors.example.invalid/cip179/v5/custom-method-roadmap-order.schema.json",
        {"$schema": "https://json-schema.org/draft/2020-12/schema",
         "title": "CIP-179 custom method: roadmap ordering (test vector)",
         "description": "Answer value is a metadatum map {\"order\": [i0, i1, i2]}: a permutation of the option indices 0..2 "
                        "(Plutus, Ledger, Tooling), most preferred first; optional \"note\" text <= 64 bytes.",
         "type": "object",
         "properties": {"order": {"type": "array", "items": {"enum": [0, 1, 2]}, "minItems": 3, "maxItems": 3,
                                  "uniqueItems": True},
                        "note": {"type": "string", "maxLength": 64}},
         "required": ["order"], "additionalProperties": False},
        "Custom-method schema for the tag-0 question (q0-custom).")
    s = new_set(0, 0xA0, "Roadmap ordering (custom method)",
                "Order three roadmap items with an externally specified method; the answer format is defined "
                "by the anchored JSON schema.", [0, 3],
                [0, "Order the roadmap items as described by the method schema.", method_anchor, 1],
                aux_single())
    add_resp_tx(s, 1, 651, 1000, 2, [R(s, 0, DREP[1], [[0, 0, {"order": [2, 0, 1]}], [1, 1, 0]])])
    add_resp_tx(s, 2, 652, 1000, 0, [R(s, 0, DREP[2], [[0, 0, {"order": [0, 1, 2]}]])],
                metas={0: {"note": "abstains on q1 (optional); q0 is required"}})
    add_resp_tx(s, 3, 652, 5000, 3, [R(s, 3, STAKE[1], [[0, 0, {"order": [1, 2, 0]}], [1, 1, 1]])])
    add_resp_tx(s, 4, 653, 1000, 1, [R(s, 3, STAKE[2], [[0, 0, {"order": [0, 2, 1]}], [1, 1, 0]])],
                metas={0: {"note": "older response of Stakeholder 5a..02; superseded"}})
    add_resp_tx(s, 5, 653, 2000, 0, [R(s, 3, STAKE[3], [[0, 0, {"order": [2, 1, 0]}], [1, 1, 0]])])
    add_resp_tx(s, 6, 656, 1000, 5, [R(s, 3, STAKE[2], [[0, 0, {"note": "changed after the town hall", "order": [1, 0, 2]}]])],
                metas={0: {"note": "latest response of Stakeholder 5a..02 wins (replaces q0 and q1 in full: q1 now abstain)"}})
    add_cancel_tx(s, 7, 651, [s["draft"]], [OWNER], "Owner cancels the draft survey (index 1).")

    # ---------------------------------------------------------- single-choice (1)
    s = new_set(1, 0xA1, "Plomin follow-up delivery window",
                "Signal the preferred delivery window for the Plomin follow-up hard fork. Answering is optional; "
                "omitting the question records an abstain.", [0, 3],
                [1, "Which delivery window do you prefer for the Plomin follow-up hard fork?",
                 ["Q1 2027", "Q2 2027", "Q3 2027", "Defer"]],
                aux_single(required_flag=0))
    add_resp_tx(s, 1, 651, 1000, 0, [R(s, 0, DREP[1], [[1, 0, 1], [1, 1, 0]])])
    add_resp_tx(s, 2, 652, 1000, 0, [R(s, 0, DREP[2], [[1, 0, 0]])],
                metas={0: {"note": "older response of DRep d0..02; superseded"}})
    add_resp_tx(s, 3, 652, 9000, 1, [R(s, 3, STAKE[1], [[1, 0, 1], [1, 1, 0]]),
                                     R(s, 3, STAKE[2], [[1, 1, 0]])],
                metas={1: {"note": "abstains on q0 (not required): answers only q1"}})
    add_resp_tx(s, 4, 655, 1000, 2, [R(s, 0, DREP[2], [[1, 1, 1], [1, 0, 2]])],
                metas={0: {"note": "latest response of DRep d0..02 wins; answer items out of question order is fine"}})
    add_resp_tx(s, 5, 655, 4000, 0, [R(s, 3, DREP[1], [[1, 0, 3]])],
                metas={0: {"note": "same key hash as DRep d0..01 but claiming Stakeholder: a separate identity tuple"}})
    # vote-binding response (proof via mechanism B on the linked action, no required signer)
    add_resp_tx(s, 6, 656, 1000, 0, [R(s, 0, DREP[3], [[1, 0, 1]])], signers=[],
                votes=[{"voterTag": 2, "credential": cred(DREP[3]), "action": "LINKED_ACTION"}],
                metas={0: {"note": "no required signer; proven by a vote on the linked governance action (mechanism B)"}})
    add_cancel_tx(s, 7, 651, [s["draft"]], [OWNER], "Owner cancels the draft survey (index 1).")
    add_cancel_tx(s, 8, 652, [s["live"]], [STAKE[1]],
                  "NOT effective: tries to cancel the live survey (index 0) but is signed by 5a..01, not the owner.")

    # ----------------------------------------------------------- multi-select (2)
    s = new_set(2, 0xA2, "Dijkstra CIP acceptability",
                "Which candidate CIPs do you deem acceptable for the Dijkstra hard fork? "
                "Selecting none is a valid answer; omitting the question is an abstain.", [0, 3],
                [2, "Which CIPs are acceptable for Dijkstra?", ["CIP-0108", "CIP-0119", "CIP-0136", "CIP-0149"], 0, 3],
                aux_single())
    add_resp_tx(s, 1, 651, 1000, 0, [R(s, 0, DREP[1], [[2, 0, [0, 2]], [1, 1, 0]])])
    add_resp_tx(s, 2, 651, 2000, 1, [R(s, 0, DREP[2], [[2, 0, []]])],
                metas={0: {"note": "present, empty selection: 'none selected' (min_selections = 0), not an abstain"}})
    add_resp_tx(s, 3, 652, 1000, 0, [R(s, 3, STAKE[1], [[2, 0, [3, 1, 2]], [1, 1, 1]])])
    add_resp_tx(s, 4, 652, 2000, 0, [R(s, 3, STAKE[2], [[1, 1, 0]])],
                metas={0: {"note": "abstains on q0"}})
    add_resp_tx(s, 5, 653, 1000, 0, [R(s, 3, STAKE[3], [[2, 0, [2]]])],
                metas={0: {"note": "older response of Stakeholder 5a..03; superseded"}})
    add_resp_tx(s, 6, 653, 1000, 1, [R(s, 3, STAKE[3], [[2, 0, [0, 2]], [1, 1, 0]])],
                metas={0: {"note": "same slot, later txIndexInBlock: this one wins"}})
    add_cancel_tx(s, 7, 651, [s["draft"]], [OWNER], "Owner cancels the draft survey (index 1).")

    # ---------------------------------------------------------------- ranking (3)
    rationale = document("rationale-ranking-drep-d0-01.json",
                         "ipfs://bafy-cip179-vectors-rationale-ranking-drep-d0-01-fake-cid-not-pinned",
                         {"@context": "https://github.com/cardano-foundation/CIPs/blob/master/CIP-0100/cip-0100.common.jsonld",
                          "hashAlgorithm": "blake2b-256",
                          "body": {"comment": "Audits first: they gate everything else."}, "authors": []},
                         "Voter rationale (response key 5) on the ranking set; informational only.")
    s = new_set(3, 0xA3, "Treasury priority ranking",
                "Rank up to three treasury priorities, most preferred first.", [0, 3],
                [3, "Rank the treasury priorities (most preferred first).",
                 ["Audits", "Tooling", "Education", "Marketing"], 1, 3, 1],
                aux_single())
    add_resp_tx(s, 1, 651, 1000, 0, [R(s, 0, DREP[1], [[3, 0, [0, 1, 2]], [1, 1, 0]], rationale=rationale)],
                metas={0: {"note": "carries a voter rationale anchor (key 5); no effect on validation or tally"}})
    add_resp_tx(s, 2, 651, 3000, 0, [R(s, 0, DREP[2], [[3, 0, [1, 0]], [1, 1, 0]])])
    add_resp_tx(s, 3, 652, 1000, 0, [R(s, 0, DREP[3], [[3, 0, [3]], [1, 1, 1]])])
    add_resp_tx(s, 4, 652, 3000, 0, [R(s, 3, STAKE[1], [[3, 0, [2, 0, 3]]])],
                metas={0: {"note": "abstains on q1"}})
    add_resp_tx(s, 5, 653, 1000, 0, [R(s, 3, STAKE[2], [[3, 0, [0, 2]], [1, 1, 0]])],
                metas={0: {"note": "older response of Stakeholder 5a..02; superseded"}})
    add_resp_tx(s, 6, 657, 1000, 0, [R(s, 3, STAKE[2], [[3, 0, [1, 3, 0]], [1, 1, 1]])],
                metas={0: {"note": "latest response of Stakeholder 5a..02 wins"}})
    add_cancel_tx(s, 7, 651, [s["draft"]], [OWNER], "Owner cancels the draft survey (index 1).")

    # ---------------------------------------------------------- numeric-range (4)
    s = new_set(4, 0xA4, "minFeeA adjustment",
                "Preferred change to the minFeeA protocol parameter, in lovelace per byte, between -50 and +50 "
                "in steps of 5. Answering is optional.", [0, 3],
                [4, "Preferred change to minFeeA (lovelace/byte)?", [-50, 50, 5]],
                aux_single())
    add_resp_tx(s, 1, 651, 1000, 0, [R(s, 0, DREP[1], [[4, 0, -45], [1, 1, 0]])])
    add_resp_tx(s, 2, 651, 2000, 0, [R(s, 0, DREP[2], [[4, 0, 10]])])
    add_resp_tx(s, 3, 652, 1000, 0, [R(s, 0, DREP[3], [[4, 0, 25], [1, 1, 1]])])
    add_resp_tx(s, 4, 652, 2000, 0, [R(s, 3, STAKE[1], [[4, 0, -45]])])
    add_resp_tx(s, 5, 653, 1000, 0, [R(s, 3, STAKE[2], [[4, 0, 50]]), R(s, 3, STAKE[2], [[4, 0, 10], [1, 1, 0]])],
                metas={0: {"note": "two responses from 5a..02 batched in one tx; responseIndex 0 is superseded"},
                       1: {"note": "responseIndex 1 in the same tx wins"}})
    add_resp_tx(s, 6, 653, 2000, 0, [R(s, 3, STAKE[3], [[1, 1, 1]])], metas={0: {"note": "abstains on q0"}})
    add_cancel_tx(s, 7, 651, [s["draft"]], [OWNER], "Owner cancels the draft survey (index 1).")

    # ------------------------------------------- points-allocation (5), external
    pres = {"specVersion": 5, "kind": "cardano-survey-presentation",
            "title": "Dijkstra budget allocation",
            "description": "Allocate 100 priority points across the proposed Dijkstra work streams.",
            "questions": [
                {"prompt": "Allocate 100 points across these work streams.",
                 "options": ["Ledger simplification", "Governance UX", "Committee tooling", "Developer experience"]},
                {"prompt": AUX_PROMPT, "options": ["Yes", "No"]}]}
    pres_anchor = document("q5-points-presentation.json",
                           "ipfs://bafy-cip179-vectors-q5-points-presentation-fake-cid-not-pinned", pres,
                           "External presentation document (key 8) for the live q5-points-allocation survey.")
    draft_pres = dict(pres, title="Dijkstra budget allocation (draft, withdrawn)",
                      description="Superseded draft; cancelled by its owner.", questions=pres["questions"][:1])
    draft_anchor = document("q5-points-draft-presentation.json",
                            "ipfs://bafy-cip179-vectors-q5-points-draft-presentation-fake-cid-not-pinned", draft_pres,
                            "External presentation document (key 8) for the cancelled draft survey of q5.")
    s = new_set(5, 0xA5, "", "", [0, 1, 3], [5, "", 4, 100, 1], aux_single(external=True),
                anchor=pres_anchor, draft_anchor=draft_anchor, external=True)
    add_resp_tx(s, 1, 651, 1000, 0, [R(s, 0, DREP[1], [[5, 0, [[0, 50], [1, 30], [3, 20]]], [1, 1, 0]])])
    add_resp_tx(s, 2, 651, 2000, 0, [R(s, 0, DREP[2], [[5, 0, [[2, 100]]], [1, 1, 0]])])
    add_resp_tx(s, 3, 652, 1000, 0, [R(s, 3, STAKE[1], [[5, 0, [[0, 25], [1, 25], [2, 25], [3, 25]]], [1, 1, 1]])])
    add_resp_tx(s, 4, 652, 2000, 0, [R(s, 3, STAKE[2], [[5, 0, [[3, 40], [1, 60]]]])],
                metas={0: {"note": "abstains on q1; pairs need not be in option order"}})
    add_resp_tx(s, 5, 653, 1000, 0, [R(s, 3, STAKE[3], [[5, 0, [[0, 100]]], [1, 1, 1]])],
                metas={0: {"note": "older response of Stakeholder 5a..03; superseded"}})
    add_resp_tx(s, 6, 658, 1000, 0, [R(s, 3, STAKE[3], [[5, 0, [[0, 10], [2, 0], [3, 90]]], [1, 1, 0]])],
                metas={0: {"note": "latest response of 5a..03 wins; an explicit 0-point pair is allowed"}})
    add_cancel_tx(s, 7, 651, [s["draft"]], [OWNER], "Owner cancels the draft survey (index 1).")

    # ----------------------------------------------------------------- rating (6)
    s = new_set(6, 0xA6, "Work stream ratings",
                "Rate every work stream from 1 (poor) to 5 (excellent); optionally rate clarity on a "
                "bad/average/good label scale.", [0, 3],
                [6, "Rate each work stream (1 = poor, 5 = excellent).", ["Ledger", "Governance UX", "Tooling"],
                 [1, 5], 1],
                [6, "How clear was each work stream's write-up?", ["Ledger", "Governance UX", "Tooling"],
                 ["bad", "average", "good"], 0, 0])
    add_resp_tx(s, 1, 651, 1000, 0, [R(s, 0, DREP[1], [[6, 0, [[0, 5], [1, 3], [2, 4]]], [6, 1, [[0, 2]]]])])
    add_resp_tx(s, 2, 651, 2000, 0, [R(s, 0, DREP[2], [[6, 0, [[0, 4], [1, 4], [2, 1]]]])])
    add_resp_tx(s, 3, 652, 1000, 0, [R(s, 3, STAKE[1], [[6, 0, [[2, 5], [0, 1], [1, 2]]], [6, 1, [[1, 2], [2, 0]]]])])
    add_resp_tx(s, 4, 652, 2000, 0, [R(s, 3, STAKE[2], [[6, 1, [[1, 0], [2, 1]]]])],
                metas={0: {"note": "abstains on q0 (not required); q1 rates a subset (require_all = 0)"}})
    add_resp_tx(s, 5, 653, 1000, 0, [R(s, 3, STAKE[3], [[6, 0, [[0, 1], [1, 1], [2, 1]]]])],
                metas={0: {"note": "older response of Stakeholder 5a..03; superseded"}})
    add_resp_tx(s, 6, 659, 1000, 0, [R(s, 3, STAKE[3], [[6, 0, [[0, 3], [1, 5], [2, 2]]], [6, 1, [[0, 1]]]])],
                metas={0: {"note": "latest response of 5a..03 wins"}})
    add_cancel_tx(s, 7, 651, [s["draft"]], [OWNER], "Owner cancels the draft survey (index 1).")


# ------------------------------------------------------------ governance link
GOV = {}


def build_governance():
    single = next(s for s in SETS if s["questionType"] == 1)
    ctx = json.load(open(os.path.join(HERE, "documents", "cip-0179.common.jsonld")))["@context"]
    survey_tx = single["live"][0].hex()

    def anchor_doc(name, title, link):
        body = {"title": title,
                "abstract": "Test-vector governance action that points at a CIP-179 survey.",
                "motivation": "Exercise CIP-179 governance-action linkage for 1694.io #562.",
                "rationale": "Delivery-window preferences are gathered in the linked CIP-179 survey.",
                "cip179": link}
        doc = {"@context": ctx, "hashAlgorithm": "blake2b-256", "authors": [], "body": body}
        path, raw = write_doc(name, doc)
        h = blake2b_256(raw)
        DOCUMENTS.append({"path": path, "uri": f"ipfs://bafy-cip179-vectors-{name[:-5]}-fake-cid-not-pinned",
                          "blake2b256": h.hex(), "bytes": len(raw), "purpose": f"CIP-108 governance anchor: {title}"})
        return path, h

    variants = []
    defs = [
        ("gov-anchor-linked.json", "Plomin follow-up timing (linked survey)", 1, 654, 6,
         {"specVersion": 5, "kind": "survey-link", "surveyTxId": survey_tx, "surveyIndex": 0},
         True, None, "Survey end_epoch 660 == action expiry epoch 660 (proposed 654 + govActionLifetime 6)."),
        ("gov-anchor-expiry-mismatch.json", "Plomin follow-up timing (expiry mismatch)", 2, 653, 6,
         {"specVersion": 5, "kind": "survey-link", "surveyTxId": survey_tx, "surveyIndex": 0},
         False, "end_epoch_mismatch", "Action expires after epoch 659 (653 + 6) but the survey's end_epoch is 660."),
        ("gov-anchor-missing-index.json", "Plomin follow-up timing (missing surveyIndex)", 3, 654, 6,
         {"specVersion": 5, "kind": "survey-link", "surveyTxId": survey_tx.upper()},
         False, "missing_survey_index", "surveyIndex is absent: a broken link, never a fallback to index 0. "
                                         "(surveyTxId is upper-case hex here; that alone would be fine.)"),
    ]
    for name, title, n, proposed, lifetime, link, ok, reason, note in defs:
        path, h = anchor_doc(name, title, link)
        aid = f"{tx_id(0xC0, n).hex()}#0"
        ACTIONS[aid] = {"linked_to": single["live"] if ok else None}
        variants.append({"id": name[:-5], "anchorPath": path, "anchorBlake2b256": h.hex(),
                         "action": {"govActionId": {"txId": tx_id(0xC0, n).hex(), "govActionIx": 0},
                                    "type": "InfoAction", "proposedInEpoch": proposed, "govActionLifetime": lifetime,
                                    "expiryEpoch": proposed + lifetime,
                                    "anchor": {"url": f"ipfs://bafy-cip179-vectors-{name[:-5]}-fake-cid-not-pinned",
                                               "dataHash": h.hex()}},
                         "body.cip179": link,
                         "expected": {"linked": ok, "reason": reason, "surveyStillValidStandalone": True},
                         "note": note})
    GOV["variants"] = variants
    GOV["survey"] = [survey_tx, 0]
    linked = variants[0]["action"]["govActionId"]
    GOV["linkedActionId"] = f"{linked['txId']}#0"
    # resolve the placeholder in the vote-binding response
    for tx in TXS:
        for v in tx.votes:
            if v["action"] == "LINKED_ACTION":
                v["action"] = GOV["linkedActionId"]
            elif v["action"] == "MISMATCH_ACTION":
                v["action"] = f"{variants[1]['action']['govActionId']['txId']}#0"


# ----------------------------------------------------------------- sealed
SEALED = {}


def tlock_encrypt(round_, plaintext: bytes) -> bytes:
    cache = json.load(open(CACHE)) if os.path.exists(CACHE) else {}
    k = f"{round_}:{plaintext.hex()}"
    if k not in cache:
        if "--no-encrypt" in sys.argv:
            sys.exit(f"missing cached ciphertext for {k}; run without --no-encrypt")
        out = subprocess.run(["node", os.path.join(HERE, "tlock.js"), "encrypt", str(round_), plaintext.hex()],
                             capture_output=True, text=True, check=True, cwd=HERE).stdout.strip().splitlines()[-1]
        cache[k] = out
        with open(CACHE, "w") as f:
            json.dump(cache, f, indent=1, sort_keys=True)
    return bytes.fromhex(cache[k])


def build_sealed():
    group = 0xB0
    reveal_round = drand_round_at(SHELLEY_TIME + (slot_at(END_EPOCH + 1) - SHELLEY_SLOT))
    future_round = drand_round_at(2082758400)  # 2036-01-01T00:00:00Z
    pad = 64
    qs = [[1, "Approve the Dijkstra budget envelope?", ["Approve", "Reject", "Needs revision"]],
          [4, "Preferred envelope size (million ada)?", [0, 300, 10]]]
    da = definition("Dijkstra budget envelope (sealed)",
                    "Sealed survey: answers are tlock-encrypted to Drand quicknet and readable by anyone once the "
                    "reveal round (end of epoch 660) publishes.",
                    [0, 3], qs, mode=[1, QUICKNET, reveal_round, pad])
    db = definition("Long-horizon sealed poll",
                    "Sealed survey whose reveal round is in 2036; its responses stay sealed_not_revealed.",
                    [0, 3], [qs[0]], mode=[1, QUICKNET, future_round, pad])
    tdef = Tx(group, 0, DEF_EPOCH, 3600, 4, "definitions", [da, db], signers=[OWNER],
              description="Sealed survey definitions: index 0 reveals at the end of epoch 660, index 1 in 2036.",
              label="definitions")
    TXS.append(tdef)
    register_definitions(tdef)
    s = {"id": "sealed", "group": group, "defTx": tdef, "txs": [tdef], "live": (tdef.id, 0), "future": (tdef.id, 1)}
    plan = [
        (1, 651, 0, DREP[1], [[1, 0, 0], [4, 1, 120]], s["live"], ""),
        (2, 652, 0, DREP[2], [[1, 0, 1]], s["live"], "abstains on q1"),
        (3, 653, 3, STAKE[1], [[1, 0, 0], [4, 1, 200]], s["live"], ""),
        (4, 654, 3, STAKE[2], [[1, 0, 2], [4, 1, 0]], s["live"],
         "plaintext CBOR ends in 0x00 (numeric answer 0): decoders must not strip trailing zero bytes"),
    ]
    for n, ep, role, h, answers, ref, note in plan:
        pt = enc(answers)
        padded = pt + bytes(max(0, pad - len(pt)))
        ct = tlock_encrypt(reveal_round if ref == s["live"] else future_round, padded)
        r = response(list(ref), role, cred(h), chunk_bytes(ct))
        tx = Tx(group, n, ep, 1000, 0, "responses", [r], signers=[h], label=f"responses-{n}",
                description="Sealed response (tlock ciphertext in key 4).")
        resp_meta(tx, 0, note=note)
        tx.item_meta[0]["sealed"] = {"answers": answers, "plaintextCborHex": pt.hex(), "paddedPlaintextHex": padded.hex(),
                                     "ciphertextBytes": len(ct), "revealable": True,
                                     "round": reveal_round}
        TXS.append(tx)
        s["txs"].append(tx)
    SEALED.update(set=s, reveal_round=reveal_round, future_round=future_round, padding=pad)


# --------------------------------------------------------------- invalid
def build_invalid():
    by_tag = {x["questionType"]: x for x in SETS}
    single, multi, rank, num, pts, rat = (by_tag[i] for i in (1, 2, 3, 4, 5, 6))
    n = [0]

    def inv(reason, target, role, h, answers, *, epoch=655, signers=None, votes=(), held=True, held_end=True,
            ref=None, note="", own_ref=False, sealed_answers=None, offset=None):
        n[0] += 1
        tid = tx_id(0xE0, n[0])
        survey_ref = [tid, 0] if own_ref else list(ref or target["live"])
        body = answers
        tx = Tx(0xE0, n[0], epoch, offset if offset is not None else 20000 + n[0], 0, "responses",
                [response(survey_ref, role, cred(h), body)],
                signers=[h] if signers is None else signers, votes=votes, label=reason,
                description=f"Invalid: {reason}")
        resp_meta(tx, 0, held=held, held_end=held_end, intended=reason, note=note)
        if sealed_answers is not None:
            pt = enc(sealed_answers)
            padded = pt + bytes(max(0, SEALED["padding"] - len(pt)))
            ct = tlock_encrypt(SEALED["future_round"], padded)
            tx.items[0][4] = chunk_bytes(ct)
            tx.item_meta[0]["sealed"] = {"answers": sealed_answers, "plaintextCborHex": pt.hex(),
                                         "paddedPlaintextHex": padded.hex(), "ciphertextBytes": len(ct),
                                         "revealable": False, "round": SEALED["future_round"]}
        TXS.append(tx)
        INVALID.append({"id": f"invalid-{n[0]:02d}-{reason}", "reason": reason, "tx": tx,
                        "target": target["id"] if target else None})

    ok1 = [[1, 0, 1]]
    inv("role_not_eligible", single, 1, SPO_COLD, ok1,
        note="SPO (role 1) is not in eligible_roles [0, 3]; the pool is registered and signs, so nothing else fails")
    inv("after_end_epoch", single, 0, BAD[2], ok1, epoch=661, note="included in epoch 661 > end_epoch 660")
    inv("survey_cancelled", single, 0, BAD[3], ok1, ref=single["draft"], epoch=651, offset=3000,
        note="targets the draft survey (index 1); included BEFORE the cancellation tx, still excluded: "
             "a cancelled survey is inactive as a whole")
    inv("missing_required", rank, 3, BAD[4], [[1, 1, 0]], note="ranking q0 is required (flag 1) and omitted")
    inv("wrong_answer_tag", num, 0, BAD[5], [[1, 0, 2]], note="single-choice answer item for numeric question 0")
    inv("points_budget", pts, 3, BAD[6], [[5, 0, [[0, 50], [1, 40]]], [1, 1, 0]], note="points sum to 90, budget 100")
    inv("selection_count", multi, 0, BAD[7], [[2, 0, [0, 1, 2, 3]]], note="4 selections > max_selections 3")
    inv("numeric_out_of_range", num, 0, DREP[1], [[4, 0, 55]], epoch=659,
        note="55 > max 50. Sent by DRep d0..01, who already has a counted response in q4: a later EXCLUDED "
             "response does not displace the earlier counted one")
    inv("numeric_step", num, 3, BAD[9], [[4, 0, 12]], note="(12 - (-50)) mod 5 = 2")
    inv("rating_out_of_scale", rat, 0, BAD[10], [[6, 0, [[0, 6], [1, 3], [2, 3]]]], note="rating 6 > grid max 5")
    inv("rating_incomplete", rat, 3, BAD[11], [[6, 0, [[0, 4], [1, 4]]]],
        note="q0 has require_all = 1 and 3 options; only 2 rated")
    inv("duplicate_question", single, 3, BAD[12], [[1, 0, 1], [1, 0, 2]], note="question 0 answered twice")
    inv("unknown_question", single, 3, BAD[13], [[1, 0, 1], [1, 5, 0]], note="question index 5 does not exist (2 questions)")
    inv("invalid_option", single, 0, BAD[14], [[1, 0, 4]], note="option 4 of a 4-option question (valid 0..3)")
    inv("no_proof", single, 0, BAD[15], ok1, signers=[],
        votes=[{"voterTag": 2, "credential": cred(BAD[15]), "action": "MISMATCH_ACTION"}],
        note="no required signer; the vote is on the action whose link FAILED (expiry mismatch), so it is not a binding")
    inv("role_not_held", single, 0, BAD[16], ok1, held=False, held_end=False,
        note="claims DRep but the credential is not a registered DRep at inclusion")
    inv("role_lost_at_end_epoch", single, 3, BAD[17], ok1, held=True, held_end=False,
        note="delegated stake at inclusion, none at the epoch-660 snapshot")
    inv("sealed_not_revealed", None, 0, BAD[18], None, ref=SEALED["set"]["future"],
        sealed_answers=[[1, 0, 0]], note="sealed survey whose quicknet round publishes in 2036")
    inv("self_reference", None, 0, BAD[19], ok1, own_ref=True,
        note="survey_ref points at the response's own transaction")


# ================================================================== output

def tx_json(tx: Tx):
    out = {"label": tx.label, "kind": tx.kind, "description": tx.description, "txContext": tx.context()}
    out.update(tx.encoded())
    items = []
    for i, meta in enumerate(tx.item_meta):
        m = {k: v for k, v in meta.items() if k != "sealed" and v not in (None, "")}
        if tx.kind == "responses":
            r = tx.items[i]
            m["role"] = r[2]
            m["roleName"] = ROLE_NAMES[r[2]]
            m["credential"] = to_json(r[3])
            m["surveyRef"] = to_json(r[1])
            m["position"] = {"slot": tx.slot, "txIndexInBlock": tx.tx_index, "responseIndex": i}
            if "sealed" in meta:
                sm = meta["sealed"]
                m["sealed"] = {"round": sm["round"], "answersJson": sm["answers"],
                               "plaintextCborHex": sm["plaintextCborHex"],
                               "paddedPlaintextHex": sm["paddedPlaintextHex"], "ciphertextBytes": sm["ciphertextBytes"],
                               "ciphertextChunks": len(r[4]) if isinstance(r[4], list) else 1}
            # gateway-reference decision (no decryption) and 1694.io decision (decrypt once the round published)
            g = decide(tx, i, revealed=False)
            a = decide(tx, i, revealed=True)
            m["expected"] = {"counted": a[0], "reason": a[1], "proof": a[2]}
            if g != a:
                m["expectedGatewayReference"] = {"counted": g[0], "reason": g[1], "proof": g[2],
                                                 "note": "the gateway reference never decrypts sealed answers"}
        items.append(m)
    out["items"] = items
    return out


def main():
    build_sets()
    build_sealed()
    build_invalid()
    build_governance()

    # self-assert the intended invalid reasons
    for v in INVALID:
        got = decide(v["tx"], 0, revealed=True)
        assert got[1] == v["reason"] and not got[0], (v["id"], got)

    TXS.sort(key=lambda t: (t.slot, t.tx_index))
    sets_out = []
    for s in SETS:
        tallies = [survey_tally(s["live"]), survey_tally(s["draft"])]
        sets_out.append({"id": s["id"], "questionType": s["questionType"], "typeName": TYPE_NAMES[s["questionType"]],
                         "surveys": [{"surveyRef": [s["live"][0].hex(), 0], "role": "live"},
                                     {"surveyRef": [s["draft"][0].hex(), 1], "role": "draft, cancelled"}],
                         "transactions": [tx_json(t) for t in sorted(s["txs"], key=lambda t: (t.slot, t.tx_index))],
                         "expectedTallies": tallies})
    ss = SEALED["set"]
    sealed_out = {"id": "sealed", "drand": {"chain": QUICKNET.hex(), "beacon": "quicknet",
                                            "genesisTime": QUICKNET_GENESIS, "period": QUICKNET_PERIOD,
                                            "infoUrl": f"https://api.drand.sh/{QUICKNET.hex()}/info"},
                  "revealRound": SEALED["reveal_round"],
                  "revealRoundTime": QUICKNET_GENESIS + (SEALED["reveal_round"] - 1) * QUICKNET_PERIOD,
                  "futureRound": SEALED["future_round"],
                  "futureRoundTime": QUICKNET_GENESIS + (SEALED["future_round"] - 1) * QUICKNET_PERIOD,
                  "paddingSize": SEALED["padding"],
                  "transactions": [tx_json(t) for t in sorted(ss["txs"], key=lambda t: (t.slot, t.tx_index))],
                  "expectedTallies": [survey_tally(ss["live"], revealed=True)],
                  "expectedTalliesGatewayReference": [survey_tally(ss["live"], revealed=False)]}
    invalid_out = [{"id": v["id"], "reason": v["reason"], "targetSet": v["target"], "transaction": tx_json(v["tx"])}
                   for v in INVALID]
    out = {
        "cip": 179, "specVersion": SPEC, "metadataLabel": LABEL,
        "generator": "vectors.py (1694.io #562)",
        "chainModel": {"network": "mainnet slot arithmetic",
                       "epochOfSlot": "208 + (slot - 4492800) // 432000",
                       "posixOfSlot": "1596059091 + (slot - 4492800)",
                       "endEpoch": END_EPOCH, "definitionEpoch": DEF_EPOCH,
                       "tallyTime": "after end_epoch (final): roles re-checked at the epoch-660 snapshot"},
        "exclusionReasonOrder": ["malformed", "unsupported_version", "self_reference", "survey_not_found",
                                 "survey_invalid", "survey_cancelled", "after_end_epoch", "role_not_eligible",
                                 "answer_shape_mismatch", "duplicate_question", "unknown_question",
                                 "wrong_answer_tag", "invalid_option", "selection_count", "numeric_out_of_range",
                                 "numeric_step", "points_budget", "rating_out_of_scale", "rating_incomplete",
                                 "missing_required", "no_proof", "role_not_held", "sealed_not_revealed",
                                 "role_lost_at_end_epoch"],
        "documents": DOCUMENTS,
        "sets": sets_out,
        "sealed": sealed_out,
        "invalid": invalid_out,
        "governanceLink": GOV,
    }
    with open(os.path.join(HERE, "vectors.json"), "w") as f:
        json.dump(out, f, indent=1)
        f.write("\n")
    import render_md  # local module: markdown rendering kept separate for readability
    with open(os.path.join(HERE, "vectors.md"), "w") as f:
        f.write(render_md.render(out))
    print(f"wrote vectors.json: {len(sets_out)} sets, {sum(len(s['transactions']) for s in sets_out)} set txs, "
          f"{len(sealed_out['transactions'])} sealed txs, {len(invalid_out)} invalid, "
          f"{len(GOV['variants'])} governance-link variants, {len(DOCUMENTS)} documents")


if __name__ == "__main__":
    main()
