export function PlanLevels({
  entry,
  stop,
  target,
}: {
  entry: number;
  stop: number;
  target: number;
}) {
  const money = (n: number) =>
    Number.isFinite(n) && n > 0
      ? "₹" +
        n.toLocaleString("en-IN", {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })
      : "—";
  return (
    <dl
      className="mt-3 grid grid-cols-3 gap-2 text-sm"
      aria-label="Plan price levels"
    >
      {[
        ["Entry", entry],
        ["Stop", stop],
        ["Target", target],
      ].map(([k, v]) => (
        <div key={k} className="min-w-0">
          <dt className="text-xs text-slate-400">{k}</dt>
          <dd className="mt-1 break-words font-semibold">{money(Number(v))}</dd>
        </div>
      ))}
    </dl>
  );
}
export default function TradeDecisionCard({
  action,
  headline,
  entry,
  stop,
  target,
  netTarget,
  totalLoss,
  quantity,
  optionKind,
}: {
  action: "BUY" | "SELL" | "WAIT" | "DATA";
  headline: string;
  entry: number;
  stop: number;
  target: number;
  netTarget?: number;
  totalLoss?: number;
  quantity: number;
  optionKind?: "CE" | "PE";
}) {
  const ready = action === "BUY" || action === "SELL";
  return (
    <div
      aria-label="Trade decision"
      className={
        "mt-3 rounded-xl border p-4 " +
        (ready
          ? "border-teal-700 bg-teal-950/30"
          : "border-amber-900 bg-amber-950/20")
      }
    >
      <p role="status" className="text-2xl font-semibold">
        {action === "BUY"
          ? "SETUP ELIGIBLE · Paper buy" + (optionKind ? " " + optionKind : "")
          : action === "SELL"
            ? "SETUP ELIGIBLE · Paper short"
            : "WAIT"}
      </p>
      <p className="mt-1 text-sm text-slate-300">
        {action === "DATA"
          ? "Refresh the data before reviewing this plan."
          : ready
            ? "Checks passed for paper review."
            : "Resolve the reason below before a paper entry."}
      </p>
      <p className="mt-2 text-sm text-slate-300">{headline}</p>
      <PlanLevels entry={entry} stop={stop} target={target} />
      {netTarget !== undefined &&
        totalLoss !== undefined &&
        Number.isFinite(netTarget) &&
        Number.isFinite(totalLoss) && (
          <div className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-700 pt-3 text-sm">
            <div>
              <p className="text-xs text-slate-400">Estimated net at target</p>
              <p className="mt-1 font-semibold">₹{netTarget.toFixed(2)}</p>
            </div>
            <div>
              <p className="text-xs text-slate-400">Planned loss incl. costs</p>
              <p className="mt-1 font-semibold">₹{totalLoss.toFixed(2)}</p>
            </div>
          </div>
        )}
      <p className="mt-3 text-xs text-slate-400">
        {Number.isSafeInteger(quantity) && quantity > 0
          ? `For your ${quantity} ${optionKind ? "units" : "shares"}. `
          : ""}
        Estimates, not recorded profits. The ₹100 trade limit includes costs and your execution reserve. Gaps can cause a larger loss.
      </p>
    </div>
  );
}
