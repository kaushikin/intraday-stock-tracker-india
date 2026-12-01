"use client";
import { useEffect, useRef, useState } from "react";
import {
  RADAR_SEEN_KEY,
  unseenRadar,
  type RadarCandidate,
} from "@/lib/stockRadar";
export default function RadarPopup({
  candidates,
  open,
}: {
  candidates: RadarCandidate[];
  open: (symbol: string) => void;
}) {
  const [items, setItems] = useState<RadarCandidate[]>([]),
    [now, setNow] = useState(Date.now());
  const memory = useRef<string | null>(null);
  useEffect(() => {
    let alive = true;
    const notify = async () => {
      if (document.hidden || !candidates.length) return;
      let raw = memory.current;
      try {
        raw = localStorage.getItem(RADAR_SEEN_KEY);
      } catch {
        /* memory fallback */
      }
      const result = unseenRadar(candidates, raw, new Date());
      if (!alive || !result.fresh.length || document.hidden) return;
      memory.current = result.saved;
      try {
        localStorage.setItem(RADAR_SEEN_KEY, result.saved);
      } catch {
        /* memory fallback */
      }
      setItems((old) =>
        [
          ...old.filter((c) => Date.parse(c.expiresAt) > Date.now()),
          ...result.fresh,
        ].slice(-10),
      );
    };
    if (navigator.locks)
      void navigator.locks.request("stock-radar-popup-v1", notify);
    else void notify();
    return () => {
      alive = false;
    };
  }, [candidates]);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 5000);
    return () => window.clearInterval(timer);
  }, []);
  if (!items.length) return null;
  return (
    <aside
      role="status"
      aria-live="polite"
      aria-label="New stock radar candidates"
      className="fixed bottom-24 right-4 z-40 w-[calc(100%-2rem)] max-w-sm rounded-2xl border border-teal-500 bg-slate-900 p-4 shadow-2xl lg:bottom-6"
    >
      <div className="flex items-start justify-between gap-3">
        <h2 className="font-semibold">
          {items.length} new radar{" "}
          {items.length === 1 ? "candidate" : "candidates"}
        </h2>
        <button
          className="min-h-11 px-2 text-sm text-slate-300"
          onClick={() => setItems([])}
        >
          Dismiss
        </button>
      </div>
      <p className="text-xs text-slate-400">
        Chart patterns to review. Trigger, quantity and costs still need
        checking.
      </p>
      <div className="mt-2 max-h-44 overflow-auto">
        {items.map((c) => (
          <button
            key={c.id}
            className="mt-2 block w-full rounded-xl border border-slate-600 p-3 text-left"
            onClick={() => {
              open(c.symbol);
              setItems([]);
            }}
          >
            <strong>
              {c.symbol} · {c.side === "SELL" ? "Short radar" : "Buy radar"}
            </strong>
            <span className="mt-1 block text-xs text-slate-300">
              {!candidates.some((current) => current.id === c.id) ||
              now - Date.parse(c.checkedAt) > 30000 ||
              now >= Date.parse(c.expiresAt)
                ? "Earlier alert · recheck required"
                : "New pattern · review now"}{" "}
              →
            </span>
          </button>
        ))}
      </div>
    </aside>
  );
}
