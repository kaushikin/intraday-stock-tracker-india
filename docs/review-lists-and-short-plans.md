# Review lists, charts and intraday short research

Updated 1 December 2026.

## Simple workflow

1. Choose Intraday or Swing and run a scan. Intraday filters separate Buy patterns, Short patterns and Wait/data results. A pattern label is not entry approval.
2. Save up to five shares in that mode's **My review list**. These lists belong to this browser; clearing site data removes them. They do not synchronize across devices.
3. Open a saved share to inspect its reference chart, or Recheck to refresh only that share and Nifty. Saved plans and cancelled scans cannot qualify for entry.
4. Review the direction, entry, stop and target. Tap candles for their prices, and expand **Why Buy, Sell or Wait?** to inspect every check.
5. Choose quantity and review price loss, estimated fees and net target reward. ₹65 is the editable total round-trip brokerage assumption; taxes and delivery fees are added separately. The user controls loss planning, with no fixed ₹400 gate. Remove a saved share when finished.

## Separate short strategy

`intraday-short-pullback-3r-v1` is new research logic, not a validated profitability claim. It requires fresh aligned stock/Nifty history and quotes, verified tick size, falling 15-minute stock and index trends, two prior closes below EMA20/VWAP, then a bearish rejection candle touching EMA20 and closing below both averages. Entries use the app's 09:45–11:15 IST research window.

The proposed sale is one tick below the rejection candle's low. The stop is above its high, and the buy-back target is a calculated 3R level. A session low obstructing the target, an expired setup or a later completed candle already hitting stop/target rejects the pattern. The confirmation expires after two bars. A failed Buy rule alone never creates a Short.

The detailed assessment also requires bid/ask data within 30 seconds, the correct side of the entry trigger, spread and chase distance within 10% of stop distance, sufficient **bid** depth for the selected short quantity, and positive estimated after-cost target reward. Buy assessment uses ask depth. These are snapshots, not execution guarantees. Volume relative to prior bars is context only; it is not an invented confidence score.

Edited levels become an unvalidated manual scenario. Cached plans, missing data and stale quotes never show as a ready setup. Events, instrument-specific short availability and actual liquidity still require review. No orders are placed. Existing journals remain BUY-only and untouched; a manual/short journal is a future separate feature.

Cash short trades require same-day closure under the broker's rules. A failure to deliver can lead to auction/close-out consequences; the app does not schedule a broker square-off. See [Zerodha's short-selling explanation](https://support.zerodha.com/category/trading-and-markets/trading-faqs/general/articles/short-sell-shares-in-eq-and-f-o-segments) and [NSE shortage handling](https://www.nseindia.in/static/products-services/equity-market-shortages-handling). The short calculator's “notional” is not a broker margin estimate. Short fees correctly apply sell-side tax to entry and buy-side stamp duty to buy-back. No overnight delivery short is offered.

## Accuracy and validation limits

Tests verify strategy logic, fee direction, stale-data blocking, saved-list limits and isolation, exact strategy/chart level alignment, and preservation of journals. They do not establish a win rate or predict returns. Inspect paper outcomes separately before changing the strategy based on results. The exchange calendar must be verified before 2027 entries.

Storage uses `my_review_list_intraday_v1` and `my_review_list_swing_v1`, with validated plan and candle snapshots. Corrupt lists are preserved and report an error rather than being silently overwritten. Updates read the latest list under a browser lock where supported. No extra automatic scans, paid services or broker accounts were introduced.
