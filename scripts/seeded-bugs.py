#!/usr/bin/env python3
"""Prove the randomised contract tests can fail: plant one bug at a time in a copy and require a test to catch it.

    python3 scripts/seeded-bugs.py              # all of them, 4 at a time
    python3 scripts/seeded-bugs.py excess-kept  # one
    python3 scripts/seeded-bugs.py --shard 1/5  # the first of five parts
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
OPEN4_PRICE = "src/adapters/OpenFourPriceLauncher.sol"
TRADE = "src/adapters/openfour-modules/CipherRaiseTradeModule.sol"
DATA = "src/adapters/openfour-modules/CipherRaiseCustomData.sol"
MATH = "src/ShareMath.sol"
VAULT = "src/vault/CrowdTaxVault.sol"
CANCEL = "src/quote/CancellableConfidentialQuoteToken.sol"
PRICE = "src/ConfidentialPriceLauncher.sol"
LEVELS = "src/PriceLevels.sol"
LIST = "src/whitelist/PrivateWhitelist.sol"
LIST_RAISE = "src/whitelist/WhitelistCrowdLauncher.sol"

# name: (file, the line as it is, the line with the bug)
BUGS = {
    # --- Flap v3.3.0 lifecycle & math ---
    "wallet-limit-ignored": (FLAP, "FHE.sub(eWalletCap, prev) : eWalletCap", "eWalletCap : eWalletCap"),
    "failed-total-published": (FLAP, "FHE.select(met, totalRaised, eZero)", "FHE.select(met, totalRaised, totalRaised)"),
    "crowd-not-required": (FLAP, "FHE.and(met, FHE.ge(nonzeroCount, minContributors))", "FHE.or(met, FHE.ge(nonzeroCount, minContributors))"),
    "crowd-off-by-one": (FLAP, "FHE.ge(nonzeroCount, minContributors)", "FHE.gt(nonzeroCount, minContributors)"),
    "minimum-off-by-one": (FLAP, "FHE.ge(totalRaised, minRaise)", "FHE.gt(totalRaised, minRaise)"),
    "counting-unit-above-wallet-limit": (MATH, "if (unit > walletCap) unit = walletCap;", ""),
    "share-rounds-against-the-reserve": (MATH, "FHE.div(numerator, uint128(revealedTotal))", "FHE.add(FHE.div(numerator, uint128(revealedTotal)), uint128(1))"),
    "whole-total-enters-the-pool": (FLAP, "plainTotal - excessUnits()", "plainTotal"),
    "excess-kept": (FLAP, "if (excess != 0) _sendProRata(cQuote, contributor, recipient, excess);", ""),
    "flap-excess-off-by-one": (FLAP, "return total > cap ? total - cap : 0;", "return total > cap ? total - cap - 1 : 0;"),
    "flap-crowd-threshold-ignored": (FLAP, "ebool crossed = FHE.and(FHE.lt(prevSafe, unit), FHE.ge(updatedContrib, unit));", "ebool crossed = FHE.ge(updatedContrib, unit);"),
    "flap-refund-does-not-zero": (FLAP, "contributions[msg.sender] = zero;", ""),
    "flap-overcap-added-to-total": (FLAP, "euint64 updatedTotal = FHE.add(totalRaised, amountOk);", "euint64 updatedTotal = FHE.add(totalRaised, amount);"),
    # --- Flap v3.3.0 & CrowdTaxVault guards/ACL/relayer ---
    "flap-only-quote-token-bypass": (FLAP, "if (msg.sender != cQuote) revert OnlyQuoteToken();", ""),
    "flap-sale-still-open-bypass": (FLAP, "if (block.timestamp < saleDeadline) revert SaleStillOpen();", ""),
    "flap-close-timeout-bypass": (FLAP, "if (block.timestamp < closedAt + CLOSE_TIMEOUT) revert CloseNotTimedOut();", ""),
    "flap-abort-delay-bypass": (FLAP, "if (block.timestamp < finalizedAt + ABORT_LAUNCH_DELAY) revert AbortDelayNotElapsed();", ""),
    "flap-double-claim-allowed": (FLAP, "if (claimed(contributor)) revert AlreadyClaimed();", ""),
    "flap-only-tax-vault-bypass": (FLAP, "if (msg.sender != taxVault || taxVault == address(0)) revert OnlyTaxVault();", ""),
    "flap-auditor-acl-dropped": (FLAP, "if (_auditor != address(0)) FHE.allow(handle, _auditor);", ""),
    "tax-paid-twice": (VAULT, None, None),
    "vault-relayer-binding-bypass": (VAULT, "if (msg.sender != relayer) revert UnauthorizedRelayer();", ""),
    "vault-nonce-not-incremented": (VAULT, "uint256 nonce = claimNonces[contributor]++;", "uint256 nonce = claimNonces[contributor];"),
    # --- OpenFour v1.5.0 lifecycle ---
    "openfour-excess-kept": (OPEN4, "leftoverUnits = units + excessUnits();", "leftoverUnits = units;"),
    "openfour-failed-total-published": (OPEN4, "FHE.select(met, totalRaised, eZero)", "FHE.select(met, totalRaised, totalRaised)"),
    "openfour-crowd-not-required": (OPEN4, "FHE.and(met, FHE.ge(nonzeroCount, minContributors))", "FHE.or(met, FHE.ge(nonzeroCount, minContributors))"),
    "openfour-minimum-off-by-one": (OPEN4, "FHE.ge(totalRaised, minRaise)", "FHE.gt(totalRaised, minRaise)"),
    "openfour-wallet-limit-ignored": (OPEN4, "FHE.sub(eWalletCap, prev) : eWalletCap", "eWalletCap : eWalletCap"),
    # --- OpenFour v1.5.0 createArgs & refund guards ---
    "openfour-max-raise-bps-bypass": (OPEN4, "raiseAmount > (quoteWei * MAX_RAISE_BPS) / BPS_DENOMINATOR", "raiseAmount > quoteWei"),
    "openfour-min-raise-bps-bypass": (OPEN4, "raiseAmount < (quoteWei * MIN_RAISE_BPS) / BPS_DENOMINATOR", "raiseAmount == 0"),
    "openfour-params-hash-bypass": (OPEN4, ") != paramsHash", ") == bytes32(0)"),
    "openfour-preset-id-bypass": (OPEN4, 'if (a.presetId != presetId) revert InvalidCreateArgs("presetId");', ""),
    "openfour-abort-delay-bypass": (OPEN4, "if (block.timestamp < finalizedAt + ABORT_LAUNCH_DELAY) revert AbortDelayNotElapsed();", ""),
    "openfour-double-refund-allowed": (OPEN4, "if (flags & FLAG_REFUNDED != 0) revert AlreadyRefunded();", ""),
    # --- OpenFour modules & CancellableConfidentialQuoteToken ---
    "trade-module-allows-sniper": (TRADE, "if (ctx.isBuy && ctx.trader != linkedLauncher) {", "if (false) {"),
    "trade-module-blocks-sells": (TRADE, "if (ctx.isBuy && ctx.trader != linkedLauncher) {", "if (ctx.trader != linkedLauncher) {"),
    "trade-module-blocks-launcher": (TRADE, "if (ctx.isBuy && ctx.trader != linkedLauncher) {", "if (ctx.isBuy) {"),
    "custom-data-core-guard-bypass": (DATA, "if (msg.sender != fourCore) revert OnlyFourCore(msg.sender);", ""),
    "custom-data-wrong-token-afterhook": (DATA, "tradeCount += 1;", "tradeCount += 2;"),
    "custom-data-migrated-flag-missing": (DATA, "migrated = true;", "migrated = false;"),
    "cancellable-auth-bypass": (CANCEL, "if (msg.sender != origin) revert UnauthorizedCancel(msg.sender, origin);", ""),
    "cancellable-timeout-bypass": (CANCEL, "if (block.timestamp < requestedAt + UNWRAP_TIMEOUT) {", "if (false) {"),
    "cancellable-no-mint-on-cancel": (CANCEL, "_mint(origin, amount);", ""),
    # --- price-v0.1.0 & PriceLevels ---
    "price-maximum-off-by-one": (LEVELS, "FHE.ge(level, k)", "FHE.gt(level, k)"),
    "price-pool-off-by-one": (LEVELS, "FHE.ge(book.demand[k], poolUnitsAt(low, high, k))", "FHE.gt(book.demand[k], poolUnitsAt(low, high, k))"),
    "price-crowd-not-required": (LEVELS, "FHE.and(fills, FHE.ge(book.crowd[k], minCrowd))", "FHE.or(fills, FHE.ge(book.crowd[k], minCrowd))"),
    "price-crowd-counts-losers": (LEVELS, "FHE.and(accepts, counted)", "counted"),
    "price-whole-demand-opened": (LEVELS, "FHE.select(fills, book.demand[k], units)", "FHE.select(fills, book.demand[0], units)"),
    "price-level0-skipped": (LEVELS, "_addTo(book, 0, credited, counted, countedUnit != 0);", ""),
    "price-pool-step-math-wrong": (LEVELS, "return low + uint64((uint256(high - low) * k) / (COUNT - 1));", "return low + uint64((uint256(high - low) * k) / COUNT);"),
    "price-wallet-limit-ignored": (PRICE, "FHE.select(ok, amount, eZero)", "amount"),
    "price-loser-gets-tokens": (PRICE, "FHE.select(FHE.ge(maxLevel[contributor], level), amount, eZero)", "amount"),
    "price-loser-money-kept": (PRICE, "FHE.sub(contributions[contributor], winning)", "FHE.sub(winning, winning)"),
    "price-excess-kept": (PRICE, "back = mayLose ? FHE.add(back, part) : part;", "back = mayLose ? back : part;"),
    "price-whole-demand-enters-the-pool": (PRICE, "return revealedTotal == 0 ? 0 : poolUnitsAt(clearingLevel);", "return revealedTotal;"),
    # --- price-v0.1.0 guards & maxLevel privacy ---
    "price-auditor-reads-maxlevel": (PRICE, "FHE.allow(stored, msg.sender);", "FHE.allow(stored, msg.sender); if (auditor != address(0)) FHE.allow(stored, auditor);"),
    "price-maxlevel-public-leak": (PRICE, "FHE.allow(stored, msg.sender);", "FHE.allow(stored, msg.sender); FHE.makePubliclyDecryptable(stored);"),
    "price-max-not-required": (PRICE, "if (!FHE.isInitialized(level)) revert MaxPriceNotSet();", ""),
    "price-replace-max-after-contrib": (PRICE, "if (hasContributed(msg.sender)) revert AlreadyContributed();", ""),
    "price-loser-earns-dividends": (PRICE, "amt = _winningAmount(contributor);", "amt = contributions[contributor];"),
    # --- openfour-price-v0.1.0 auction & solvency ---
    "openfour-price-wallet-limit-ignored": (OPEN4_PRICE, "FHE.select(ok, amount, eZero)", "amount"),
    "openfour-price-loser-gets-tokens": (OPEN4_PRICE, "FHE.select(FHE.ge(maxLevel[contributor], level), amount, eZero)", "amount"),
    "openfour-price-loser-money-kept": (OPEN4_PRICE, "FHE.sub(contributions[contributor], winning)", "FHE.sub(winning, winning)"),
    "openfour-price-excess-kept": (OPEN4_PRICE, "leftoverUnits = units + excessUnits();", "leftoverUnits = units;"),
    "openfour-price-whole-demand-enters-pool": (OPEN4_PRICE, "return revealedTotal == 0 ? 0 : poolUnitsAt(clearingLevel);", "return revealedTotal;"),
    "openfour-price-excess-part-skipped": (OPEN4_PRICE, "back = mayLose ? FHE.add(back, part) : part;", "back = mayLose ? back : part;"),
    # --- private whitelist ---
    "whitelist-not-checked-by-the-raise": (LIST_RAISE, "if (!whitelist.isAdmitted(address(this), from)) revert NotOnWhitelist();", ""),
    "whitelist-hook-not-called": (FLAP, "        _checkContributor(from);\n", ""),
    "whitelist-proof-ignored": (LIST, ")) revert InvalidProof();", ")) {}"),
    "whitelist-wallet-not-in-the-proof": (LIST, "_signal(uint256(uint160(wallet)))", "_signal(uint256(uint160(msg.sender)))"),
    "whitelist-raise-not-in-the-proof": (LIST, "abi.encode(block.chainid, address(this), raise)", "abi.encode(block.chainid, address(this), address(this))"),
    "whitelist-member-joins-twice": (LIST, "nullifierUsed[raise][nullifier] = true;", ""),
    "whitelist-wallet-joins-twice": (LIST, "if (isAdmitted[raise][wallet]) revert WalletAlreadyJoined();", ""),
    "whitelist-anyone-sets-the-list": (LIST, "if (msg.sender != factory) revert OnlyFactory();", ""),
    "whitelist-empty-fingerprint-accepted": (LIST, "if (root == 0 || root >= FIELD) revert InvalidRoot();", ""),
}


FLAP_RUN = "FlapLifecycleFuzzTest"
SUITE = {
    "counting-unit-above-wallet-limit": "CountedUnitFuzzTest",
    "tax-paid-twice": "TaxVaultFuzzTest",
}

for _name in (
    "flap-only-quote-token-bypass",
    "flap-sale-still-open-bypass",
    "flap-close-timeout-bypass",
    "flap-abort-delay-bypass",
    "flap-double-claim-allowed",
    "flap-only-tax-vault-bypass",
    "flap-auditor-acl-dropped",
    "vault-relayer-binding-bypass",
    "vault-nonce-not-incremented",
):
    SUITE[_name] = "FlapGuardsFuzzTest"

for _name in (
    "openfour-excess-kept",
    "openfour-failed-total-published",
    "openfour-crowd-not-required",
    "openfour-minimum-off-by-one",
    "openfour-wallet-limit-ignored",
):
    SUITE[_name] = "OpenFourLifecycleFuzzTest"

for _name in (
    "openfour-max-raise-bps-bypass",
    "openfour-min-raise-bps-bypass",
    "openfour-params-hash-bypass",
    "openfour-preset-id-bypass",
    "openfour-abort-delay-bypass",
    "openfour-double-refund-allowed",
):
    SUITE[_name] = "OpenFourGuardsFuzzTest"

for _name in (
    "trade-module-allows-sniper",
    "trade-module-blocks-sells",
    "trade-module-blocks-launcher",
    "custom-data-core-guard-bypass",
    "custom-data-wrong-token-afterhook",
    "custom-data-migrated-flag-missing",
    "cancellable-auth-bypass",
    "cancellable-timeout-bypass",
    "cancellable-no-mint-on-cancel",
):
    SUITE[_name] = "ModulesAndTokenFuzzTest"

for _name in (
    "price-auditor-reads-maxlevel",
    "price-maxlevel-public-leak",
    "price-max-not-required",
    "price-replace-max-after-contrib",
    "price-loser-earns-dividends",
):
    SUITE[_name] = "PriceGuardsFuzzTest"

SUITE.update({name: "WhitelistFuzzTest" for name in BUGS if name.startswith("whitelist-")})
SUITE.update({name: "PriceLimitFuzzTest" for name in BUGS if name.startswith("price-") and name not in SUITE})
SUITE.update({name: "OpenFourPriceFuzzTest" for name in BUGS if name.startswith("openfour-price-")})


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
        # A skipped input would leave the marker of `STOP` behind, and every later run would pass without testing.
        if "vm.assume(" in source:
            raise SystemExit(f"{path.name}: use bound() instead of vm.assume(), or the planted bugs are not tested")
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


def _kill_group(proc):
    if proc.poll() is not None:
        return
    try:
        os.killpg(proc.pid, 9)
    except OSError:
        pass


KEEP_TEST = {
    "test/mocks/FaultyOpenFourCore.sol",
    "test/fork/FlapLaunchForkBase.sol",
    "test/fork/SettledFork.sol",
    "test/unit/BaseUnitTest.sol",
    "test/unit/OpenFourLauncher.t.sol",
    "test/unit/PriceLimit.t.sol",
    "test/unit/PriceLimitCost.t.sol",
    "test/unit/ShareMath.t.sol",
    "test/unit/TaxVault.t.sol",
    "test/unit/CreatorVesting.t.sol",
    "test/unit/Whitelist.t.sol",
}

FORGE_ENV = {**os.environ, "FOUNDRY_LINT_LINT_ON_BUILD": "false"}


def build_base(root):
    base = root / "base" / "contracts"
    shutil.copytree(ROOT / "contracts", base, ignore=shutil.ignore_patterns("broadcast", "deployments", "script", "out", "cache"))
    os.symlink(ROOT / "node_modules", root / "base" / "node_modules")
    for p in list((base / "test").rglob("*.sol")):
        rel = p.relative_to(base).as_posix()
        if not rel.startswith("test/fuzz/") and rel not in KEEP_TEST:
            p.unlink()
    stop_after_failure(base)
    proc = subprocess.run(
        ["forge", "build", "--no-lint", "--no-dynamic-test-linking"],
        cwd=base, env=FORGE_ENV, capture_output=True, text=True,
    )
    if proc.returncode != 0:
        raise SystemExit(f"base forge build failed:\n{proc.stdout}\n{proc.stderr}")
    return base


def run(args):
    name, root, base = args
    started = time.monotonic()
    file, old, new = BUGS.get(name, (FLAP, "", ""))
    work_root = root / f"w-{name}"
    work = work_root / "contracts"
    try:
        shutil.copytree(base, work, copy_function=shutil.copy2)
        os.symlink(ROOT / "node_modules", work_root / "node_modules")
        cache_file = work / "cache" / "solidity-files-cache.json"
        if cache_file.exists():
            cache_text = cache_file.read_text()
            cache_file.write_text(cache_text.replace(str(base), str(work)))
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
        if name != "none":
            path.write_text(mutated)
            bump = time.time() + 2
            os.utime(path, (bump, bump))
        proc = subprocess.Popen(
            ["forge", "test", "--no-dynamic-test-linking", "--match-contract", SUITE.get(name, FLAP_RUN), "--match-test", "testFuzz_", "--threads", "1"],
            cwd=work, env=FORGE_ENV, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, start_new_session=True,
        )
        try:
            out, _ = proc.communicate(timeout=300)
        except subprocess.TimeoutExpired:
            _kill_group(proc)
            proc.communicate()
            return name, f"TIMEOUT ({time.monotonic() - started:.0f}s)", False
        finally:
            _kill_group(proc)
        if "tests passed" not in out:
            return name, "BROKEN: did not compile", False
        failed = sorted(set(re.findall(r"^\[FAIL: ([^\]]*?)(?:;|:|\])", out, re.M)))
        verdict = ("caught: " + "; ".join(failed))[:150] if failed else "MISSED"
        if name == "none":
            verdict = "failed without a bug: " + "; ".join(failed) if failed else "passes"
        return name, f"{verdict} ({time.monotonic() - started:.0f}s)", bool(failed) != (name == "none")
    finally:
        shutil.rmtree(work_root, ignore_errors=True)


if __name__ == "__main__":
    names = sys.argv[1:] or list(BUGS)
    if names[0] == "--shard":
        part, parts = map(int, names[1].split("/"))
        if not 1 <= part <= parts:
            raise SystemExit(f"--shard {names[1]}: no such part")
        names = list(BUGS)[part - 1 :: parts]
    ok = True
    with tempfile.TemporaryDirectory(prefix="seeded-root-") as tmp:
        root = pathlib.Path(tmp)
        build_started = time.monotonic()
        base = build_base(root)
        print(f"base precompiled in {time.monotonic() - build_started:.1f}s ({len(names)} target(s))", flush=True)
        with cf.ThreadPoolExecutor(2) as pool:
            for name, verdict, caught in pool.map(run, [(n, root, base) for n in names]):
                ok &= caught
                print(f"{'ok ' if caught else 'BAD'} {name}: {verdict}", flush=True)
    sys.exit(0 if ok else 1)
