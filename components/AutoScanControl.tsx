"use client";
import { intradayHours } from "@/lib/intradaySession";
import type { RadarMode } from "@/lib/stockRadar";
export default function AutoScanControl({
  mode,
  enabled,
  status,
  toggle,
}: {
  mode: RadarMode;
  enabled: boolean;
  status: string;
  toggle: (on: boolean) => void;
}) {
  return (
    <div className="mt-4 rounded-xl border border-slate-700 bg-slate-950/40 p-3">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-sm font-semibold">Auto scan & pop-ups</p>
          <p className="mt-1 text-xs text-teal-200" role="status">
            {status}
          </p>
        </div>
        <button
          type="button"
          className={`min-h-11 rounded-xl px-4 text-sm font-semibold ${enabled ? "border border-slate-500 text-white" : "bg-teal-200 text-slate-950"}`}
          aria-pressed={enabled}
          onClick={() => toggle(!enabled)}
        >
          {enabled ? "Stop auto" : "Start auto"}
        </button>
      </div>
      <p className="mt-2 text-xs leading-relaxed text-slate-400">
        Every {mode === "SWING" ? "15" : "5"} minutes after a scan finishes.
        Pauses when hidden, offline or reviewing a share.{" "}
        {mode === "SWING" ? "09:15–15:20" : intradayHours(mode)} IST. No
        background scans.
      </p>
    </div>
  );
}
