#!/usr/bin/env python3
"""Prove the randomised contract tests can fail: plant one bug at a time in a copy and require a test to catch it.

    python3 scripts/seeded-bugs.py              # all of them, 4 at a time
    python3 scripts/seeded-bugs.py excess-kept  # one
    python3 scripts/seeded-bugs.py --shard 1/3  # the first of three parts
    python3 scripts/seeded-bugs.py none         # the same tests with no bug, which have to pass

Works on temporary copies; the repository is never touched. Needs no network.
"""
import concurrent.futures as cf
import os
import pathlib
import re
import shutil
import subprocess
import sys
import tempfile
import time

ROOT = pathlib.Path(__file__).resolve().parent.parent
FLAP = "src/ConfidentialCrowdLauncher.sol"
OPEN4 = "src/adapters/OpenFourCrowdLauncher.sol"
MATH = "src/ShareMath.sol"
VAULT = "src/vault/CrowdTaxVault.sol"
PRICE = "src/ConfidentialPriceLauncher.sol"
LEVELS = "src/PriceLevels.sol"

# name: (file, the line as it is, the line with the bug)
BUGS = {
    "wallet-limit-ignored": (FLAP, "FHE.sub(eWalletCap, prev) : eWalletCap", "eWalletCap : eWalletCap"),
    "failed-total-published": (FLAP, "FHE.select(met, totalRaised, eZero)", "FHE.select(met, totalRaised, totalRaised)"),
    "crowd-not-required": (FLAP, "FHE.and(met, FHE.ge(nonzeroCount, minContributors))", "FHE.or(met, FHE.ge(nonzeroCount, minContributors))"),
    "crowd-off-by-one": (FLAP, "FHE.ge(nonzeroCount, minContributors)", "FHE.gt(nonzeroCount, minContributors)"),
    "minimum-off-by-one": (FLAP, "FHE.ge(totalRaised, minRaise)", "FHE.gt(totalRaised, minRaise)"),
    "counting-unit-above-wallet-limit": (MATH, "if (unit > walletCap) unit = walletCap;", ""),
    "share-rounds-against-the-reserve": (MATH, "FHE.div(numerator, uint128(revealedTotal))", "FHE.add(FHE.div(numerator, uint128(revealedTotal)), uint128(1))"),
    "whole-total-enters-the-pool": (FLAP, "plainTotal - excessUnits()", "plainTotal"),
    "excess-kept": (FLAP, "if (excess != 0) _sendProRata(cQuote, contributor, recipient, excess);", ""),
    "openfour-excess-kept": (OPEN4, "leftoverUnits = units + excessUnits();", "leftoverUnits = units;"),
    "openfour-failed-total-published": (OPEN4, "FHE.select(met, totalRaised, eZero)", "FHE.select(met, totalRaised, totalRaised)"),
    "tax-paid-twice": (VAULT, None, None),
    "price-maximum-off-by-one": (LEVELS, "FHE.ge(level, k)", "FHE.gt(level, k)"),
    "price-pool-off-by-one": (LEVELS, "FHE.ge(book.demand[k], poolUnitsAt(low, high, k))", "FHE.gt(book.demand[k], poolUnitsAt(low, high, k))"),
    "price-crowd-not-required": (LEVELS, "FHE.and(fills, FHE.ge(book.crowd[k], minCrowd))", "FHE.or(fills, FHE.ge(book.crowd[k], minCrowd))"),
    "price-crowd-counts-losers": (LEVELS, "FHE.and(accepts, counted)", "counted"),
    "price-whole-demand-opened": (LEVELS, "FHE.select(fills, book.demand[k], units)", "FHE.select(fills, book.demand[0], units)"),
    "price-wallet-limit-ignored": (PRICE, "FHE.select(ok, amount, eZero)", "amount"),
    "price-loser-gets-tokens": (PRICE, "FHE.select(FHE.ge(maxLevel[contributor], level), amount, eZero)", "amount"),
    "price-loser-money-kept": (PRICE, "FHE.sub(contributions[contributor], winning)", "FHE.sub(winning, winning)"),
    "price-excess-kept": (PRICE, "back = mayLose ? FHE.add(back, part) : part;", "back = mayLose ? back : part;"),
    "price-whole-demand-enters-the-pool": (PRICE, "return revealedTotal == 0 ? 0 : poolUnitsAt(clearingLevel);", "return revealedTotal;"),
}


