import { useState } from "react";
import { Link } from "react-router-dom";
import { ScanLine } from "lucide-react";
import { addressUrl, DEPLOYMENTS, shortHex, txUrl } from "../lib/contracts";
import { launcherLabel } from "../lib/launcher-kind";
import { checkDeployments, targets } from "../lib/deployment-check";
import { Hint, HintButton } from "./HintButton";
import { FlapMark } from "./FlapMark";
import { FourMemeMark } from "./FourMemeMark";

const { cipherraise: flap, openfour } = DEPLOYMENTS;

function AddressLink({ address }: { address: string }) {
  return (
    <a className="accent-link num" href={addressUrl(address)} target="_blank" rel="noreferrer" title={address}>
      {shortHex(address)}
    </a>
  );
}

export function DeploymentChecks() {
  const [result, setResult] = useState<Awaited<ReturnType<typeof checkDeployments>>>();
  const [state, setState] = useState<"idle" | "checking" | "backup" | "failed">("idle");
  const busy = state === "checking" || state === "backup";
  async function check() {
    setState("checking");
    setResult(undefined);
    try {
      const { readRecording } = await import("../lib/public-reads");
      setResult(await readRecording((client, backup) => {
        if (backup) setState("backup");
        return checkDeployments(client);
      }));
      setState("idle");
    } catch {
      setState("failed");
    }
  }
  return (
    <section className="receipt-trail stack-md" aria-labelledby="contracts-heading">
      <h2 className="wb-section__title" id="contracts-heading">Contracts in this build</h2>
      <div className="row-wrap recorded-check">
        <HintButton type="button" className="btn btn--primary btn--sm" reason={busy && "Wait for the testnet reads to finish."}
          aria-busy={busy} onClick={check}>
          <ScanLine size={16} aria-hidden="true" />
          {busy ? "Checking contracts" : state === "failed" ? "Retry check" : result ? "Check again" : "Check contracts on chain"}
        </HintButton>
        <p role="status" className={result ? result.mismatches.length ? "err-txt" : "ok-txt" : "meta-txt"}>
          {result ? <>
            {result.mismatches.length ? `Do not sign. Mismatch: ${result.mismatches.join(", ")} at ` : "Both Flap beacons and all three listed OpenFour factories matched at "}
            <a className="accent-link" href={`https://testnet.bscscan.com/block/${result.blockNumber}`} target="_blank" rel="noreferrer">
              block {result.blockNumber.toString()}
            </a>.
          </> : state === "failed" ? "Could not verify the contracts. Retry before signing."
            : state === "backup" ? "Retrying with a second testnet node..."
            : busy ? "Reading BSC Testnet..." : "Compare the addresses below with BSC Testnet. No wallet needed."}
        </p>
      </div>
      <div className="preset-checks">
        {(["flap", "openfour"] as const).map(kind => {
          const isFlap = kind === "flap";
          return (
            <article key={kind} className="stack-sm">
              <h3 className="row-wrap">
                {isFlap ? <FlapMark className="target-pill-mark" /> : <FourMemeMark className="target-pill-mark" />}
                {isFlap ? launcherLabel(flap.version) : "OpenFour testnet fork"}
              </h3>
              {targets.filter(target => ("beacon" in target) === isFlap).map(target => (
                <div className="contract-record stack-xs" key={target.factory}>
                  <strong>{target.label}{"version" in target && ` · ${launcherLabel(target.version)}`}</strong>
                  <dl className="meta-txt">
                    <div className="row-between"><dt>Factory</dt><dd><AddressLink address={target.factory} /></dd></div>
                    {"beacon" in target && <div className="row-between"><dt>Beacon</dt><dd><AddressLink address={target.beacon} /></dd></div>}
                    <div className="row-between"><dt>Implementation</dt><dd><AddressLink address={target.implementation} /></dd></div>
                  </dl>
                </div>
              ))}
              {isFlap ? <>
                <div className="with-hint"><strong>Waiting for Flap’s Guardian · Not active on legacy beacon</strong>
                <Hint label="About the Guardian">Only the Guardian can switch the beacons. Launcher {flap.pendingGuardianApproval.launcher.version} is staged for the legacy v3.0.0 beacon (preserves legacy flags alongside MinCrowd and cancellable unwrap). Vault {flap.pendingGuardianApproval.vault.version} limits how much revenue syncs at once and replaces the unused {flap.supersededVault.version} candidate.</Hint></div>
                <div className="row-wrap">
                  {Object.entries(flap.pendingGuardianApproval).map(([name, candidate]) => (
                    <span key={name} className="row-wrap">
                      <a href={txUrl(candidate.txHash)} className="accent-link" target="_blank" rel="noreferrer">
                        {name === "launcher" ? "Launcher" : "Vault"} {candidate.version} deployment
                      </a>
                      <a href={`https://repo.sourcify.dev/97/${candidate.address}`} className="accent-link" target="_blank" rel="noreferrer">
                        source
                      </a>
                    </span>
                  ))}
                </div>
              </> : <>
                <p className="meta-txt with-hint"><span>New raises use the <a className="accent-link" href={txUrl(openfour.txHashes.launcherFactory)} target="_blank" rel="noreferrer">new {launcherLabel(openfour.version)} factory</a> on our testnet fork, not Four.meme production.</span>
                <Hint label="About the fork factory">It never opens the total of a failed raise, and it returns money above the hard cap. Existing raises keep their original code. New raises require a nonzero settings hash on chain. Launch must use the same settings. The signer also checks the factory, quote adapter and exact preset hash for supported versions (v1.1 through v1.5).</Hint></p>
                <Link className="accent-link" to="/proof?run=22">Run 22 receipts · {launcherLabel(openfour.version)}</Link>
              </>}
            </article>
          );
        })}
      </div>
    </section>
  );
}
