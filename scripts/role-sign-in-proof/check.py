"""Check Cardano Signer raw proofs with disposable pool and committee keys.

Run with cardano-signer on PATH: python3 scripts/role-sign-in-proof/check.py
Unit tests: python3 -m unittest discover -s scripts/role-sign-in-proof
"""

import hashlib
import json
import shutil
import subprocess
import tempfile
from pathlib import Path

ALPHABET = "qpzry9x8gf2tvdw0s3jn54khce6mua7l"
GENERATOR = [0x3B6A57B2, 0x26508E6D, 0x1EA119FA, 0x3D4233DD, 0x2A1462B3]
CHALLENGE = b"1694.io Voting Center fixture challenge"
# CIP-129 header byte for a committee hot key hash; 0x03 names a script.
CC_HOT_KEY_HASH = 0x02


def signer(*args, cwd, expected_status=0):
    result = subprocess.run(
        ["cardano-signer", *args],
        cwd=cwd,
        check=False,
        capture_output=True,
        text=True,
        timeout=30,
    )
    if result.returncode != expected_status:
        detail = (result.stderr.strip().splitlines() or [""])[-1]
        raise RuntimeError(
            f"cardano-signer {args[0]} returned {result.returncode}: {detail}"
        )
    return result.stdout.strip()


def polymod(values):
    checksum = 1
    for value in values:
        top = checksum >> 25
        checksum = (checksum & 0x1FFFFFF) << 5 ^ value
        for i, generator in enumerate(GENERATOR):
            if top >> i & 1:
                checksum ^= generator
    return checksum


def bech32_decode(value):
    """Decode BIP-173 bech32, refusing a bad checksum, mixed case or padding."""
    if value != value.lower() and value != value.upper():
        raise ValueError("Mixed-case bech32")
    hrp, separator, data = value.lower().rpartition("1")
    if not hrp or not separator or len(data) < 6 or set(data) - set(ALPHABET):
        raise ValueError("Malformed bech32")
    words = [ALPHABET.index(char) for char in data]
    expanded = [ord(c) >> 5 for c in hrp] + [0] + [ord(c) & 31 for c in hrp]
    if polymod(expanded + words) != 1:
        raise ValueError("Bad bech32 checksum")
    acc = bits = 0
    payload = bytearray()
    for word in words[:-6]:
        acc = (acc << 5 | word) & 0xFFF
        bits += 5
        if bits >= 8:
            bits -= 8
            payload.append(acc >> bits & 0xFF)
    if bits >= 5 or acc & ((1 << bits) - 1):
        raise ValueError("Non-zero bech32 padding")
    return hrp, bytes(payload)


def role_key_hash(role_id, prefix):
    """Key hash named by a pool ID or a CIP-105 or CIP-129 committee hot ID."""
    hrp, payload = bech32_decode(role_id.strip())
    if hrp == prefix == "cc_hot" and len(payload) == 29:
        if payload[0] != CC_HOT_KEY_HASH:
            raise ValueError("Committee hot credential is not a key hash")
        payload = payload[1:]
    if hrp != prefix or len(payload) != 28:
        raise ValueError(f"Unexpected {prefix} credential encoding")
    return payload


def check():
    if shutil.which("cardano-signer") is None:
        raise SystemExit("cardano-signer is not on PATH")
    with tempfile.TemporaryDirectory(prefix="1694-role-proof-") as name:
        root = Path(name)
        proofs = {}
        for role, prefix in [("pool", "pool"), ("cc-hot", "cc_hot")]:
            signer(
                "keygen",
                "--path",
                role,
                "--testnet",
                "--out-skey",
                f"{role}.skey",
                "--out-id",
                f"{role}.id",
                "--out-file",
                f"{role}.keys",
                cwd=root,
            )
            proof = json.loads(
                signer(
                    "sign",
                    "--data-hex",
                    CHALLENGE.hex(),
                    "--secret-key",
                    f"{role}.skey",
                    "--json",
                    cwd=root,
                )
            )
            key = bytes.fromhex(proof["publicKey"])
            signature = bytes.fromhex(proof["signature"])
            published_hash = role_key_hash((root / f"{role}.id").read_text(), prefix)
            if len(key) != 32 or len(signature) != 64:
                raise ValueError(f"Unexpected proof size for {role}")
            if hashlib.blake2b(key, digest_size=28).digest() != published_hash:
                raise ValueError(f"Proof public key does not match {role} ID")
            proofs[role] = (key.hex(), signature.hex())

        for role, other in [("pool", "cc-hot"), ("cc-hot", "pool")]:
            key, signature = proofs[role]
            for challenge, pubkey, accepted in [
                (CHALLENGE, key, True),
                (CHALLENGE + b"!", key, False),
                (CHALLENGE, proofs[other][0], False),
            ]:
                result = signer(
                    "verify",
                    "--data-hex",
                    challenge.hex(),
                    "--signature",
                    signature,
                    "--public-key",
                    pubkey,
                    cwd=root,
                    expected_status=0 if accepted else 1,
                )
                if result != ("true" if accepted else "false"):
                    raise ValueError(f"Unexpected verification result for {role}")
            print(
                f"{role}: role ID matches; original proof passes; altered payload and key fail"
            )


if __name__ == "__main__":
    check()