FLAP_RUN = "FlapLifecycleFuzzTest"
SUITE = {
    "openfour-excess-kept": "OpenFourLifecycleFuzzTest",
    "openfour-failed-total-published": "OpenFourLifecycleFuzzTest",
    "counting-unit-above-wallet-limit": "CountedUnitFuzzTest",
    "tax-paid-twice": "TaxVaultFuzzTest",
}


SUITE.update({name: "PriceLimitFuzzTest" for name in BUGS if name.startswith("price-")})


def tax_bug(source):
    """The payout forgets what the wallet already took."""
    new, n = re.subn(r"FHE\.sub\((entitled), already\)", r"\1", source, count=1)
    if n != 1:
        raise SystemExit("tax-paid-twice: the payout line moved, update this script")
    return new


STOP = """
    /// @dev A run that fails leaves its marker behind, and every later run ends at once.
    modifier stopAfterFailure() {
        if (!vm.exists("cache/run-failed")) {
            vm.writeFile("cache/run-failed", "");
            _;
            vm.removeFile("cache/run-failed");
        }
    }
"""


def stop_after_failure(work):
    """Foundry looks for a simpler failing input by running whole raises again, for up to half an hour per bug, and has
    no setting to turn that off. The input is hashed, so a simpler one tells us nothing: end the search at once."""
    for path in (work / "test/fuzz").glob("*.t.sol"):
        source = path.read_text()
        source, tests = re.subn(
            r"(function testFuzz_\w+\([^)]*\) public)(?: pure| view)?(?= \{)", r"\1 stopAfterFailure", source
        )
        if not tests:
            raise SystemExit(f"{path.name}: no random test found, update this script")
        # Only contracts that hold a random test need the modifier.
        parts = re.split(r"(?m)^(?=(?:abstract )?contract )", source)
        parts = [re.sub(r"\{\n", lambda m: "{" + STOP, p, count=1) if "stopAfterFailure" in p else p for p in parts]
        path.write_text("".join(parts))
    config = work / "foundry.toml"
    text = config.read_text()
    if text.count("fs_permissions = [") != 1:
        raise SystemExit("foundry.toml: fs_permissions moved, update this script")
    config.write_text(text.replace("fs_permissions = [", 'fs_permissions = [{ access = "read-write", path = "./cache" }, '))


def run(name):
    started = time.monotonic()
    file, old, new = BUGS.get(name, (FLAP, "", ""))
    with tempfile.TemporaryDirectory(prefix="seeded-") as tmp:
        work = pathlib.Path(tmp) / "contracts"
        shutil.copytree(ROOT / "contracts", work, ignore=shutil.ignore_patterns("broadcast", "deployments", "script"))
        os.symlink(ROOT / "node_modules", pathlib.Path(tmp) / "node_modules")
        path = work / file
        source = path.read_text()
        if name == "none":
            mutated = source
        elif old is None:
            mutated = tax_bug(source)
        else:
            if source.count(old) != 1:
                return name, f"STALE: found {source.count(old)} times in {file}", False
            mutated = source.replace(old, new)
        path.write_text(mutated)
        stop_after_failure(work)
        out = subprocess.run(
            ["forge", "test", "--match-contract", SUITE.get(name, FLAP_RUN), "--match-test", "testFuzz_", "--threads", "1"],
            cwd=work, capture_output=True, text=True,
        ).stdout
        if "tests passed" not in out:
            return name, "BROKEN: did not compile", False
        failed = sorted(set(re.findall(r"^\[FAIL: ([^\]]*?)(?:;|:|\])", out, re.M)))
        verdict = ("caught: " + "; ".join(failed))[:150] if failed else "MISSED"
        if name == "none":
            verdict = "failed without a bug: " + "; ".join(failed) if failed else "passes"
        return name, f"{verdict} ({time.monotonic() - started:.0f}s)", bool(failed) != (name == "none")


names = sys.argv[1:] or list(BUGS)
if names[0] == "--shard":
    part, parts = map(int, names[1].split("/"))
    if not 1 <= part <= parts:
        raise SystemExit(f"--shard {names[1]}: no such part")
    names = list(BUGS)[part - 1 :: parts]
ok = True
with cf.ThreadPoolExecutor(4) as pool:
    for name, verdict, caught in pool.map(run, names):
        ok &= caught
        print(f"{'ok ' if caught else 'BAD'} {name}: {verdict}", flush=True)
sys.exit(0 if ok else 1)
