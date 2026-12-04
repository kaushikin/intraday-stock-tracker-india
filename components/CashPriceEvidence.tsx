import type { PriceData, CandleData } from "@/contexts/AppContext";
export default function CashPriceEvidence({ quote, candle }: { quote?: PriceData; candle?: CandleData }) {
  const money = (v?: number) => Number.isFinite(v) && v! > 0 ? `₹${v!.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : "Unavailable";
  const time = candle?.time && Number.isFinite(Date.parse(candle.time)) ? new Date(candle.time).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }) + " IST" : "Missing";
  return <div className="rounded-lg border border-slate-700 p-3 text-sm" aria-label="Price values and meanings">
    <p><strong>{quote?.exchange || "NSE"} · {quote?.tradingSymbol || "Identity unavailable"}</strong></p>
    <p>Last traded price (LTP): {money(quote?.price)}</p>
    <p>Previous session close: {money(quote?.previousClose ?? quote?.close)}</p>
    <p>Bid: {money(quote?.bid)} · Ask: {money(quote?.ask)}</p>
    <p>Last completed research candle close: {money(candle?.close)} · candle starts {time}</p>
    <p className="mt-2 text-xs text-slate-400">LTP, bid/ask, previous close and an earlier candle close are different measurements. Compare the same NSE symbol, price field and timestamp. These values remain reference only when the checks below say WAIT.</p>
  </div>;
}
