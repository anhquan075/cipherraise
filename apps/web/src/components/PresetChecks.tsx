import { ArrowRight, Check } from "lucide-react";
import { Link } from "react-router-dom";
import snapshot from "../data/preset-checks.json";
import { addressUrl } from "../lib/contracts";
import { FlapMark } from "./FlapMark";
import { FourMemeMark } from "./FourMemeMark";
import { Hint } from "./HintButton";

export function PresetChecks() {
  return (
    <section className="receipt-trail stack-md" aria-labelledby="preset-title">
      <div className="row-between">
        <h2 className="wb-section__title" id="preset-title">Preset checks</h2>
        <span className="meta-txt">
          {snapshot.date} · BSC Testnet{" "}
          <a className="accent-link" href={`https://testnet.bscscan.com/block/${snapshot.block}`} target="_blank" rel="noreferrer">
            block {snapshot.block}
          </a>
        </span>
      </div>
      <p className="with-hint">All five presets passed on local forks. No transactions were sent.
        <Hint label="About these checks">Each preset passed creation simulation and launched at its minimum.</Hint>
      </p>
      <div className="preset-checks">
        {(["flap", "openfour"] as const).map(target => {
          const { version, factory, minimums } = snapshot[target];
          const flap = target === "flap";
          const name = flap ? "Flap Portal" : "Four.meme · OpenFour fork";
          return (
            <article key={target} className="stack-sm">
              <h3 className="row-wrap">
                {flap ? <FlapMark className="target-pill-mark" /> : <FourMemeMark className="target-pill-mark" />}
                {name}
              </h3>
              <a className="accent-link meta-txt" href={addressUrl(factory)} target="_blank" rel="noreferrer">
                {version} factory
              </a>
              <table aria-label={name}>
                <thead>
                  <tr><th>Preset</th><th>Minimum</th><th>Create<br />simulation</th><th>Fork<br />launch</th></tr>
                </thead>
                <tbody>
                  {Object.entries(minimums).map(([preset, amount]) => (
                    <tr key={preset}>
                      <th scope="row">{preset}</th>
                      <td className="num">{amount}{!flap && " cWBNB"}</td>
                      <td><Check role="img" aria-label="Passed" /></td>
                      <td><Check role="img" aria-label="Passed" /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="meta-txt with-hint">
                {flap ? "Both created a pool and tax vault" : "All three sold out with quote left to return"}
                <Hint label={`About the ${name} checks`}>
                  {flap
                    ? `The Portal quoted ${snapshot.saltFeeBNB} tBNB to lock a salt.`
                    : "The factory rejected an empty settings hash. New raises use v1.4, with an optional minimum crowd and cancellable cWBNB. Run 13 launched on v1.4 with a separate preset of our own. A live launch needs the fork’s Core signer."}
                </Hint>
              </p>
              <Link className="btn btn--ghost btn--sm" to={`/proof?run=${flap ? 10 : 13}&step=launch`}>
                Run {flap ? 10 : 13} testnet receipts <ArrowRight size={15} aria-hidden="true" />
              </Link>
            </article>
          );
        })}
      </div>
      <details className="preset-method meta-txt">
        <summary>Reproduce the checks</summary>
        <p>Run from the repository root. Creation needs a BSC Testnet RPC with historical state. Remove <code>--snapshot</code> for the latest block. Fork tests use mock encryption and a test signer. OpenFour also tests the deployed factory with a fresh wrapper. Runs 4 and 7 are separate recorded launches.</p>
        <code>pnpm exec tsx apps/web/scripts/check-demo-targets.ts --snapshot</code>
        <code>forge test --root contracts --match-test 'test_demo.*AtMinimum'</code>
      </details>
    </section>
  );
}
