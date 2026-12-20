const walletCap = 500;
const prior = 200;
const balance = 800;

// Independent attempts from the same starting point, with sufficient pool headroom.
export function capExample(sent: number, holder: boolean) {
  const accepted = sent <= walletCap - prior;
  const credited = accepted ? sent : 0;
  return {
    walletCap,
    receipt: "Confirmed",
    privateView: holder ? {
      sent,
      start: balance,
      before: prior,
      after: prior + credited,
      balance: balance - credited,
      result: accepted ? "Accepted" : "Returned in full",
    } : null,
  };
}
