# TECHM history review — 5 December 2026

## Finding

The authenticated production sample used NSE TECHM-EQ token 13538 and NSE ISIN INE669C01036. Cash metadata matched. The 504 five-minute research bars crossed from a 27 November 15:10–15:15 IST close of ₹1,815.40 to a 30 November 09:15 IST open of ₹911.00: a 49.818% gap. The generic >25% discontinuity guard correctly refused to combine these price bases.

This boundary is explained by a 1:1 bonus, ex-date 30 November 2026, in [NSE/FAOP/77656](https://nsearchives.nseindia.com/content/circulars/FAOP77656.pdf). The [NSE cash listing circular](https://nsearchives.nseindia.com/content/circulars/CML77628.pdf) identifies TECHM and ISIN INE669C01036. The [company's 23 November notice](https://insights.techmahindra.com/investors/intimation-record-date-issue-of-bonus-equity-shares.pdf) confirms the ratio and record date. Bonus-share trading commencement on 2 December is distinct from the 30 November ex-date.

NSE daily reports independently corroborate the two price bases:

| Session | NSE open | NSE close / last price |
| --- | --- | --- |
| [27 November](https://nsearchives.nseindia.in/products/content/sec_bhavdata_full_27112026.csv) | ₹1,863.30 | ₹1,813.90 |
| [30 November](https://nsearchives.nseindia.in/products/content/sec_bhavdata_full_30112026.csv) | ₹911.00 | ₹950.50 |
| [4 December](https://nsearchives.nseindia.in/products/content/sec_bhavdata_full_04122026.csv) | ₹907.25 | ₹913.90 |

The production quote's ₹913.90 LTP and OHLC agree with the 4 December report. The 15:10 research close is an earlier measurement, not the official session close. No bad token, rupee conversion, or incorrect current quote was established.

## Fix and limits

A small reviewed event registry binds this event to the exact NSE symbol, token and ISIN. A history request crossing the event date is bounded to post-bonus sessions only when the current NSE cash evidence validates. APIs return the action, source, policy and effective per-share start in `historyBasis`. The generic top-level seven-session `fromdate` remains the default for unaffected shares; `historyBasis[symbol].fromdate` identifies a bounded share's actual start.

No historical prices or volumes are divided, multiplied, interpolated or silently discarded. The provider must honour the post-action boundary. An old bar returned by the initial request or a targeted repair fails explicitly. The internal shared-reader and route-cache identities include the history boundary, so a full-history request cannot supply a post-bonus request. Client-supplied dates do not control the policy. Unknown or mismatched identities receive no exception to the existing discontinuity check.

There are 360 completed post-bonus five-minute bars from 30 November through 4 December, enough for the unchanged 300-bar intraday warm-up. Post-bonus gaps, invalid OHLC, conflicting duplicates, missing bars, provider throttles, stale quotes and closed sessions continue to block entry. The original mixed-basis series still fails the generic validator.

Daily history uses the same basis. Swing requires 80 completed daily sessions, so five post-bonus sessions do not qualify. No adjusted daily history is claimed. The pre-fix daily endpoint also reported an invalid-session error in its larger history; no exception was added for that condition. Future verified adjusted-history support would require a separately reviewed implementation.

The radar and selected intraday review explain the bonus and link to NSE. This registry is not a comprehensive live corporate-action or news feed. Existing journals, saved prices, quantities, stops and targets are never migrated or rescaled. Paper limits and order restrictions are unchanged.
