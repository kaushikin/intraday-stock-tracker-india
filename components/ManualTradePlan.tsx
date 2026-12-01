"use client";
import { useState } from "react";
import {
  evaluateManualPlan,
  type ManualTradePlan as Plan,
} from "@/lib/manualTradePlan";

const money = (n: number) => `₹${n.toFixed(2)}`;
const input =
  "mt-1 w-full rounded-xl border border-slate-600 bg-slate-950 px-3 py-3 text-white";
export default function ManualTradePlan({
  plan,
  referenceOnly = false,
}: {
  plan: Plan;
  referenceOnly?: boolean;
}) {
  const [values, setValues] = useState({
    entry: plan.entry.toFixed(2),
    stop: plan.stop.toFixed(2),
    target: plan.target.toFixed(2),
    quantity: "1",
    brokerage: "65",
    reserve: "0",
  });
  let result: ReturnType<typeof evaluateManualPlan> | undefined,
    error = "";
  try {
    if (Object.values(values).some((v) => !v.trim()))
      throw new Error("Complete the plan fields to calculate amounts.");
    result = evaluateManualPlan(
      plan.mode,
      Number(values.entry),
      Number(values.stop),
      Number(values.target),
      Number(values.quantity),
      Number(values.brokerage),
      Number(values.reserve),
    );
  } catch (e) {
    error = e instanceof Error ? e.message : "Check the plan values.";
  }
  const modified = ["entry", "stop", "target"].some(
    (key) =>
      Math.abs(
        Number(values[key as keyof typeof values]) -
          plan[key as "entry" | "stop" | "target"],
      ) > 0.000001,
  );
  return (
    <section
      aria-label={`Manual plan for ${plan.symbol}`}
      className="mt-4 rounded-xl border border-teal-800 bg-teal-950/20 p-4"
    >
      <h3 className="text-lg font-semibold">Your trade plan · {plan.symbol}</h3>
      <p className="mt-2 text-sm text-slate-300">
        Choose your quantity and review the amounts. No fixed loss budget hides
        this plan.
      </p>
      <p className="mt-2 text-xs text-amber-200">
        Chart reference:{" "}
        {new Date(plan.asOf).toLocaleString("en-IN", {
          timeZone: "Asia/Kolkata",
        })}{" "}
        IST. {referenceOnly ? "Saved or unavailable for live use. " : ""}Recheck
        the current price and chart before use; these levels are not an entry
        approval.
      </p>
      <p className="mt-2 text-xs text-slate-400">{plan.basis}</p>
      <div className="mt-4 grid grid-cols-2 gap-3">
        {(
          [
            ["entry", "Entry trigger (₹)"],
            ["stop", "Stop-loss price (₹)"],
            ["target", "Target price (₹)"],
            ["quantity", "Your quantity (shares)"],
            ["brokerage", "Round-trip brokerage (₹)"],
            ["reserve", "Extra charges / execution reserve (₹)"],
          ] as const
        ).map(([key, label]) => (
          <label key={key} className="text-sm">
            {label}
            <input
              className={input}
              type="number"
              min={key === "quantity" ? 1 : 0}
              step={key === "quantity" ? 1 : "0.01"}
              value={values[key]}
              onChange={(e) =>
                setValues((v) => ({ ...v, [key]: e.target.value }))
              }
            />
          </label>
        ))}
      </div>
      {modified && (
        <p className="mt-3 text-xs text-amber-200">
          You edited the chart levels. They are now your own scenario.
        </p>
      )}
      {plan.resistance !== undefined && (
        <p className="mt-3 text-sm text-amber-200">
          Nearby historical resistance: {money(plan.resistance)}.
          {Number(values.target) >= plan.resistance
            ? " Your target reaches or crosses this level; price may turn earlier."
            : ""}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-3 text-sm text-amber-200">
          {error}
        </p>
      )}
      {result && (
        <>
          <dl className="mt-4 grid grid-cols-2 gap-4 text-sm">
            {[
              ["Price loss at stop", money(result.priceLoss)],
              ["Charges at stop", money(result.atStop.total)],
              ["Total planned loss", money(result.totalLoss)],
              ["Net profit / loss at target", money(result.netReward)],
              ["Cash with costs reserved", money(result.cash)],
              ["Net reward / risk", `${result.netRR.toFixed(2)}×`],
            ].map(([k, v]) => (
              <div key={k}>
                <dt className="text-xs text-slate-400">{k}</dt>
                <dd className="mt-1 font-semibold">{v}</dd>
              </div>
            ))}
          </dl>
          {result.netReward <= 0 && (
            <p className="mt-3 text-sm text-amber-200">
              At this quantity, the target gain does not cover estimated costs.
            </p>
          )}
          <details className="mt-4 border-t border-slate-700 pt-3">
            <summary className="cursor-pointer text-sm text-teal-200">
              Brokerage, taxes &amp; other fees
            </summary>
            <p className="mt-2 text-xs text-slate-400">
              Brokerage starts at your custom ₹65 combined buy-and-sell
              assumption. The field above controls the amount; taxes are
              additional. This does not change your broker’s actual tariff.
            </p>
            <dl className="mt-3 space-y-2 text-sm">
              {[
                ["Brokerage (buy + sell)", result.atTarget.brokerage],
                [
                  "Taxes, levies and trading GST at target",
                  result.atTarget.taxes,
                ],
                [
                  "DP + GST on delivery sell",
                  result.atTarget.dp + result.atTarget.dpGST,
                ],
                ["Total charges at stop", result.atStop.total],
                ["Total charges at target", result.atTarget.total],
              ].map(([k, v]) => (
                <div key={String(k)} className="flex justify-between gap-3">
                  <dt>{k}</dt>
                  <dd className="shrink-0">{money(Number(v))}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-3 text-xs text-slate-400">
              Assumes one buy and one sell. Swing uses delivery fees; an exit on
              the purchase day uses a different tariff. Extra costs and
              execution allowance are added separately above.
            </p>
          </details>
        </>
      )}
      <p className="mt-4 text-xs text-slate-400">
        This calculator sends no order and saves no paper entry. Gaps and
        execution can increase actual loss. Quantity and loss planning are
        yours.
      </p>
    </section>
  );
}
