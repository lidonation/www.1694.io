#!/usr/bin/env python3
"""Opt-in Preview-only, cardano-cli native-script link proof recorder (#519).

Requires Python cbor2==6.3.0, cardano-cli 11.2.3.0 and cardano-address.
No key or credential is written to the evidence directory. Each invocation submits
at most one stage, records its outcome, and never retries a submission implicitly.
"""

import argparse
import hashlib
import json
import os
import pathlib
import secrets
import subprocess
import tempfile
import urllib.error
import urllib.request
from collections.abc import Mapping

import cbor2

# Demeter rejects the default Python-urllib agent (Cloudflare 1010); identify honestly instead.
USER_AGENT = "1694-preview-proof/1"
# Stable path once merged; the recorded #519 action used the feature-branch path.
ANCHOR_URL = "https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/raw/main/docs/implementation/519-anchor.json"


def assert_preview(configured, genesis):
    if (
        configured != "preview"
        or genesis.get("networkMagic") != 2
        or genesis.get("network") != "testnet"
    ):
        raise ValueError("Refusing non-Preview network (expected testnet magic 2)")


def metadata_matches(actual, expected):
    def normalize(value):
        if isinstance(value, Mapping):
            return {k: normalize(v) for k, v in value.items()}
        if isinstance(value, (tuple, list)):
            return [normalize(v) for v in value]
        return value

    return (
        isinstance(actual, Mapping)
        and set(actual) == {"entity", "action", "nonce"}
        and normalize(actual) == expected
    )


def untag(value):
    return value.value if isinstance(value, cbor2.CBORTag) else value


def native_script_hash(script):
    """Ledger hash of a decoded native script: blake2b-224 over tag 0 plus its CBOR."""
    return hashlib.blake2b(b"\x00" + cbor2.dumps(script), digest_size=28).digest()


def required_kinds(body, script_hash):
    kinds = []
    if bytes([0xF0]) + script_hash in body.get(5, {}):
        kinds.append("withdrawal")
    for cert in untag(body.get(4, [])):
        if tuple(cert[1]) == (1, script_hash) and cert[0] in {2, 7, 8, 9}:
            kinds.append(
                {
                    2: "delegation",
                    7: "registration",
                    8: "deregistration",
                    9: "delegation",
                }[cert[0]]
            )
    return kinds


