import { HintButton } from "./HintButton";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Cpu } from "lucide-react";
import { PORTAL_ADDRESS, TOKEN_IMPL_ADDRESS } from "../lib/contracts";

interface MinedResult {
  salt: string;
  predictedToken: string;
  attempts: number;
  elapsedMs: number;
}

/** Runs the CREATE2 salt search in a Web Worker, so the page stays responsive while it works. */
export function SaltMiner() {
  const navigate = useNavigate();
  const [mining, setMining] = useState(false);
  const [mineAttempts, setMineAttempts] = useState(0);
  const [minedResult, setMinedResult] = useState<MinedResult | null>(null);

  const handleMineSalt = () => {
    setMinedResult(null);
    setMining(true);
    setMineAttempts(0);
    const worker = new Worker(new URL("../workers/salt.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (ev: MessageEvent) => {
      const msg = ev.data as {
        type: string;
        salt?: string;
        predictedToken?: string;
        attempts: number;
        elapsedMs: number;
      };
      setMineAttempts(msg.attempts);
      if (msg.type === "found" && msg.salt && msg.predictedToken) {
        setMinedResult({ salt: msg.salt, predictedToken: msg.predictedToken, attempts: msg.attempts, elapsedMs: msg.elapsedMs });
        setMining(false);
        worker.terminate();
      }
    };
    worker.postMessage({ portal: PORTAL_ADDRESS, tokenImpl: TOKEN_IMPL_ADDRESS });
  };

  return (
    <div className="well stack-sm" data-testid="sandbox-salt-miner">
      <div className="row-between">
        <div className="stack-xs">
          <h3>Find a vanity token address</h3>
          <p className="meta-txt">
            Flap launches need a token address ending in 7777. This tries random numbers (salts) in your browser until one
            produces such an address.
          </p>
        </div>
        <HintButton type="button" className="btn btn--primary btn--sm" onClick={handleMineSalt} reason={mining && "Wait while your browser generates an address salt."}>
          <Cpu size={14} aria-hidden="true" />
          <span>{mining ? `Mining (${mineAttempts})` : "Mine 0x7777 salt"}</span>
        </HintButton>
      </div>
      {minedResult && (
        <div className="stack-xs num meta-txt">
          <div className="hair-row">
            <span>Predicted 0x7777 address</span>
            <span className="ok-txt">{minedResult.predictedToken}</span>
          </div>
          <div className="hair-row">
            <span>Salt</span>
            <span>{minedResult.salt}</span>
          </div>
          <div className="hair-row">
            <span>Work done</span>
            <span>
              {minedResult.attempts.toLocaleString("en-US")} attempts in {minedResult.elapsedMs} ms
            </span>
          </div>
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => {
            navigate("/create", { state: { salt: minedResult.salt } });
            window.scrollTo({ top: 0, behavior: "instant" });
          }}>Use this salt on Flap</button>
        </div>
      )}
    </div>
  );
}
