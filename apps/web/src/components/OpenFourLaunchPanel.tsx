import { HintButton, walletHint } from "./HintButton";
import { useState } from "react";
import type { Hex } from "viem";
import { isHexBytes } from "../lib/launcher-kind";
import { OPENFOUR_CORE_ADDRESS } from "../lib/openfour";

/**
 * The last step of an OpenFour raise. OpenFour's Core only creates a token for a call that its signer signed, so the page
 * cannot finish the launch alone: whoever holds the Core signer's key produces the two values with
 * `scripts/openfour-sign-launch.ts`, and anyone can paste them here and send `launch`.
 */
export function OpenFourLaunchPanel({
  launcher,
  busy,
  connected,
  onLaunch,
}: {
  launcher: string;
  busy: boolean;
  connected: boolean;
  onLaunch: (input: { createArgs: Hex; signature: Hex }) => void;
}) {
  const [createArgs, setCreateArgs] = useState("");
  const [signature, setSignature] = useState("");
  const valid = isHexBytes(createArgs) && isHexBytes(signature);
  return (
    <div className="stack-xs" data-testid="openfour-launch-panel">
      <p className="meta-txt">
        The quote is in the launcher. To launch, the signer of the OpenFour fork&apos;s Core ({OPENFOUR_CORE_ADDRESS.slice(0, 8)}…
        {OPENFOUR_CORE_ADDRESS.slice(-4)}) signs the token&apos;s creation arguments for this launcher. On the signer&apos;s machine run{" "}
        <code>tsx scripts/openfour-sign-launch.ts {launcher}</code>, then paste the two values here. Anyone can send the launch once
        they have them, within one hour. The signed raise amount must be 90% to 99% of the revealed total.
        The script uses 98.9%. The entire sale allocation must sell out.
      </p>
      <label htmlFor="of-create-args" className="label-txt">
        createArgs (hex)
      </label>
      <textarea
        id="of-create-args"
        className="input num"
        rows={3}
        value={createArgs}
        onChange={(e) => setCreateArgs(e.target.value)}
        spellCheck={false}
        autoComplete="off"
      />
      <label htmlFor="of-signature" className="label-txt">
        signature (hex)
      </label>
      <textarea
        id="of-signature"
        className="input num"
        rows={2}
        value={signature}
        onChange={(e) => setSignature(e.target.value)}
        spellCheck={false}
        autoComplete="off"
      />
      {(createArgs || signature) && !valid && <p className="meta-txt err-txt">Both values are 0x followed by whole bytes of hex.</p>}
      <HintButton
        type="button"
        className="btn btn--primary"
        reason={walletHint(busy, connected) || (!valid && "Paste the OpenFour Core signer's createArgs and signature as 0x hex values.")}
        onClick={() => onLaunch({ createArgs: createArgs.trim() as Hex, signature: signature.trim() as Hex })}
      >
        {busy ? "Launching" : "Launch on OpenFour"}
      </HintButton>
    </div>
  );
}
