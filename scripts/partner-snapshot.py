#!/usr/bin/env python3
"""Write test/fixtures/partners.json: the partner contracts the fork tests touch, as they were at the pinned block.

Run the fork-backed suites first, so Foundry has cached every account and slot they read:
    forge test --root contracts --match-path "test/unit/*"
    python3 scripts/partner-snapshot.py

The file is a genesis-style alloc for `vm.loadAllocs`. It holds real bytecode and non-zero storage only. Zama's
contracts are left out: their test kit deploys its own.
"""
import json
import pathlib
import re

ROOT = pathlib.Path(__file__).resolve().parent.parent / "contracts"
BLOCK = int(re.search(r"FORK_BLOCK = ([\d_]+)", (ROOT / "test/unit/BaseUnitTest.sol").read_text()).group(1).replace("_", ""))
CACHE = pathlib.Path.home() / f".foundry/cache/rpc/bsc-testnet/{BLOCK}"
ZAMA = {
    "0x9adac873ae2f737af011f0778305cff0b220ac36",
    "0x24f6bbcd97e2fe90e43cb9c32b89a9828d8ece08",
    "0x1f7cad0c05fded5f988683adfdb4f242b310cdcb",
    "0xdd378841f0125656b97818d9d371e1027df4c424",
    "0xc320dd3d4e15d8e4c20dff42fe09aa936a88b3ed",
    "0x7bdfa66e82659de3e47c6bc69e97b82f7142441e",
}


def bytecode(code):
    if not code:
        return None
    body = next(iter(code.values()))
    if "Eip7702" in code:
        return None  # a wallet, not a contract
    return body["bytecode"][: 2 + 2 * body["original_len"]]


def main():
    cache = json.loads(CACHE.read_text())
    out = {}
    for address, account in sorted(cache["accounts"].items()):
        code = bytecode(account.get("code"))
        if address in ZAMA or not code or code == "0x":
            continue
        storage = {
            "0x" + slot[2:].rjust(64, "0"): "0x" + value[2:].rjust(64, "0")
            for slot, value in sorted(cache["storage"].get(address, {}).items())
            if int(value, 16)
        }
        out[address] = {"balance": account["balance"], "nonce": hex(account["nonce"]), "code": code, "storage": storage}
    target = ROOT / "test/fixtures/partners.json"
    target.write_text(json.dumps(out, indent=1) + "\n")
    print(f"{len(out)} contracts, {sum(len(a['storage']) for a in out.values())} slots, {target.stat().st_size:,} bytes")


main()
