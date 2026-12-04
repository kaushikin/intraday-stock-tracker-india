import { CASH_HISTORY_EVENTS } from "@/lib/cashHistoryBasis";
export default function CashActionNotice({ symbol, swing = false }: { symbol: string; swing?: boolean }) {
  const event = CASH_HISTORY_EVENTS.find(e => e.symbol === symbol);
  if (!event) return null;
  return <p className="mt-2 text-xs leading-relaxed text-amber-200">
    Verified {event.description} · ex-date {event.exDate}. Recheck to load post-bonus history.
    {swing ? " Swing still requires 80 completed daily sessions on the same price basis." : " Intraday warm-up, stale-data and gap checks still apply."}
    {" "}Prices and saved trades are not rescaled. <a className="underline" href={event.source} target="_blank" rel="noreferrer">NSE bonus notice</a>
  </p>;
}