def request(url, data=None, headers=None):
    raw = None if data is None else json.dumps(data).encode()
    req = urllib.request.Request(
        url,
        data=raw,
        headers={
            "Content-Type": "application/json",
            "User-Agent": USER_AGENT,
            **(headers or {}),
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=60) as response:
            return json.load(response)
    except urllib.error.HTTPError as error:
        payload = error.read()
        try:
            return json.loads(payload)
        except ValueError:
            raise RuntimeError(
                "Provider returned non-JSON HTTP " + str(error.code)
            ) from None


def rpc(method, params=None):
    return request(
        os.environ["OGMIOS_URL"].replace("wss:", "https:").replace("ws:", "http:"),
        {"jsonrpc": "2.0", "id": method, "method": method, "params": params or {}},
        {"dmtr-api-key": os.environ["OGMIOS_API_KEY"]},
    )


def cli(*args, input=None):
    result = subprocess.run(
        ["cardano-cli", *map(str, args)],
        input=input,
        text=True,
        capture_output=True,
        check=False,
    )
    if result.returncode:
        raise RuntimeError(result.stderr)
    return result.stdout.strip()


def save(path, data):
    path.write_text(json.dumps(data, indent=2) + "\n")


def derive(tmp, mnemonic, path, kind, name):
    root = subprocess.run(
        ["cardano-address", "key", "from-recovery-phrase", "Shelley"],
        input=mnemonic,
        text=True,
        capture_output=True,
        check=True,
    ).stdout
    key = subprocess.run(
        ["cardano-address", "key", "child", path],
        input=root,
        text=True,
        capture_output=True,
        check=True,
    ).stdout
    raw = tmp / (name + ".raw")
    raw.write_text(key)
    raw.chmod(0o600)
    skey = tmp / (name + ".skey")
    cli(
        "key",
        "convert-cardano-address-key",
        "--shelley-" + kind + "-key",
        "--signing-key-file",
        raw,
        "--out-file",
        skey,
    )
    raw.unlink()
    vkey = tmp / (name + ".vkey")
    cli(
        "key",
        "verification-key",
        "--signing-key-file",
        skey,
        "--verification-key-file",
        vkey,
    )
    normal = tmp / (name + ".normal.vkey")
    cli(
        "key",
        "non-extended-key",
        "--extended-verification-key-file",
        vkey,
        "--verification-key-file",
        normal,
    )
    return skey, normal


STAGES = [
    "setup",
    "action",
    "withdrawal",
    "delegation",
    "deregistration",
    "registration",
    "release",
    "legacy-registration",
    "plain-payment",
    "drep-text",
]


def run(out, stage):
    out.mkdir(parents=True, exist_ok=True)
    genesis = rpc("queryNetwork/genesisConfiguration", {"era": "shelley"})["result"]
    assert_preview(os.environ["CARDANO_NETWORK"], genesis)
    save(out / "genesis.json", genesis)
    params = rpc("queryLedgerState/protocolParameters")["result"]
    save(out / "ogmios-protocol-parameters.json", params)
    cli_params = request("https://preview.koios.rest/api/v1/cli_protocol_params")
    if (
        cli_params["txFeePerByte"] != params["minFeeCoefficient"]
        or cli_params["txFeeFixed"] != params["minFeeConstant"]["ada"]["lovelace"]
    ):
        raise ValueError("Independent fee protocol parameters disagree")
    deposit = params["stakeCredentialDeposit"]["ada"]["lovelace"]
    action_deposit = params["governanceActionDeposit"]["ada"]["lovelace"]
    if (
        cli_params["stakeAddressDeposit"] != deposit
        or cli_params["govActionDeposit"] != action_deposit
    ):
        raise ValueError("Independent deposit protocol parameters disagree")
    if deposit > 10000000 or action_deposit > 2000000000:
        raise ValueError("Preview deposits exceed this proof harness spend cap")
    save(out / "cli-protocol-parameters.json", cli_params)
    journal_path = out / "journal.json"
    journal = (
        json.loads(journal_path.read_text())
        if journal_path.exists()
        else {
            "network": "preview",
            "depthApproval": None,
            "gatewaySupportedKinds": [],
            "transactions": {},
        }
    )
    if stage in journal["transactions"]:
        raise ValueError(
            "Stage already attempted: observe it, do not resubmit automatically"
        )
    previous = STAGES[: STAGES.index(stage)]
    if any(x not in journal["transactions"] for x in previous):
        raise ValueError("Run stages in documented order")
    if any(not journal["transactions"][x]["accepted"] for x in previous):
        raise ValueError("An earlier stage was not accepted; investigate it first")
    address = os.environ["PREVIEW_OWNER_ADDRESS"]
    if not address.startswith("addr_test1"):
        raise ValueError("Dedicated owner must be a testnet address")
    with tempfile.TemporaryDirectory(prefix="preview519-keys-") as directory:
        tmp = pathlib.Path(directory)
        payer, payer_vk = derive(
            tmp,
            os.environ["PREVIEW_OWNER_MNEMONIC"],
            "1852H/1815H/0H/0/0",
            "payment",
            "payer",
        )
        _stake, stake_vk = derive(
            tmp,
            os.environ["PREVIEW_OWNER_MNEMONIC"],
            "1852H/1815H/0H/2/0",
            "stake",
            "stake",
        )
        derived = cli(
            "conway",
            "address",
            "build",
            "--payment-verification-key-file",
            payer_vk,
            "--stake-verification-key-file",
            stake_vk,
            "--testnet-magic",
            2,
        )
        if derived != address:
            raise ValueError("Mnemonic does not derive authorized owner address")
        # A separate, unused derivation isolates this proof from existing wallet delegations.
        index = int(os.environ.get("PROOF_DERIVATION_INDEX", "519"))
        if not 0 <= index < 2**31:
            raise ValueError("Invalid derivation index")
        auth, auth_vk = derive(
            tmp,
            os.environ["PREVIEW_NONDELEGATOR_MNEMONIC"],
            "1852H/1815H/0H/2/" + str(index),
            "stake",
            "script-authorizer",
        )
        if journal.get("derivationIndex", index) != index:
            raise ValueError("Cannot change script derivation for existing journal")
        journal["derivationIndex"] = index
        key_hash = cli(
            "conway",
            "stake-address",
            "key-hash",
            "--stake-verification-key-file",
            auth_vk,
        )
        script = out / "native-script.json"
        save(script, {"type": "sig", "keyHash": key_hash})
        script_hash = cli("hash", "script", "--script-file", script)
        reward = cli(
            "conway",
            "stake-address",
            "build",
            "--stake-script-file",
            script,
            "--testnet-magic",
            2,
        )
        journal.update(
            {
                "scriptHash": script_hash,
                "rewardAddress": reward,
                "payerAddress": address,
                "cliVersion": cli("--version"),
            }
        )
        utxos = rpc("queryLedgerState/utxo", {"addresses": [address]})["result"]
        eligible = [u for u in utxos if set(u["value"]) == {"ada"}]
        if not eligible:
            raise ValueError("Owner address has no ADA-only UTxO to spend")
        u = max(eligible, key=lambda x: x["value"]["ada"]["lovelace"])
        txin = u["transaction"]["id"] + "#" + str(u["index"])
        balance = u["value"]["ada"]["lovelace"]
        accepted = [r for r in journal["transactions"].values() if r["accepted"]]
        if accepted and txin != accepted[-1]["txHash"] + "#0":
            raise ValueError(
                "Previous accepted output is not yet visible, or owner wallet changed; observe before proceeding"
            )
        account = rpc(
            "queryLedgerState/rewardAccountSummaries", {"scripts": [script_hash]}
        )
        save(out / (stage + ".reward-account-before.json"), account)
        if stage == "withdrawal" and (
            not account.get("result")
            or account["result"][0]["rewards"]["ada"]["lovelace"] != 0
        ):
            raise ValueError(
                "Zero withdrawal proof requires a registered account with exactly zero rewards"
            )
        args = []
        delta = 0
        needs_auth = False
        metadata = None
        if stage not in {"setup", "action"}:
            action = journal["transactions"]["action"]["txHash"]
            metadata = {
                "1694": {
                    "entity": "ent_preview519",
                    "action": [action, 0],
                    "nonce": journal.setdefault("nonce", secrets.token_hex(16)),
                }
            }
            if stage == "drep-text":
                metadata = {"1694": journal["nonce"]}
            meta_file = out / (stage + ".metadata.json")
            save(meta_file, metadata)
            args += ["--metadata-json-file", meta_file]
        cert = out / (stage + ".cert.json")
        if stage in {"setup", "legacy-registration"}:
            # Ledger certificate tag 0: registration without a deposit field and no witness requirement.
            save(
                cert,
                {
                    "type": "CertificateConway",
                    "description": "Legacy stake registration (negative control)",
                    "cborHex": cbor2.dumps([0, [1, bytes.fromhex(script_hash)]]).hex(),
                },
            )
            args += ["--certificate-file", cert]
            delta = deposit
        elif stage in {"registration", "deregistration", "release"}:
            registering = stage == "registration"
            cli(
                "conway",
                "stake-address",
                "registration-certificate"
                if registering
                else "deregistration-certificate",
                "--stake-script-file",
                script,
                "--key-reg-deposit-amt",
                deposit,
                "--out-file",
                cert,
            )
            args += ["--certificate-file", cert, "--certificate-script-file", script]
            delta = deposit if registering else -deposit
            needs_auth = True
        elif stage == "delegation":
            cli(
                "conway",
                "stake-address",
                "vote-delegation-certificate",
                "--stake-script-file",
                script,
                "--always-abstain",
                "--out-file",
                cert,
            )
            args += ["--certificate-file", cert, "--certificate-script-file", script]
            needs_auth = True
        elif stage == "withdrawal":
            args += ["--withdrawal", reward + "+0", "--withdrawal-script-file", script]
            needs_auth = True
        elif stage == "action":
            anchor = {
                "title": "#519 native-script reward credential Preview proof",
                "network": "preview",
                "purpose": "Disposable test governance action; no mainnet value",
            }
            save(out / "action-anchor.json", anchor)
            anchor_hash = hashlib.blake2b(
                (out / "action-anchor.json").read_bytes(), digest_size=32
            ).hexdigest()
            proposal = out / "action.proposal.json"
            cli(
                "conway",
                "governance",
                "action",
                "create-info",
                "--testnet",
                "--governance-action-deposit",
                action_deposit,
                "--deposit-return-stake-script-file",
                script,
                "--anchor-url",
                ANCHOR_URL,
                "--anchor-data-hash",
                anchor_hash,
                "--out-file",
                proposal,
            )
            args += ["--proposal-file", proposal]
            delta = action_deposit
        if stage == "plain-payment":
            args += ["--auxiliary-script-file", script]
        body = out / (stage + ".body.json")
        signed = out / (stage + ".signed.json")
        fee = 200000
        for _ in range(5):
            change = balance - delta - fee
            if change < 2000000:
                raise ValueError("Insufficient dedicated Preview funds")
            cli(
                "conway",
                "transaction",
                "build-raw",
                "--tx-in",
                txin,
                "--tx-out",
                address + "+" + str(change),
                "--fee",
                fee,
                *args,
                "--out-file",
                body,
            )
            minimum = cli(
                "conway",
                "transaction",
                "calculate-min-fee",
                "--tx-body-file",
                body,
                "--protocol-params-file",
                out / "cli-protocol-parameters.json",
                "--witness-count",
                2 if needs_auth else 1,
            )
            minimum = json.loads(minimum)
            minimum = (
                minimum.get("fee", minimum.get("lovelace"))
                if isinstance(minimum, dict)
                else minimum
            )
            if minimum == fee:
                break
            fee = minimum
        else:
            raise ValueError("Fee did not settle; the body would carry a stale fee")

        def sign(keys, destination):
            key_args = [arg for key in keys for arg in ["--signing-key-file", key]]
            cli(
                "conway",
                "transaction",
                "sign",
                "--tx-body-file",
                body,
                "--testnet-magic",
                2,
                *key_args,
                "--out-file",
                destination,
            )

        sign([payer, auth] if needs_auth else [payer], signed)
        decoded = cbor2.loads(bytes.fromhex(json.loads(signed.read_text())["cborHex"]))
        body_cbor = decoded[0]
        if metadata is not None:
            actual_metadata = untag(decoded[3])[0][1694]
            if stage != "drep-text" and not metadata_matches(
                actual_metadata, metadata["1694"]
            ):
                raise ValueError("Signed transaction metadata differs from challenge")
            if stage == "drep-text" and isinstance(actual_metadata, Mapping):
                raise ValueError("Expected DRep text control")
        required = required_kinds(body_cbor, bytes.fromhex(script_hash))
        if (
            stage in {"withdrawal", "delegation", "deregistration", "registration"}
            and not required
        ):
            raise ValueError("Positive transaction does not require return credential")
        if stage in {"legacy-registration", "plain-payment", "drep-text"} and required:
            raise ValueError("Negative control unexpectedly requires return credential")
        txhash = json.loads(cli("conway", "transaction", "txid", "--tx-file", signed))[
            "txhash"
        ]
        record = {
            "txHash": txhash,
            "accepted": False,
            "feeLovelace": body_cbor[2],
            "depositDeltaLovelace": delta,
            "input": txin,
            "requiredKindsFromBody": required,
            "metadata": metadata,
            "gatewaySupported": False,
        }

        # Re-check genesis immediately before EVERY submission, including the missing-witness control.
        def submit(file):
            assert_preview(
                os.environ["CARDANO_NETWORK"],
                rpc("queryNetwork/genesisConfiguration", {"era": "shelley"})["result"],
            )
            return rpc(
                "submitTransaction",
                {"transaction": {"cbor": json.loads(file.read_text())["cborHex"]}},
            )

        if needs_auth:
            missing = out / (stage + ".missing-witness.signed.json")
            sign([payer], missing)
            # Journal the control too: if the ledger ever accepts it, it spends the owner input.
            journal.setdefault("controlAttempts", {})[stage] = json.loads(
                cli("conway", "transaction", "txid", "--tx-file", missing)
            )["txhash"]
            save(journal_path, journal)
            refusal = submit(missing)
            save(out / (stage + ".missing-witness-response.json"), refusal)
            if refusal.get("error", {}).get(
                "code"
            ) != 3103 or script_hash not in refusal["error"].get("data", {}).get(
                "failingNativeScripts", []
            ):
                raise ValueError(
                    "Expected exact native-script validation refusal; investigate response before continuing"
                )
            record["missingWitnessRefused"] = True
        # Persist an attempt before submitting. Interrupted/uncertain sends must be investigated, never retried blind.
        journal["transactions"][stage] = record
        save(journal_path, journal)
        result = submit(signed)
        save(out / (stage + ".submission.json"), result)
        record["accepted"] = "result" in result
        if record["accepted"] and result["result"]["transaction"]["id"] != txhash:
            raise ValueError("Provider returned a different transaction hash")
        save(journal_path, journal)
        cli(
            "debug",
            "transaction",
            "view",
            "--tx-file",
            signed,
            "--output-json",
            "--out-file",
            out / (stage + ".view.json"),
        )
        print(json.dumps(record))


def observe(out):
    journal = json.loads((out / "journal.json").read_text())
    for stage, record in journal["transactions"].items():
        if not record["accepted"]:
            continue
        data = request(
            "https://preview.koios.rest/api/v1/tx_info",
            {
                "_tx_hashes": [record["txHash"]],
                "_metadata": True,
                "_withdrawals": True,
                "_certs": True,
                "_scripts": True,
            },
        )
        save(out / (stage + ".koios.json"), data)
        if data:
            if (
                int(data[0]["fee"]) != record["feeLovelace"]
                or int(data[0]["deposit"]) != record["depositDeltaLovelace"]
            ):
                raise ValueError("Independent fee/deposit mismatch")
            expected = (record.get("metadata") or {}).get("1694")
            if expected is not None and data[0]["metadata"].get("1694") != expected:
                raise ValueError("Independent metadata mismatch")
            tip = request("https://preview.koios.rest/api/v1/tip")[0]
            record["observedBlockHeight"] = data[0]["block_height"]
            record["observedDepth"] = tip["block_no"] - data[0]["block_height"] + 1
            record["observedAtTip"] = tip
            print(stage, record["txHash"], "depth", record["observedDepth"])
        else:
            print(stage, "not yet indexed by independent Koios observer")
    save(out / "journal.json", journal)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("stage", choices=STAGES + ["observe"])
    parser.add_argument("--output", type=pathlib.Path, required=True)
    parser.add_argument("--submit-preview-only", action="store_true")
    options = parser.parse_args()
    if options.stage == "observe":
        observe(options.output)
    elif not options.submit_preview_only:
        parser.error("Submission requires explicit --submit-preview-only")
    else:
        run(options.output, options.stage)
