#!/usr/bin/env python3
"""Read-only incumbent gateway evidence recorder. Never submits a transaction."""

import argparse
import json
import os
import pathlib
import urllib.error
import urllib.parse
import urllib.request

import cbor2
from proof import (
    USER_AGENT,
    cli,
    metadata_matches,
    native_script_hash,
    required_kinds,
    save,
    untag,
)


def fetch(base, route, key):
    try:
        req = urllib.request.Request(
            base + "/" + route,
            headers={"project_id": key, "User-Agent": USER_AGENT},
        )
        with urllib.request.urlopen(req, timeout=60) as response:
            return {"status": response.status, "body": json.load(response)}
    except urllib.error.HTTPError as error:
        # Do not echo backend errors: they can contain upstream credentials or URLs.
        return {"status": error.code, "body": None}
    except (urllib.error.URLError, TimeoutError, ValueError):
        return {
            "status": None,
            "body": None,
            "error": "Gateway unavailable or invalid JSON",
        }


def record(out):
    base = os.environ["CARDANO_API_URL"].rstrip("/")
    parsed = urllib.parse.urlparse(base)
    if (
        parsed.scheme not in {"http", "https"}
        or parsed.username
        or parsed.password
        or parsed.query
        or parsed.fragment
    ):
        raise ValueError("Invalid gateway base URL")
    key = os.environ["CARDANO_API_PROJECT_ID"]
    genesis = fetch(base, "genesis", key)
    save(out / "gateway-genesis.json", genesis)
    if (
        genesis["status"] != 200
        or not isinstance(genesis["body"], dict)
        or genesis["body"].get("network_magic") != 2
    ):
        raise ValueError(
            "Gateway Preview genesis cannot be verified; no kind supported"
        )
    journal = json.loads((out / "journal.json").read_text())
    digest = bytes.fromhex(journal["scriptHash"])
    results = {}
    for stage, transaction in journal["transactions"].items():
        if not transaction["accepted"]:
            continue
        txhash = transaction["txHash"]
        responses = {}
        for suffix in [
            "",
            "/metadata",
            "/cbor",
            "/withdrawals",
            "/stakes",
            "/delegations",
        ]:
            route = "txs/" + txhash + suffix
            responses[route] = fetch(base, route, key)
        save(out / (stage + ".gateway.json"), responses)
        detail = responses["txs/" + txhash]
        cb = responses["txs/" + txhash + "/cbor"]
        meta = responses["txs/" + txhash + "/metadata"]
        supported = False
        reason = "Missing transaction, metadata or full CBOR evidence"
        if all(x["status"] == 200 for x in [detail, cb, meta]):
            env = {
                "type": "Tx ConwayEra",
                "description": "Gateway CBOR",
                "cborHex": cb["body"]["cbor"],
            }
            cbor_file = out / (stage + ".gateway-cbor.json")
            save(cbor_file, env)
            if (
                json.loads(
                    cli("conway", "transaction", "txid", "--tx-file", cbor_file)
                )["txhash"]
                != txhash
            ):
                raise ValueError("Gateway CBOR transaction id mismatch")
            decoded = cbor2.loads(bytes.fromhex(env["cborHex"]))
            matches = required_kinds(decoded[0], digest)
            scripts = untag(decoded[1].get(1, []))
            script_witness = any(native_script_hash(s) == digest for s in scripts)
            metadata = next(
                (
                    x.get("json_metadata")
                    for x in meta["body"] or []
                    if isinstance(x, dict) and x.get("label") == "1694"
                ),
                None,
            )
            expected = (transaction.get("metadata") or {}).get("1694")
            if isinstance(expected, dict):
                metadata_ok = metadata_matches(metadata, expected) and metadata_matches(
                    untag(decoded[3])[0][1694], expected
                )
            else:
                metadata_ok = False
            info = detail["body"] if isinstance(detail["body"], dict) else {}
            fees = info.get("fees")
            fee_ok = (
                fees is not None
                and str(fees) == str(transaction["feeLovelace"])
                and decoded[0][2] == transaction["feeLovelace"]
            )
            block_ok = False
            block = info.get("block")
            if isinstance(block, str) and block:
                block_response = fetch(
                    base, "blocks/" + urllib.parse.quote(block, safe=""), key
                )
                save(out / (stage + ".gateway-block.json"), block_response)
                block_body = block_response.get("body")
                block_body = block_body if isinstance(block_body, dict) else {}
                block_ok = (
                    block_response["status"] == 200
                    and block_body.get("height") == info.get("block_height")
                    and isinstance(block_body.get("time"), int)
                )
            supported = bool(
                matches
                and script_witness
                and metadata_ok
                and fee_ok
                and block_ok
                and decoded[2] is True
            )
            reason = (
                "Required credential body operation, native witness, exact metadata, fee and block present"
                if supported
                else "No required credential operation or missing complete evidence"
            )
        results[stage] = {
            "supportedByGateway": supported,
            "reason": reason,
            "routes": {r: v["status"] for r, v in responses.items()},
        }
    save(out / "gateway-results.json", results)
    print(
        json.dumps(
            {stage: value["supportedByGateway"] for stage, value in results.items()}
        )
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=pathlib.Path, required=True)
    record(parser.parse_args().output)
