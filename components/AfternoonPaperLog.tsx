"use client";
import { useEffect, useState } from "react";
import {
  AFTERNOON_LOG_EVENT,
  AFTERNOON_LOG_KEY,
  parseAfternoonLog,
  type AfternoonRecord,
} from "@/lib/afternoonPaperLog";
import { evaluateManualPlan } from "@/lib/manualTradePlan";
import { displayTime } from "./DataStatusPanel";
export default function AfternoonPaperLog() {
  const [rows, setRows] = useState<AfternoonRecord[]>([]),
    [error, setError] = useState("");
  useEffect(() => {
    const refresh = () => {
      try {
        setRows(parseAfternoonLog(localStorage.getItem(AFTERNOON_LOG_KEY)));
        setError("");
      } catch (e) {
        setError(e instanceof Error ? e.message : "Could not read paper log.");
      }
    };
    refresh();
    window.addEventListener("storage", refresh);
    window.addEventListener(AFTERNOON_LOG_EVENT, refresh);
    return () => {
      window.removeEventListener("storage", refresh);
      window.removeEventListener(AFTERNOON_LOG_EVENT, refresh);
    };
  }, []);
  function download() {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(rows, null, 2)], { type: "application/json" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "afternoon-paper-plans.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <details className="scanner-card">
      <summary className="cursor-pointer text-sm font-semibold">
        Afternoon paper plan log · {rows.length}
      </summary>
      <p className="mt-3 text-xs text-slate-400">
        Separate from morning and swing. Saved plans are not fills or realised
        profits. Prices touching a level do not record a trade. Saved in this
        browser.
      </p>
      {error && (
        <p role="alert" className="mt-3 text-amber-200">
          {error}
        </p>
      )}
      {!rows.length && !error && (
        <p className="mt-3 text-sm">
          Review a fresh setup, enter quantity and check costs, then choose Save
          paper plan.
        </p>
      )}
      {!!rows.length && (
        <button
          onClick={download}
          className="mt-3 min-h-11 text-sm text-teal-200"
        >
          Export paper plans
        </button>
      )}
      <ul className="mt-3 space-y-3">
        {rows
          .slice(-10)
          .reverse()
          .map((r) => {
            const cost = evaluateManualPlan(
              "AFTERNOON",
              r.plan.entry,
              r.plan.stop,
              r.plan.target,
              r.quantity,
              r.brokerage,
              r.reserve,
              r.plan.side,
            );
            return (
              <li
                key={r.id}
                className="rounded-lg border border-slate-700 p-3 text-sm"
              >
                <strong>
                  {r.plan.symbol} · {r.plan.side === "SELL" ? "Short" : "Buy"} ·
                  Planned only
                </strong>
                <p className="mt-1 text-xs">
                  {displayTime(r.savedAt)} · {r.quantity} shares
                </p>
                <p className="mt-1 text-xs">
                  Entry ₹{r.plan.entry.toFixed(2)} · Stop ₹
                  {r.plan.stop.toFixed(2)} · Target ₹{r.plan.target.toFixed(2)}
                </p>
                <p className="mt-1 text-xs">
                  Estimated net target ₹{cost.netReward.toFixed(2)} · Total
                  planned loss ₹{cost.totalLoss.toFixed(2)}
                </p>
              </li>
            );
          })}
      </ul>
      {rows.length > 10 && (
        <p className="mt-2 text-xs">
          Showing the latest 10; export includes all {rows.length} plans.
        </p>
      )}
    </details>
  );
}
