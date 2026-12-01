# Simple stock radar and visible-app scanning

Updated 2 December 2026. The user chose scanning only while the app is open after asking about background API usage. This release introduces no scheduler, push subscription, paid service or broker order. Existing Gold Petal alerts are separate and unchanged.

## Daily use

1. Open Scan and choose Intraday or Swing. Run one scan, or press **Start auto**.
2. Begin with **On radar**. Buy and Short are chart candidates, not entry approvals. Swing remains delivery buys only. **All shares** explains waiting and data problems; search finds an exact exchange symbol first. Eight rows appear at a time.
3. Open a candidate or tap its pop-up. The plan replaces the results view. Check the reason, completed-candle chart, entry, stop and target. Choose quantity and inspect net reward after charges; edit prices and costs only when needed. The custom default is ₹65 round-trip brokerage plus taxes, not a broker tariff promise.
4. Save up to five shares per mode in **My review list**. Recheck one share before using any earlier price. Saved plans and alert history cannot establish a current entry.
5. Return to radar to resume automatic checks. Stop auto at any time. It starts off after reloading/leaving the page. Existing rule-based journals remain under optional tools; scanning and pop-ups never record trades.

## Automatic scan behavior and cost

- Intraday checks run five minutes after completion, within the existing verified 09:45–11:15 IST strategy window. This is the strategy's window, not the full exchange session.
- Swing checks run fifteen minutes after completion, during the regular session before 15:20 IST. They use completed daily candles; new intraday candles do not rewrite that daily strategy. Fresh quotes are fetched only for current daily patterns, in batches of up to fifteen, or for a manual one-share review.
- Hidden/locked/offline pages do not start scans. Hiding cancels the current browser scan. A request already accepted by the server may still finish; cancellation cannot undo an API request.
- Review screens pause auto scanning so a user's entered quantity/price scenario is not silently replaced by a repeat scan.
- Failed/partial intraday scans back off ten minutes; a provider rate-limit response stops remaining candle and quote requests. Swing's normal interval remains fifteen minutes, including failures. There is no unlimited-free-usage claim: the existing broker and hosting quotas still apply.
- Browser Web Locks coordinate auto runs across tabs, with a shared cooldown. The existing candle-feed lock and server Angel limiter remain active. Browsers without Web Locks retain per-tab protection; use one scan tab there. Cooldowns and alert deduplication are local to this browser, not across devices.

## What creates a pop-up

The existing directional strategy must find a pattern with current validity and fresh exchange/receipt timestamps, today's instrument/tick, usable bid/ask, acceptable spread, available depth for at least one share, and no already-overextended entry. A rejected Buy is not a Short. The existing independent bearish pattern must qualify.

A pop-up is a **candidate to review**. The entry trigger may not yet have been reached. User quantity, quantity-specific depth, fees, event checks and broker availability still need review. The alert does not claim a probability or a profitable outcome. The new short strategy has no validated win-rate claim.

One notification per mode/symbol/direction/pattern candle is reserved in local browser storage; reloads and repeat scans do not replay it. Alerts are in-app only, with no browser notification permission request. Earlier notifications show “recheck required” after quote expiry or when the current result is invalidated. A recently verified intraday pattern can remain in the radar with an explicit recheck label while its quote has expired; it cannot regain entry eligibility without fresh data. All alerts stop producing candidates outside their strategy window and verified exchange calendar.

## Trader problems and priorities

| Problem | Change / next action | How to judge it |
| --- | --- | --- |
| Too many cards, controls and indicators | Candidate-first results, eight-row pages, exact-symbol search, separate detail screen | Find a known share and its next step without scrolling through 50 cards |
| Unclear Buy versus Short | Separate directional rules and plain action labels; Swing stays buy-only | User can explain the direction and what would invalidate it |
| Data failure mistaken for “no opportunity” | Separate needs-data count, timestamps, recheck and provider cooldown | Stale/missing data never becomes a current signal |
| Missed setups while repeatedly pressing Scan | Visible-app auto scanning plus deduplicated pop-ups | One useful alert per new pattern; zero alerts from invalid data |
| Charges erase the headline reward | Quantity first; custom brokerage plus taxes and delivery DP; net result visible | Negative after-cost target shown clearly, not hidden behind gross reward |
| Losing selected shares after a refresh | Separate five-share review lists and cached chart references | Reopen then refresh one share without scanning all 50 |
| FOMO, chasing and overtrading | No manufactured candidate count; expiry and chase checks remain | Zero candidates remains a valid result; no alert bypasses review |
| Fear of a stop guaranteeing the loss | Distinguish price loss, all-in planned loss and actual execution/gap risk | User understands why actual loss can exceed the calculated scenario |
| Earnings, corporate actions, overnight gaps | Next: verified event dates with source and time; manual check remains today | No missing event feed is displayed as “all clear” |
| No evidence whether a strategy works | Next: separate manual-plan journal, then costs-aware forward paper outcomes | Track sample size, net expectancy, average win/loss, drawdown and skipped trades |
| Duplicate exposure across trades | Later: clearly show open exposure and same-sector concentration | Review combined exposure before a new paper entry; no automatic size decision |
| Device loss or conflicting records | Preserve existing export/restore; consider sync only after a need is demonstrated | A restore preview proves records are recoverable before replacing anything |

## Next sequence

1. Observe the simplified flow with the user and measure time to find, explain, recheck and save one share. Resolve any remaining confusing label before adding features.
2. Observe live data reliability during a valid entry session: time to complete a scan, fresh-bar coverage, provider failures, duplicate alerts, and false alerts. A simulated alert test proves mechanics, not live strategy profitability.
3. Add a separate manually sized paper-plan journal only with explicit user direction. Capture intended versus observed prices and actual fees; never invent fills from a candle touching a level.
4. Review a meaningful forward sample before tuning strategy rules. Initial 20–30 examples are workflow evidence, not proof of a reliable edge. Do not optimise and evaluate on the same small sample.
5. Add verified event context and exposure summaries. Defer automatic order placement, more indicators, AI confidence percentages and paid feeds until a measured limitation justifies them.

## Sources

- [MDN Page Visibility API](https://developer.mozilla.org/en-US/docs/Web/API/Page_Visibility_API): visibility events and background timer limitations. The implementation deliberately does not promise locked-phone scanning.
- [SEBI's July 2024 cash-intraday study](https://www.sebi.gov.in/reports-and-statistics/research/jul-2024/study-analysis-of-intraday-trading-by-individuals-in-equity-cash-segment_84946.html): relevant evidence for treating trading frequency, losses and transaction costs as product concerns. It does not estimate this app's performance.
