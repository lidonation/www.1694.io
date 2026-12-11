import importlib.util
import pathlib
import unittest
from unittest import mock

spec = importlib.util.spec_from_file_location(
    "check", pathlib.Path(__file__).with_name("check.py")
)
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)

# Vectors cross-checked with the backend's bech32 package; the zero committee
# key hash is the CIP-129 example.
POOL = "pool1pu5jlj4q9w9jlxeu370a3c9myx47md5j5m2str0naunn2q3lkdy"
POOL_HASH = "0f292fcaa02b8b2f9b3c8f9fd8e0bb21abedb692a6d5058df3ef2735"
CC_HOT_105 = "cc_hot1edheqc47tfq79zwdwqwe32kn8ken90s5zv0yk4l6luldv6gcrxh"
CC_HOT_129 = "cc_hot1qt9klyrzhedyrc5fe4cpmx926v7mxv47zsf3uj6hltlna4sarg8ww"
CC_HOT_HASH = "cb6f9062be5a41e289cd701d98aad33db332be14131e4b57faff3ed6"
CC_HOT_ZERO = "cc_hot1qgqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqvcdjk7"
CC_HOT_SCRIPT = "cc_hot1qvqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqv2arke"
# POOL's hash with the spare padding bit set and the checksum recomputed, so
# only the padding check can refuse it.
POOL_BAD_PADDING = "pool1pu5jlj4q9w9jlxeu370a3c9myx47md5j5m2str0naunnta8trsk"


class RoleKeyHash(unittest.TestCase):
    def test_known_ids(self):
        self.assertEqual(m.role_key_hash(POOL, "pool").hex(), POOL_HASH)
        self.assertEqual(m.role_key_hash(POOL.upper(), "pool").hex(), POOL_HASH)
        for role_id in [CC_HOT_105, CC_HOT_129]:
            self.assertEqual(m.role_key_hash(role_id, "cc_hot").hex(), CC_HOT_HASH)
        self.assertEqual(m.role_key_hash(CC_HOT_ZERO, "cc_hot"), bytes(28))

    def test_refuses_malformed_or_wrong_ids(self):
        for role_id, prefix in [
            (POOL[:-1] + "q", "pool"),
            (POOL[:5] + POOL[5:].upper(), "pool"),
            (POOL, "cc_hot"),
            (CC_HOT_105, "pool"),
            (CC_HOT_SCRIPT, "cc_hot"),
            ("pool1", "pool"),
            ("pool1qqqqqqb", "pool"),
        ]:
            with self.assertRaises(ValueError, msg=role_id):
                m.role_key_hash(role_id, prefix)

    def test_refuses_non_zero_padding(self):
        with self.assertRaisesRegex(ValueError, "padding"):
            m.role_key_hash(POOL_BAD_PADDING, "pool")


class Signer(unittest.TestCase):
    def test_failure_names_the_tool_error(self):
        failed = mock.Mock(returncode=2, stdout="", stderr="usage\nError: bad key\n")
        with (
            mock.patch.object(m.subprocess, "run", return_value=failed),
            self.assertRaisesRegex(RuntimeError, "sign returned 2: Error: bad key"),
        ):
            m.signer("sign", cwd=".")

    def test_missing_tool_is_reported(self):
        with (
            mock.patch.object(m.shutil, "which", return_value=None),
            self.assertRaisesRegex(SystemExit, "not on PATH"),
        ):
            m.check()


if __name__ == "__main__":
    unittest.main()
