import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useAccount, usePublicClient } from "wagmi";
import { bscTestnet } from "wagmi/chains";
import { LAUNCHER_ABI, ZERO_HANDLE, addressUrl, shortHex } from "../lib/contracts";
import { guestGuide, guestRaise } from "../lib/guest-raise";
import { Hint } from "./HintButton";
import type { RaiseSnapshot } from "./RaiseStatus";

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

/**
 * The band above a guest raise: who else is in it, and the one thing to do now. Once the sale is over it rereads the
 * raise while the keeper works, so the page reaches the claim without a refresh.
 */
export function GuestGuide({ raise, reload }: { raise: RaiseSnapshot; reload: () => Promise<void> }) {
  const { address } = useAccount();
  const client = usePublicClient({ chainId: bscTestnet.id });
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));
  const untilClose = Number(raise.saleDeadline) - now;
  const secondsLeft = Math.max(0, untilClose);
  const settled = raise.state === 2 || raise.state === 4;

  const { data: mine } = useQuery({
    queryKey: ["guest-visitor", raise.address, address, raise.state],
    queryFn: async () => {
      const read = { address: raise.address, abi: LAUNCHER_ABI } as const;
      const [amount, claimed, refunded] = await Promise.all([
        client!.readContract({ ...read, functionName: "contributions", args: [address!] }),
        client!.readContract({ ...read, functionName: "claimed", args: [address!] }),
        client!.readContract({ ...read, functionName: "refunded", args: [address!] }),
      ]);
      return { contributed: amount !== ZERO_HANDLE, claimed, refunded };
    },
    enabled: !!client && !!address,
    refetchInterval: 4000,
  });

  useEffect(() => {
    if (settled) return;
    const id = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000);
    return () => clearInterval(id);
  }, [settled]);

  const working = !settled && secondsLeft === 0;
  useEffect(() => {
    if (!working) return;
    const id = setInterval(() => void reload(), 5000);
    return () => clearInterval(id);
  }, [working, reload]);

  const guide = guestGuide({ state: raise.state, secondsLeft, secondsLate: Math.max(0, -untilClose), contributed: !!mine?.contributed, claimed: !!mine?.claimed });
  const text = mine?.refunded ? "Your refund arrived. The raise's total was never opened." : guide.text;
  return (
    <section className="notice-band guest-guide" aria-labelledby="guest-guide-title" data-testid="guest-guide" data-step={guide.step}>
      <div className="stack-xs">
        <strong id="guest-guide-title" className="with-hint">
          Guest raise: two of the three wallets are ours
          <Hint label="About our two wallets">
            They are contracts we wrote, not people. The chain draws each of their amounts at random while it is encrypted.
          </Hint>
        </strong>
        <p className="meta-txt" role="status">{text}</p>
        <p className="meta-txt">
          Ours: {guestRaise.fillers.map((filler, i) => <span key={filler}>
            {i > 0 && " and "}<a className="accent-link num" href={addressUrl(filler)} target="_blank" rel="noreferrer">{shortHex(filler)}</a>
          </span>)}
        </p>
      </div>
      {raise.state === 0 && secondsLeft > 0 && <span className="guest-guide__clock num" aria-label={`${clock(secondsLeft)} left`}>{clock(secondsLeft)}</span>}
      {guide.step === "send" && <a className="btn btn--primary btn--sm" href="#contribute">Send my amount</a>}
      {guide.step === "claim" && <a className="btn btn--primary btn--sm" href="#claim-share">Claim my share</a>}
      {(guide.step === "missed" || guide.step === "over" || mine?.refunded) && <Link className="btn btn--primary btn--sm" to="/guest">Start a guest raise</Link>}
    </section>
  );
}
