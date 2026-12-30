import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useAccount, usePublicClient } from "wagmi";
import { bscTestnet } from "wagmi/chains";
import { LAUNCHER_ABI, ZERO_HANDLE, addressUrl, shortHex } from "../lib/contracts";
import { guestGuide } from "../lib/guest-raise";
import { Hint } from "./HintButton";
import type { RaiseSnapshot } from "./RaiseStatus";

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

/** The band above a guest raise: who else is in it, and what is happening now. */
export function GuestGuide({ raise }: { raise: RaiseSnapshot }) {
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
    placeholderData: keepPreviousData,
    refetchInterval: 4000,
  });

  useEffect(() => {
    if (settled) return;
    const id = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000);
    return () => clearInterval(id);
  }, [settled]);

  const guide = guestGuide({ state: raise.state, secondsLeft, secondsLate: Math.max(0, -untilClose), contributed: !!mine?.contributed, claimed: !!mine?.claimed, priced: raise.priced });
  const text = mine?.refunded ? "Your refund arrived. The raise's total was never opened." : guide.text;
  return (
    <section className="notice-band guest-guide" aria-labelledby="guest-guide-title" data-testid="guest-guide" data-step={guide.step}>
      <div className="stack-xs">
        <strong id="guest-guide-title" className="with-hint">
          Guest raise: two of the three wallets are ours
          <Hint label="About our two wallets">
            They are contracts we wrote, not people. The chain draws each of their amounts{raise.priced && " and price limits"} at random while encrypted.
          </Hint>
        </strong>
        <p className="meta-txt" role="status">{text}</p>
        <p className="meta-txt">
          Ours: {raise.guestContract?.fillers.map((filler, i) => <span key={filler}>
            {i > 0 && " and "}<a className="accent-link num" href={addressUrl(filler)} target="_blank" rel="noreferrer">{shortHex(filler)}</a>
          </span>)}
        </p>
      </div>
      {raise.state === 0 && secondsLeft > 0 && <span className="guest-guide__clock num" aria-label={`${clock(secondsLeft)} left`}>{clock(secondsLeft)}</span>}
      {guide.step === "send" && <a className="btn btn--primary btn--sm" href="#contribute">Contribute</a>}
      {guide.step === "claim" && <a className="btn btn--secondary btn--sm" href="#claim-share">Claim it myself</a>}
      {(guide.step === "missed" || guide.step === "over" || mine?.refunded) && <Link className="btn btn--primary btn--sm" to="/guest">Start a guest raise</Link>}
    </section>
  );
}
