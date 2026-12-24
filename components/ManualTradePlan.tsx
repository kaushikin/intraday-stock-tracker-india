"use client";
import {entryPreview} from '@/lib/astra';
import {AstraCard} from "@/components/Astra";
import {useContext} from "react";
import {NiftydeskContext} from "./WorkspaceLink";

import { saveCashOutcomePlan } from "@/lib/outcomeJournal";
import { OutcomeJournalLink } from "./OutcomeJournal";
import ReviewDataStatus from "./ReviewDataStatus";
import { useReviewGuard } from "@/hooks/useReviewGuard";
import TradeDecisionCard from "./TradeDecisionCard";
import { usePaperRisk } from "@/hooks/usePaperRisk";
import { affordableQuantity, paperRiskReasons } from "@/lib/paperRisk";
import { useReviewTime } from "@/hooks/useReviewTime";
import { useState, useRef } from "react";
import type { CandleData, PriceData } from "@/contexts/AppContext";
import TradePlanChart from "./TradePlanChart";
import {
  assessPlan,
  planDataProblem,
  type PlanEvidence,
} from "@/lib/planAssessment";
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
  candles = [],
  evidence,
  quote,
  now = new Date(),
  onRecheck,
  rechecking = false,
}: {
  plan: Plan;
  referenceOnly?: boolean;
  candles?: CandleData[];
  evidence?: PlanEvidence;
  quote?: PriceData;
  now?: Date;
  onRecheck?: () => void;
  rechecking?: boolean;
}) {
  now = useReviewTime(now);
  const guard = useReviewGuard(evidence?.checkedAt);
  const [sizing,setSizing]=useState(!useContext(NiftydeskContext));
  const risk = usePaperRisk(sizing);
  referenceOnly = referenceOnly || guard.paused;
  const latest = useRef({
    referenceOnly,
    checkedAt: evidence?.checkedAt,
    values: "",
  });
  const [values, setValues] = useState({
    entry: plan.entry.toFixed(2),
    stop: plan.stop.toFixed(2),
    target: plan.target.toFixed(2),
    quantity: "1",
    brokerage: "65",
    reserve: "0",
  });
  latest.current = {
    referenceOnly,
    checkedAt: evidence?.checkedAt,
    values: JSON.stringify(values),
  };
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
      plan.side || "BUY",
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
  const decision = assessPlan(
    plan,
    evidence,
    quote,
    now,
    Number(values.quantity),
    result?.netReward,
    referenceOnly,
    modified,
    result?.totalLoss,
  );
  const [paperMessage, setPaperMessage] = useState("");
  const riskReasons = paperRiskReasons(risk.account, result?.totalLoss, result?.cash, risk.error);
  const eligible = sizing && decision.pass && riskReasons.length === 0;
  const sizedQuantity = affordableQuantity(risk.account, 1, 100000, quantity => {
    const c = evaluateManualPlan(plan.mode, Number(values.entry), Number(values.stop), Number(values.target), quantity, Number(values.brokerage), Number(values.reserve), plan.side);
    return { risk: c.totalLoss, cash: c.cash };
  });

  const simulation=sizing&&eligible&&!modified&&!referenceOnly&&!rechecking?entryPreview(plan,evidence,quote,now,Number(values.quantity),Number(values.brokerage),Number(values.reserve),risk.account):null;
  const short = plan.side === "SELL";
  return (
    <section
      aria-label={`Manual plan for ${plan.symbol}`}
      className="mt-4 rounded-xl border border-teal-800 bg-teal-950/20 p-4"
    >
      <h3 className="text-lg font-semibold">Your trade plan · {plan.symbol}</h3>
      <AstraCard plan={plan} evidence={evidence} quote={quote} now={now} paused={referenceOnly||rechecking||modified}/>
      <details className="mt-3" onToggle={e=>{if(e.currentTarget.open)setSizing(true)}}><summary className="cursor-pointer py-3 font-semibold">Paper sizing · Check quantity, costs and limits</summary>
      <label className="mt-4 block text-sm font-semibold">
        Your quantity (shares)
        <input
          className={input}
          type="number"
          min={1}
          step={1}
          value={values.quantity}
          onChange={(e) =>
            setValues((v) => ({ ...v, quantity: e.target.value }))
          }
        />
      </label>
      <div className="mt-3 rounded-xl border border-slate-700 p-3 text-sm">
        <p>Maximum within your available cash and risk: <strong>{sizedQuantity} whole shares</strong>. Includes estimated fees and your execution reserve.</p>
        <button type="button" className="mt-2 rounded-lg border border-teal-600 px-3 py-2 disabled:opacity-40" disabled={!sizedQuantity || !!error} onClick={() => setValues(v => ({ ...v, quantity: String(sizedQuantity) }))}>Use risk-sized quantity</button>
        {!sizedQuantity && <p className="mt-2 text-amber-200">WAIT · no quantity fits the current inputs and budget. Do not tighten the stop merely to fit.</p>}
      </div>
      <TradeDecisionCard
        action={
          eligible
            ? short
              ? "SELL"
              : "BUY"
            : decision.action === "RECHECK DATA"
              ? "DATA"
              : "WAIT"
        }
        headline={[...riskReasons, decision.headline].join(" ")}
        entry={Number(values.entry)}
        stop={Number(values.stop)}
        target={Number(values.target)}
        netTarget={result?.netReward}
        totalLoss={result?.totalLoss}
        quantity={Number(values.quantity)}
      />
      {sizing&&<p className="text-sm mt-3">{simulation?
        "Paper simulation · Adverse fill ₹"+simulation.fill.toFixed(2)+" at 0.05% slippage rounded to tick. Estimated loss ₹"+simulation.loss.toFixed(2)+" · Target gain ₹"+simulation.reward.toFixed(2)+". Nothing recorded.":
        "No simulated fill. Confirm trigger, data, depth, costs, risk and original levels."}</p>}
      {riskReasons.length > 0 && <p className="mt-2 text-sm text-amber-200" role="status">Account check: {riskReasons.join(" ")}</p>}
      </details>
      <ReviewDataStatus
        now={now}
        feedTime={quote?.exchangeTime}
        receivedAt={quote?.lastUpdated}
        tradeTime={quote?.tradeTime || ""}
        candleTime={evidence?.candleTime || plan.asOf}
        daily={plan.mode === "SWING"}
        master={quote?.master}
        completedAt={evidence?.checkedAt}
        problem={planDataProblem(plan, evidence, quote, now, referenceOnly)}
        onRecheck={onRecheck}
        disabled={rechecking}
      />
      <p className="mt-2 text-xs text-slate-400">
        {short
          ? "Short = sell first, buy back to exit on the same day. Confirm broker availability."
          : "Buy first, sell to exit."}{" "}
        Paper review only.
      </p>
      <p className="mt-3 text-xs text-slate-400">
        Chart:{" "}
        {new Date(plan.asOf).toLocaleString("en-IN", {
          timeZone: "Asia/Kolkata",
        })}{" "}
        IST{referenceOnly ? " · Saved reference; recheck required" : ""}.
      </p>
      <details className="mt-3 rounded-xl border border-slate-700 p-3">
        <summary className="cursor-pointer text-sm text-teal-200">
          Why Buy, Short or Wait?
        </summary>
        <p className="mt-2 text-xs text-slate-400">{plan.basis}</p>
        {quote?.exchangeTime && (
          <p className="mt-2 text-xs text-slate-400">
            Quote time:{" "}
            {new Date(quote.exchangeTime).toLocaleString("en-IN", {
              timeZone: "Asia/Kolkata",
            })}{" "}
            IST · Last price ₹{quote.price.toFixed(2)}
          </p>
        )}
        <ul className="mt-3 space-y-2 text-sm">
          {decision.checks.map((c) => (
            <li
              key={c.label}
              className={c.ok ? "text-teal-200" : "text-amber-200"}
            >
              {c.ok ? "✓" : "•"} <strong>{c.label}:</strong> {c.detail}
            </li>
          ))}
        </ul>
        {evidence?.passed.map((p) => (
          <p key={p} className="mt-2 text-xs text-slate-400">
            {p}
          </p>
        ))}
        <p className="mt-3 text-xs text-slate-400">
          Rule checks explain this setup; they are not an accuracy percentage.
          Events and corporate actions still need review. Calculator values use
          your entered prices, not assumed fills.
        </p>
      </details>
      <details className="mt-3 rounded-xl border border-slate-700 p-3">
        <summary className="cursor-pointer text-sm text-teal-200">
          Chart with entry, stop &amp; target
        </summary>
        <TradePlanChart
          plan={plan}
          candles={candles}
          entry={Number(values.entry)}
          stop={Number(values.stop)}
          target={Number(values.target)}
        />
      </details>
      <details className="mt-3 rounded-xl border border-slate-700 p-3">
        <summary className="cursor-pointer text-sm text-teal-200">
          Edit prices & charges · brokerage ₹{values.brokerage}
        </summary>
        <div className="mt-3 grid grid-cols-2 gap-3">
          {(
            [
              ["entry", "Entry trigger (₹)"],
              ["stop", "Stop-loss price (₹)"],
              ["target", "Target price (₹)"],
              ["brokerage", "Round-trip brokerage (₹)"],
              ["reserve", "Extra charges / execution reserve (₹)"],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="text-sm">
              {label}
              <input
                className={input}
                type="number"
                min={0}
                step="0.01"
                value={values[key]}
                onChange={(e) =>
                  setValues((v) => ({ ...v, [key]: e.target.value }))
                }
              />
            </label>
          ))}
        </div>
      </details>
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
      {plan.support !== undefined && (
        <p className="mt-3 text-sm text-amber-200">
          Nearby historical support: {money(plan.support)}.
          {Number(values.target) <= plan.support
            ? " Your short target reaches or crosses support; price may turn earlier."
            : ""}
        </p>
      )}
      <p className="mt-3 text-xs text-slate-300">
        {short
          ? `Buy-back exits: stop ₹${Number(values.stop).toFixed(2)} above entry, or target ₹${Number(values.target).toFixed(2)} below entry.`
          : `Sell exits after a buy: stop ₹${Number(values.stop).toFixed(2)}, or target ₹${Number(values.target).toFixed(2)}.`}
      </p>
      {error && (
        <p role="alert" className="mt-3 text-sm text-amber-200">
          {error}
        </p>
      )}
      {result && (
        <details className="mt-3 rounded-xl border border-slate-700 p-3">
          <summary className="cursor-pointer text-sm text-teal-200">
            Full cost calculation
          </summary>
          <div
            role="status"
            className="mt-4 rounded-xl border border-amber-800/60 p-3 text-sm"
          >
            <strong>
              {result.netRR <= 1
                ? "WAIT · costs leave too little reward"
                : result.netRR < 2
                  ? "Caution · limited reward after costs"
                  : "After-cost comparison"}
            </strong>
            <p className="mt-1">
              Gross reward / risk{" "}
              {(result.grossReward / result.priceLoss).toFixed(2)}× → after
              costs {result.netRR.toFixed(2)}×.
            </p>
            <p className="mt-1 text-xs text-slate-300">
              {result.netRR <= 1
                ? "Estimated net gain is no greater than total planned loss. Wait or skip this setup."
                : result.netRR < 2
                  ? "Net reward is below twice the total planned loss. Execution costs can reduce it further."
                  : "This passes the cost comparison, not a prediction or entry guarantee."}{" "}
              Do not increase quantity or widen the stop just to pass.
            </p>
            {(result.grossReward - result.netReward) / result.grossReward >=
              0.25 && (
              <p className="mt-2 text-xs text-amber-200">
                Costs and your reserve consume at least 25% of the gross target
                gain.
              </p>
            )}
          </div>
          <dl className="mt-4 grid grid-cols-2 gap-4 text-sm">
            {[
              ["Price loss at stop", money(result.priceLoss)],
              ["Charges at stop", money(result.atStop.total)],
              ["Total planned loss", money(result.totalLoss)],
              ["Net profit / loss at target", money(result.netReward)],
              [
                short ? "Notional + cost reserve" : "Cash with costs reserved",
                money(result.cash),
              ],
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
              Assumes one buy and one sell.{" "}
              {short &&
                "Short costs put STT on the opening sell and stamp duty on the buy-back; notional value is not your broker’s required margin. "}
              Swing uses delivery fees; an exit on the purchase day uses a
              different tariff. Extra costs and execution allowance are added
              separately above.
            </p>
          </details>
        </details>
      )}
      {
        <div className="mt-4">
          <button
            className="scanner-primary disabled:opacity-50"
            disabled={!eligible || !result}
            onClick={async () => {
              try {
                setPaperMessage(
                  await saveCashOutcomePlan({
                    plan,
                    quantity: Number(values.quantity),
                    brokerage: Number(values.brokerage),
                    reserve: Number(values.reserve),
                    evidence,
                    quote,
                    referenceOnly,
                    modified,
                    stillCurrent: () =>
                      guard.canSave() &&
                      !latest.current.referenceOnly &&
                      latest.current.checkedAt === evidence?.checkedAt &&
                      latest.current.values === JSON.stringify(values),
                  }),
                );
              } catch (e) {
                setPaperMessage(
                  e instanceof Error ? e.message : "Could not save paper plan.",
                );
              }
            }}
          >
            Save paper plan
          </button>
          <p className="mt-2 text-xs text-slate-400">
            {!sizing ? "Open Paper sizing above to check your quantity before saving." : eligible
              ? "Records a plan only, not a fill. Review actual entry and exit yourself."
              : "Recheck until the chart, quote and after-cost checks pass. You can bookmark the share in My review list meanwhile."}
          </p>
          {paperMessage && (
            <p role="status" className="mt-2 text-sm text-teal-200">
              {paperMessage}
            </p>
          )}
        </div>
      }
      <OutcomeJournalLink mode={plan.mode} />
      <p className="mt-4 text-xs text-slate-400">
        This calculator sends no order or automatic paper entry. Gaps and
        execution can increase actual loss. Quantity and loss planning are
        yours.
      </p>
    </section>
  );
}
