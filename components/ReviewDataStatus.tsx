"use client";
import { useEffect, useState } from "react";
import { getIndianMarketStatus } from "@/lib/marketHours";
import { exchangeTimestamp } from "@/lib/strictTime";
import { qualityLabel } from "@/lib/reviewDataStatus";
import type { MasterProvenance } from "@/lib/masterProvenance";
export default function ReviewDataStatus({
  feedTime,
  receivedAt,
  tradeTime,
  completedAt,
  candleTime,
  daily = false,
  master,
  problem,
  onRecheck,
  disabled = false,
  label = "Data status",
  now: providedNow,
}: {
  feedTime?: string;
  receivedAt?: string;
  tradeTime?: string;
  completedAt?: string;
  candleTime?: string;
  daily?: boolean;
  master?: MasterProvenance;
  problem?: string | null;
  onRecheck?: () => void;
  disabled?: boolean;
  label?: string;
  now?: Date;
}) {
  const [localNow, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const tick = () => setNow(new Date());
    tick();
    const timer = setInterval(tick, 1000);
    for (const n of ["focus", "online", "offline"])
      window.addEventListener(n, tick);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(timer);
      for (const n of ["focus", "online", "offline"])
        window.removeEventListener(n, tick);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);
  const now = providedNow || localNow;
  const stamp = (v?: string) => {
    const s = exchangeTimestamp(v);
    return s
      ? new Date(s).toLocaleString("en-IN", {
          timeZone: "Asia/Kolkata",
          day: "2-digit",
          month: "short",
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        }) + " IST"
      : v
        ? "Invalid"
        : "Missing";
  };
  const age = (v?: string) => {
    const s = exchangeTimestamp(v);
    return s && now
      ? ` · ${Math.floor((now.getTime() - Date.parse(s)) / 1000)}s ago`
      : "";
  };
  const end =
    candleTime && exchangeTimestamp(candleTime)
      ? daily
        ? candleTime.slice(0, 10) + "T15:30:00+05:30"
        : new Date(
            Date.parse(exchangeTimestamp(candleTime)!) + 300000,
          ).toISOString()
      : undefined;
  return (
    <section
      aria-label={label}
      className="my-3 rounded-xl border border-slate-600 bg-slate-950 p-3 text-xs text-slate-200 break-words"
    >
      <div className="flex flex-wrap justify-between gap-2">
        <strong>
          {label} · {qualityLabel(problem)}
        </strong>
        <span>
          {now
            ? getIndianMarketStatus(now).replaceAll("_", " ")
            : "Checking market"}
        </span>
      </div>
      <p className="mt-2">
        Exchange quote: {stamp(feedTime)}
        {age(feedTime)}
      </p>
      <p>
        Server receipt: {stamp(receivedAt)}
        {age(receivedAt)}
      </p>
      {tradeTime !== undefined && (
        <p>
          Last trade: {stamp(tradeTime)}
          {age(tradeTime)}
        </p>
      )}
      <p>
        Completed {daily ? "daily" : "5-minute"} candle: {stamp(candleTime)} →{" "}
        {stamp(end)}
      </p>
      {completedAt && (
        <p>Review completed: {stamp(completedAt)} (not the exchange time)</p>
      )}
      <p className="mt-2">
        Master:{" "}
        {master
          ? `fetched ${stamp(master.fetchedAt)} · ${master.instrumentKind === "INDEX" ? "index reference; cash-security comparison not applicable" : master.exchangeVerified ? master.cash ? "NSE cash verified" : "exchange checked" : "provider only; exchange comparison pending"}`
          : "Missing provenance"}
      </p>
      {master && (
        <details className="mt-1">
          <summary>Master source & version</summary>
          <p>{master.source}</p>
          <p>
            Publication: {master.publicationTime || "Not supplied"} · version:{" "}
            {master.version || "Not supplied"}
          </p>
          <p>SHA-256: {master.contentHash}</p>
          <p>{master.verification}</p>
          {master.exchange && <p>NSE file: {master.exchange.reportDate} · fetched {stamp(master.exchange.fetchedAt)} · SHA-256: {master.exchange.contentHash}</p>}
          {master.cash && <div><p>NSE cash file: {master.cash.reportDate} · fetched {stamp(master.cash.fetchedAt)} · SHA-256: {master.cash.contentHash}</p><p>Series: {master.cash.series} · lot: {master.cash.lotSize} · NSE ISIN: {master.cash.isin}</p><a className="underline" href={master.cash.source}>Official NSE cash source file</a></div>}
        </details>
      )}
      <p className="mt-2 text-amber-100">
        {problem ||
          "Data checks pass. Strategy, price, depth and costs must also pass."}
      </p>
      {onRecheck && (
        <button
          type="button"
          className="mt-2 rounded-lg border border-teal-600 px-3 py-2 text-teal-200 disabled:opacity-50"
          disabled={disabled}
          onClick={onRecheck}
        >
          Recheck data
        </button>
      )}
    </section>
  );
}
