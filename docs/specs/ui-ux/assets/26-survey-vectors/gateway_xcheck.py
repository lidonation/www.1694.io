#!/usr/bin/env python3
"""Optional third check: run the koios-gateway's own Rust CIP-179 decoder and
decide()/newest_counted() (compiled read-only from the infrastructure checkout by
gateway-xcheck/) over every response in vectors.json, and compare its decisions,
dedup winners and decoded answers with the expectations.

    python3 gateway_xcheck.py --prepare /path/to/infrastructure/helm_repo/koios-gateway/adapter/src
    (cd gateway-xcheck && cargo build --release --offline)
    python3 gateway_xcheck.py

--prepare writes gateway-xcheck/src/main.rs from main.rs.in with the gateway
source directory filled in (Rust #[path] needs a literal path).

Inputs the gateway computes elsewhere (SQL) are taken from the vectors' tx
contexts: signer proof (key hash in requiredSigners), the actions voted on by the
response credential in the claimed role, role held at inclusion / at the end-epoch
snapshot, effective cancellations and valid governance links.
"""
import json
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
BIN = os.path.join(HERE, "gateway-xcheck", "target", "release", "cip179-gateway-xcheck")
VOTER_ROLE = {0: 2, 1: 2, 2: 0, 3: 0, 4: 1}
KEY = {1: "option", 2: "options", 3: "ranking", 4: "value", 5: "points", 6: "ratings"}


def prepare(src):
    src = os.path.abspath(src)
    for f in ("dbsync/governance_cbor.rs", "dbsync/native/surveys/payload.rs", "dbsync/native/surveys/decide.rs"):
        if not os.path.exists(os.path.join(src, f)):
            sys.exit(f"not a koios-gateway adapter/src directory: {src} (missing {f})")
    tpl = open(os.path.join(HERE, "gateway-xcheck", "main.rs.in")).read()
    os.makedirs(os.path.join(HERE, "gateway-xcheck", "src"), exist_ok=True)
    open(os.path.join(HERE, "gateway-xcheck", "src", "main.rs"), "w").write(tpl.replace("{{KOIOS_GATEWAY_SRC}}", src))
    print("wrote gateway-xcheck/src/main.rs; now: (cd gateway-xcheck && cargo build --release --offline)")


def main():
    v = json.load(open(os.path.join(HERE, "vectors.json")))
    txs = [(s["id"], t) for s in v["sets"] for t in s["transactions"]]
    txs += [("sealed", t) for t in v["sealed"]["transactions"]]
    txs += [(x["id"], x["transaction"]) for x in v["invalid"]]
    inp = {"definitions": [], "cancelled": [], "linked": {}, "responses": []}
    expected = []
    wins = {}
    for s in v["sets"]:
        for tl in s["expectedTallies"]:
            for a in tl["audit"]:
                wins[(a["txId"], a["responseIndex"])] = a["wins"]
    for tl in v["sealed"]["expectedTalliesGatewayReference"]:
        for a in tl["audit"]:
            wins[(a["txId"], a["responseIndex"])] = a["wins"]
    for g in v["governanceLink"]["variants"]:
        if g["expected"]["linked"]:
            ref = f"{g['body.cip179']['surveyTxId'].lower()}#{g['body.cip179']['surveyIndex']}"
            a = g["action"]["govActionId"]
            inp["linked"].setdefault(ref, []).append(f"{a['txId']}#{a['govActionIx']}")
    for sid, t in txs:
        ctx = t["txContext"]
        if t["kind"] == "definitions":
            inp["definitions"].append({"txId": ctx["txId"], "metadata": t["metadataCborHex"], "epoch": ctx["epoch"]})
        elif t["kind"] == "cancellations":
            for it in t["items"]:
                if it["expected"]["effective"]:
                    inp["cancelled"].append(f"{it['surveyRef'][0]}#{it['surveyRef'][1]}")
        else:
            for i, it in enumerate(t["items"]):
                cred = it["credential"]
                votes = [f"{p['govActionId']['txId']}#{p['govActionId']['govActionIx']}"
                         for vp in ctx.get("votingProcedures", [])
                         if vp["voter"]["credential"] == cred and VOTER_ROLE[vp["voter"]["tag"]] == it["role"]
                         for p in vp["procedures"]]
                inp["responses"].append({
                    "where": f"{sid}/{t['label']}#{i}", "txId": ctx["txId"], "metadata": t["metadataCborHex"],
                    "index": i, "epoch": ctx["epoch"], "voteActions": votes,
                    "signerProof": cred[0] == 0 and cred[1] in ctx["requiredSigners"],
                    "roleHeld": it["roleHeldAtInclusion"], "roleHeldEnd": it["roleHeldAtEndEpoch"],
                    "position": [ctx["slot"], ctx["txIndexInBlock"], i]})
                exp = it.get("expectedGatewayReference", it["expected"])
                answers = t["payloadJson"]["17"][1][i]["4"]
                expected.append((exp, wins.get((ctx["txId"], i), False), answers if "sealed" not in it else None))
    r = subprocess.run([BIN], input=json.dumps(inp), capture_output=True, text=True)
    if r.returncode != 0:
        sys.exit("gateway harness failed:\n" + r.stderr[-3000:])
    got = json.loads(r.stdout)
    fails = 0
    for g, (exp, win, answers) in zip(got, expected):
        if (g["counted"], g["reason"], g["proof"]) != (exp["counted"], exp["reason"], exp["proof"]) or g["wins"] != win:
            fails += 1
            print(f"MISMATCH {g['where']}: gateway {g['counted'], g['reason'], g['proof'], g['wins']} "
                  f"vs expected {exp['counted'], exp['reason'], exp['proof'], win}")
        if answers is not None:
            mine = [a for a in answers if a[0] != 0]
            theirs = [a for a in g["answers"] if a["tag"] != 0]
            conv = [[a["tag"], a["question"], a[KEY[a["tag"]]]] for a in theirs]
            if conv != mine:
                fails += 1
                print(f"ANSWER MISMATCH {g['where']}: {conv} vs {mine}")
    reasons = {}
    for g in got:
        reasons[g["reason"] or "counted"] = reasons.get(g["reason"] or "counted", 0) + 1
    print(f"gateway reference (payload.rs + decide.rs) over {len(got)} responses, "
          f"{len(inp['definitions'])} definition txs: {len(got) - fails} agree, {fails} mismatches")
    print("  outcomes: " + ", ".join(f"{k}={n}" for k, n in sorted(reasons.items())))
    sys.exit(1 if fails else 0)


if __name__ == "__main__" and len(sys.argv) == 3 and sys.argv[1] == "--prepare":
    prepare(sys.argv[2])
elif __name__ == "__main__":
    main()
