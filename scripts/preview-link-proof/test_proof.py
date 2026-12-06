import importlib.util
import pathlib
import unittest

spec = importlib.util.spec_from_file_location(
    "proof", pathlib.Path(__file__).with_name("proof.py")
)
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)


class Safety(unittest.TestCase):
    def test_network(self):
        for magic, network in [(764824073, "mainnet"), (1, "testnet"), (2, "mainnet")]:
            with self.assertRaises(ValueError):
                m.assert_preview("preview", {"networkMagic": magic, "network": network})
        m.assert_preview("preview", {"networkMagic": 2, "network": "testnet"})
        with self.assertRaises(ValueError):
            m.assert_preview("mainnet", {"networkMagic": 2, "network": "testnet"})

    def test_metadata_shape(self):
        expected = {
            "entity": "ent_preview519",
            "action": ["a" * 64, 0],
            "nonce": "b" * 32,
        }
        self.assertTrue(m.metadata_matches(expected, expected))
        for wrong in [
            "b" * 32,
            dict(expected, extra=True),
            dict(expected, action=["a" * 64, 1]),
            dict(expected, nonce="c" * 32),
            None,
        ]:
            self.assertFalse(m.metadata_matches(wrong, expected))

    def test_credential_requirement_not_witness_alone(self):
        h = bytes.fromhex("a" * 56)
        s = [1, h]
        self.assertEqual(m.required_kinds({5: {b"\xf0" + h: 0}}, h), ["withdrawal"])
        for tag, name in [
            (2, "delegation"),
            (7, "registration"),
            (8, "deregistration"),
            (9, "delegation"),
        ]:
            self.assertEqual(m.required_kinds({4: [[tag, s, 2000000]]}, h), [name])
        for body in [{}, {4: [[0, s]]}, {4: [[7, [1, b"b" * 28], 2000000]]}]:
            self.assertEqual(m.required_kinds(body, h), [])


class RecordedEvidence(unittest.TestCase):
    def test_all_transactions_and_controls(self):
        import json

        import cbor2

        out = (
            pathlib.Path(__file__).parents[2] / "docs/implementation/519-preview-proof"
        )
        j = json.loads((out / "journal.json").read_text())
        h = bytes.fromhex(j["scriptHash"])
        for stage in [
            "withdrawal",
            "delegation",
            "deregistration",
            "registration",
            "legacy-registration",
            "plain-payment",
            "drep-text",
        ]:
            with self.subTest(stage=stage):
                r = j["transactions"][stage]
                self.assertTrue(r["accepted"])
                d = cbor2.loads(
                    bytes.fromhex(
                        json.loads((out / (stage + ".signed.json")).read_text())[
                            "cborHex"
                        ]
                    )
                )
                self.assertEqual(d[0][2], r["feeLovelace"])
                actual = m.untag(d[3])[0][1694]
                if stage != "drep-text":
                    self.assertTrue(m.metadata_matches(actual, r["metadata"]["1694"]))
                else:
                    self.assertFalse(
                        m.metadata_matches(
                            actual, j["transactions"]["withdrawal"]["metadata"]["1694"]
                        )
                    )
                kinds = m.required_kinds(d[0], h)
                if stage in [
                    "withdrawal",
                    "delegation",
                    "deregistration",
                    "registration",
                ]:
                    self.assertEqual(kinds, [stage])
                    scripts = m.untag(d[1][1])
                    self.assertTrue(any(m.native_script_hash(s) == h for s in scripts))
                    refusal = json.loads(
                        (out / (stage + ".missing-witness-response.json")).read_text()
                    )["error"]
                    self.assertEqual(refusal["code"], 3103)
                    self.assertEqual(
                        refusal["data"]["failingNativeScripts"], [j["scriptHash"]]
                    )
                else:
                    self.assertEqual(kinds, [])
                observed = json.loads((out / (stage + ".koios.json")).read_text())[0]
                # Koios independently reports the operation on the script reward account.
                touched = {w["stake_addr"] for w in observed["withdrawals"]} | {
                    c["info"].get("stake_address") for c in observed["certificates"]
                }
                if stage in ["plain-payment", "drep-text"]:
                    self.assertNotIn(j["rewardAddress"], touched)
                else:
                    self.assertIn(j["rewardAddress"], touched)
                self.assertEqual(int(observed["fee"]), r["feeLovelace"])
                self.assertEqual(int(observed["deposit"]), r["depositDeltaLovelace"])
                self.assertEqual(observed["metadata"]["1694"], r["metadata"]["1694"])
                self.assertGreaterEqual(r["observedDepth"], 1)
        self.assertIsNone(j["depthApproval"])
        self.assertEqual(j["gatewaySupportedKinds"], [])


