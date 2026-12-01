"use client";
import { useId, useState } from "react";
import type { CandleData } from "@/contexts/AppContext";
import { validChartBars } from "@/lib/reviewList";
import type { ManualTradePlan } from "@/lib/manualTradePlan";

export default function TradePlanChart({
  plan,
  candles = [],
  entry,
  stop,
  target,
}: {
  plan: ManualTradePlan;
  candles?: CandleData[];
  entry: number;
  stop: number;
  target: number;
}) {
  const id = useId(),
    [picked, setPicked] = useState<string | null>(null);
  const bars = validChartBars(candles.slice(-60)) ? candles.slice(-40) : [];
  if (!bars.length)
    return (
      <p className="mt-4 rounded-lg bg-slate-900 p-3 text-sm text-slate-400">
        Recheck this share to load its candle chart.
      </p>
    );
  if (
    ![entry, stop, target].every((n) => Number.isFinite(n) && n > 0 && n < 1e10)
  )
    return (
      <p className="mt-4 text-sm text-amber-200">
        Enter valid prices to display chart levels.
      </p>
    );
  const levels = [
    { label: "Entry", price: entry, color: "#5eead4" },
    { label: "Stop", price: stop, color: "#fda4af" },
    { label: "Target", price: target, color: "#93c5fd" },
  ];
  const low = Math.min(...bars.map((b) => b.low), entry, stop, target),
    high = Math.max(...bars.map((b) => b.high), entry, stop, target);
  const padding = Math.max((high - low) * 0.12, plan.tick * 2),
    min = low - padding,
    max = high + padding;
  const y = (p: number) => 20 + ((max - p) / (max - min)) * 210,
    step = 440 / bars.length,
    x = (i: number) => 35 + (i + 0.5) * step;
  const callouts = levels
    .map((l) => ({ ...l, labelY: y(l.price) }))
    .sort((a, b) => a.labelY - b.labelY);
  for (let i = 1; i < callouts.length; i++)
    callouts[i].labelY = Math.max(
      callouts[i].labelY,
      callouts[i - 1].labelY + 36,
    );
  if (callouts.at(-1)!.labelY > 225) {
    callouts.at(-1)!.labelY = 225;
    for (let i = callouts.length - 2; i >= 0; i--)
      callouts[i].labelY = Math.min(
        callouts[i].labelY,
        callouts[i + 1].labelY - 36,
      );
  }
  const active = bars.find((b) => b.time === picked) || bars.at(-1)!;
  const date = (s: string) =>
    new Date(s).toLocaleString("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "2-digit",
      month: "short",
      ...(plan.mode === "INTRADAY"
        ? { hour: "2-digit", minute: "2-digit" }
        : {}),
    });
  return (
    <figure
      className="mt-4 overflow-hidden rounded-xl border border-slate-700 bg-slate-950 p-2"
      aria-label={`${plan.symbol} ${plan.mode === "SWING" ? "daily" : "five-minute"} chart`}
    >
      <figcaption className="p-2 text-sm font-semibold">
        {plan.mode === "SWING" ? "Daily" : "5-minute"} chart ·{" "}
        {plan.side === "SELL" ? "Sell/short" : "Buy"} plan
      </figcaption>
      <div
        className="grid grid-cols-3 gap-2 px-2 pb-2"
        aria-label="Chart price levels"
      >
        {levels.map((level) => (
          <p
            key={level.label}
            className="text-xs"
            style={{ color: level.color }}
          >
            {level.label}
            <strong className="block break-all text-sm">
              ₹{level.price.toFixed(2)}
            </strong>
          </p>
        ))}
      </div>
      <svg
        role="img"
        aria-labelledby={`${id}-title ${id}-desc`}
        viewBox="0 0 600 270"
        className="block h-auto w-full"
      >
        <title id={`${id}-title`}>
          {plan.symbol}: entry ₹{entry.toFixed(2)}, stop ₹{stop.toFixed(2)},
          target ₹{target.toFixed(2)}
        </title>
        <desc id={`${id}-desc`}>
          Completed candles from {date(bars[0].time)} to{" "}
          {date(bars.at(-1)!.time)} IST. Yellow outlines mark the plan candle
          and its preceding two candles. Tap a candle for its prices. No
          forecast candles.
        </desc>
        {[0, 0.25, 0.5, 0.75, 1].map((t) => (
          <line
            key={t}
            x1="35"
            x2="475"
            y1={20 + 210 * t}
            y2={20 + 210 * t}
            stroke="#1e293b"
          />
        ))}
        {bars.map((b, i) => {
          const anchor = bars.findIndex(
            (c) => Date.parse(c.time) === Date.parse(plan.asOf),
          );
          const marked = anchor >= 0 && i <= anchor && i >= anchor - 2;
          const color = b.close >= b.open ? "#5eead4" : "#fda4af";
          return (
            <g
              key={b.time}
              role="button"
              tabIndex={0}
              aria-label={`${date(b.time)}: open ${b.open}, high ${b.high}, low ${b.low}, close ${b.close}`}
              onClick={() => setPicked(b.time)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  setPicked(b.time);
                }
              }}
              className="cursor-pointer outline-none focus:opacity-60"
            >
              <rect
                x={x(i) - step / 2}
                y="12"
                width={step}
                height="225"
                fill="transparent"
              />
              {marked && (
                <rect
                  x={x(i) - step * 0.48}
                  y="12"
                  width={step * 0.96}
                  height="225"
                  fill="#facc15"
                  fillOpacity=".06"
                  stroke="#facc15"
                  strokeOpacity=".35"
                />
              )}
              <line
                x1={x(i)}
                x2={x(i)}
                y1={y(b.high)}
                y2={y(b.low)}
                stroke={color}
              />
              <rect
                x={x(i) - Math.max(2, step * 0.28)}
                y={Math.min(y(b.open), y(b.close))}
                width={Math.max(4, step * 0.56)}
                height={Math.max(1, Math.abs(y(b.open) - y(b.close)))}
                fill={color}
              />
            </g>
          );
        })}
        {callouts.map((l) => (
          <g key={l.label}>
            <line
              x1="35"
              x2="475"
              y1={y(l.price)}
              y2={y(l.price)}
              stroke={l.color}
              strokeDasharray="5 4"
            />
            <line
              x1="475"
              x2="484"
              y1={y(l.price)}
              y2={l.labelY}
              stroke={l.color}
            />
            <text x="487" y={l.labelY - 3} fill={l.color} fontSize="15">
              {l.label}
            </text>
            <text x="487" y={l.labelY + 13} fill={l.color} fontSize="15">
              ₹{l.price.toFixed(2)}
            </text>
          </g>
        ))}
        <text x="35" y="260" fill="#94a3b8" fontSize="12">
          {date(bars[0].time)}
        </text>
        <text x="475" y="260" textAnchor="end" fill="#94a3b8" fontSize="12">
          {date(bars.at(-1)!.time)}
        </text>
      </svg>
      <p className="px-2 text-xs text-slate-300">
        {date(active.time)} IST · Open {active.open.toFixed(2)} · High{" "}
        {active.high.toFixed(2)} · Low {active.low.toFixed(2)} · Close{" "}
        {active.close.toFixed(2)}
      </p>
      <p className="p-2 text-xs text-slate-400">
        Tap a candle to inspect it. Entry, stop and target update with your
        edits. Yellow = candles used by the plan; time gaps between sessions are
        compressed.
      </p>
    </figure>
  );
}
