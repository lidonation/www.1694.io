#!/usr/bin/env python3
"""Run the koios-gateway's own Rust CIP-179 decoder, decision and tally code
(compiled read-only from the infrastructure checkout by gateway-xcheck/) over
vectors.json and compare decisions, dedup winners, decoded answers and shared
tally fields with the expectations.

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
    for f in ("dbsync/governance_cbor.rs", "dbsync/native/surveys/payload.rs", "dbsync/native/surveys/decide.rs",
              "dbsync/native/surveys/tally.rs"):
        if not os.path.exists(os.path.join(src, f)):
            sys.exit(f"not a koios-gateway adapter/src directory: {src} (missing {f})")
    tpl = open(os.path.join(HERE, "gateway-xcheck", "main.rs.in")).read()
    os.makedirs(os.path.join(HERE, "gateway-xcheck", "src"), exist_ok=True)
    open(os.path.join(HERE, "gateway-xcheck", "src", "main.rs"), "w").write(tpl.replace("{{KOIOS_GATEWAY_SRC}}", src))
    print("Generated gateway-xcheck/src/main.rs")


def custom_value(node):
    """Convert detailed gateway metadata to the shared fixture JSON format."""
    (kind, value), = node.items()
    if kind == 'list':
        return [custom_value(item) for item in value]
    if kind == 'map':
        return {str(custom_value(pair['k'])): custom_value(pair['v']) for pair in value}
    if kind in ('int', 'string', 'bytes'):
        return value
    raise ValueError(f'Unexpected metadata type: {kind}')


def decoded_answer(answer):
    tag = answer['tag']
    value = custom_value(answer['value']) if tag == 0 else answer[KEY[tag]]
    return [tag, answer['question'], value]


def sparse(values):
    return {str(i): value for i, value in enumerate(values) if value}


def comparable_question(actual, fixture):
    """Project shared figures only: the gateway exposes sparse tables and does
    not expose custom aggregates, numeric sum or rating sum as tally fields."""
    tag = fixture["tag"]
    expected = {}
    if tag in (1, 2):
        expected["option_counts"] = sparse(fixture["optionCounts"])
        if tag == 2:
            expected["none_selected"] = fixture["noneSelected"]
    elif tag == 3:
        expected = {"first_preferences": sparse(fixture["firstPreference"]),
                    "ranked_by": sparse(fixture["rankedCount"])}
    elif tag == 4:
        expected = {"count": fixture["count"], "median": fixture["median"],
                    "lowest": fixture["min"], "highest": fixture["max"]}
    elif tag == 5:
        expected["points_total"] = sparse(fixture["pointsTotal"])
    elif tag == 6:
        expected["options"] = {str(option["option"]): {
            "count": option["rated"], "distribution": option["distribution"],
        } for option in fixture["options"] if option["rated"]}
    figures = actual["figures"]
    observed = {key: figures.get(key) for key in expected}
    if tag == 3:
        ranked = figures["ranked_by"]
        overrides = figures["pairwise"]
        n = len(fixture["rankedCount"])
        observed["pairwise"] = [
            [0 if i == j else overrides.get(str(i), {}).get(str(j), ranked.get(str(i), 0))
             for j in range(n)] for i in range(n)
        ]
        expected["pairwise"] = fixture["pairwise"]
    if tag == 6:
        observed["options"] = {key: {"count": value["count"], "distribution": value["distribution"]}
                               for key, value in figures["options"].items()}
    return (actual["type_tag"], actual["answered"], actual["abstain"], observed), (
        tag, fixture["answered"], fixture["abstain"], expected)


def main():
    v = json.load(open(os.path.join(HERE, "vectors.json")))
    txs = [(s["id"], t) for s in v["sets"] for t in s["transactions"]]
    txs += [("sealed", t) for t in v["sealed"]["transactions"]]
    txs += [(x["id"], x["transaction"]) for x in v["invalid"]]
    inp = {"definitions": [], "cancellations": [], "linked": {}, "responses": []}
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
            inp["cancellations"].append({"metadata": t["metadataCborHex"], "items": t["items"]})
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
    output = json.loads(r.stdout)
    got = output["responses"]
    if len(got) != len(expected):
        sys.exit(f"gateway returned {len(got)} responses, expected {len(expected)}")
    fails = 0
    for g, (exp, win, answers) in zip(got, expected):
        if (g["counted"], g["reason"], g["proof"]) != (exp["counted"], exp["reason"], exp["proof"]) or g["wins"] != win:
            fails += 1
            print(f"MISMATCH {g['where']}: gateway {g['counted'], g['reason'], g['proof'], g['wins']} "
                  f"vs expected {exp['counted'], exp['reason'], exp['proof'], win}")
        if answers is not None:
            conv = [decoded_answer(a) for a in g["answers"]]
            if conv != answers:
                fails += 1
                print(f"ANSWER MISMATCH {g['where']}: {conv} vs {answers}")
    for tally in [t for survey in v["sets"] for t in survey["expectedTallies"]] + v["sealed"]["expectedTalliesGatewayReference"]:
        ref = f"{tally['surveyRef'][0]}#{tally['surveyRef'][1]}"
        actual = output["tallies"][ref]
        expected_count = sum(row["wins"] for row in tally["audit"])
        roles = {str(role["role"]): role for role in actual["roles"]}
        expect_roles = tally.get("byRole", {})
        if actual["answers_counted"] != expected_count or roles.keys() != expect_roles.keys():
            print(f"TALLY MISMATCH {ref}: counted={actual['answers_counted']}/{expected_count}; "
                  f"roles={list(roles)}/{list(expect_roles)} (actual/expected)")
            fails += 1
            continue
        for key, role in expect_roles.items():
            actual_role = roles[key]
            expected_questions = role["questions"]
            got_questions = actual_role["questions"]
            if actual_role["answered"] != role["respondents"] or len(got_questions) != len(expected_questions):
                print(f"TALLY MISMATCH {ref} role {key}: {actual_role} vs {role}")
                fails += 1
                continue
            for i, (q, expected_q) in enumerate(zip(got_questions, expected_questions)):
                observed, expected_q = comparable_question(q, expected_q)
                if observed != expected_q:
                    print(f"TALLY MISMATCH {ref} role {key} question {i}: {observed} vs {expected_q}")
                    fails += 1
    reasons = {}
    for g in got:
        reasons[g["reason"] or "counted"] = reasons.get(g["reason"] or "counted", 0) + 1
    print(f"gateway reference (payload.rs + decide.rs + tally.rs) over {len(got)} responses, "
          f"{len(inp['definitions'])} definition txs, {len(inp['cancellations'])} cancellation txs: "
          f"{len(got)} responses checked, {len(output['tallies'])} tallies, {fails} mismatches")
    print("  outcomes: " + ", ".join(f"{k}={n}" for k, n in sorted(reasons.items())))
    sys.exit(1 if fails else 0)


if __name__ == "__main__" and len(sys.argv) == 3 and sys.argv[1] == "--prepare":
    prepare(sys.argv[2])
elif __name__ == "__main__":
    main()