class StageOrder(unittest.TestCase):
    def test_refuses_to_continue_after_an_unaccepted_stage(self):
        import json
        import os
        import shutil
        import tempfile
        from unittest.mock import patch

        evidence = (
            pathlib.Path(__file__).parents[2] / "docs/implementation/519-preview-proof"
        )

        def fake_rpc(method, params=None):
            name = {
                "queryNetwork/genesisConfiguration": "genesis.json",
                "queryLedgerState/protocolParameters": "ogmios-protocol-parameters.json",
            }[method]
            return {"result": json.loads((evidence / name).read_text())}

        cli_params = json.loads((evidence / "cli-protocol-parameters.json").read_text())
        with tempfile.TemporaryDirectory() as t:
            out = pathlib.Path(t)
            journal = json.loads((evidence / "journal.json").read_text())
            journal["transactions"] = {
                k: journal["transactions"][k] for k in ["setup", "action"]
            }
            journal["transactions"]["action"]["accepted"] = False
            (out / "journal.json").write_text(json.dumps(journal))
            with (
                patch.dict(os.environ, {"CARDANO_NETWORK": "preview"}),
                patch.object(m, "rpc", side_effect=fake_rpc),
                patch.object(m, "request", return_value=cli_params),
                patch.object(m, "derive") as derive,
                self.assertRaisesRegex(ValueError, "not accepted"),
            ):
                m.run(out, "withdrawal")
            derive.assert_not_called()
            shutil.rmtree(out, ignore_errors=True)


class GatewayEvidence(unittest.TestCase):
    def test_only_complete_evidence_supports_positive_kinds(self):
        import json
        import os
        import shutil
        import tempfile
        from unittest.mock import patch

        import gateway

        evidence = (
            pathlib.Path(__file__).parents[2] / "docs/implementation/519-preview-proof"
        )
        j = json.loads((evidence / "journal.json").read_text())

        def fake_fetch(base, route, key):
            if route == "genesis":
                return {"status": 200, "body": {"network_magic": 2}}
            if route.startswith("blocks/"):
                return {"status": 200, "body": {"height": 1, "time": 1796564994}}
            txhash = route.split("/")[1]
            stage, r = next(
                (k, v) for k, v in j["transactions"].items() if v["txHash"] == txhash
            )
            suffix = route.split("/")[2:]
            if suffix == ["cbor"]:
                body = {
                    "cbor": json.loads(
                        (evidence / (stage + ".signed.json")).read_text()
                    )["cborHex"]
                }
            elif suffix == ["metadata"]:
                body = (
                    []
                    if r["metadata"] is None
                    else [{"label": "1694", "json_metadata": r["metadata"]["1694"]}]
                )
            elif not suffix:
                body = {
                    "fees": str(r["feeLovelace"]),
                    "block": "a" * 64,
                    "block_height": 1,
                }
            else:
                body = []
            return {"status": 200, "body": body}

        with (
            tempfile.TemporaryDirectory() as t,
            patch.dict(
                os.environ,
                {
                    "CARDANO_API_URL": "http://preview-gateway/api/v0",
                    "CARDANO_API_PROJECT_ID": "dummy",
                },
            ),
        ):
            out = pathlib.Path(t)
            shutil.copy(evidence / "journal.json", out / "journal.json")
            with patch.object(gateway, "fetch", side_effect=fake_fetch):
                gateway.record(out)
            result = json.loads((out / "gateway-results.json").read_text())
            for stage in ["withdrawal", "delegation", "deregistration", "registration"]:
                self.assertTrue(result[stage]["supportedByGateway"])
            for stage in ["plain-payment", "legacy-registration", "drep-text"]:
                self.assertFalse(result[stage]["supportedByGateway"])

            def missing_cbor(base, route, key):
                return (
                    {"status": 404, "body": None}
                    if route.endswith("/cbor")
                    else fake_fetch(base, route, key)
                )

            with patch.object(gateway, "fetch", side_effect=missing_cbor):
                gateway.record(out)
            self.assertTrue(
                all(
                    not r["supportedByGateway"]
                    for r in json.loads(
                        (out / "gateway-results.json").read_text()
                    ).values()
                )
            )

            def incomplete_detail(base, route, key):
                # No fee, a list where an object is expected: classify, never crash.
                if route.count("/") == 1 and route.startswith("txs/"):
                    return {"status": 200, "body": {"block": "a" * 64}}
                if route.endswith("/metadata"):
                    return {"status": 200, "body": {"unexpected": "shape"}}
                return fake_fetch(base, route, key)

            with patch.object(gateway, "fetch", side_effect=incomplete_detail):
                gateway.record(out)
            self.assertTrue(
                all(
                    not r["supportedByGateway"]
                    for r in json.loads(
                        (out / "gateway-results.json").read_text()
                    ).values()
                )
            )


if __name__ == "__main__":
    unittest.main()
