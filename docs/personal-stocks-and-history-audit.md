# Personal stock tracking and cash-history audit — 5 December 2026

## Scope and source comparison

The authenticated app was checked for all 50 current Nifty constituents and the user's personal list: 61 distinct NSE shares. Each quote carried independently matched current NSE cash identity. Five-minute requests returned 504 research bars per share, except TECHM's documented 360 post-bonus bars and UNITECH's 503 bars. No other returned history had malformed OHLC, conflicting duplicates or a >25% price discontinuity in this sample. These checks do not certify all possible historical periods, future data, or real-time operation during the closed weekend.

A separate complete continuity check identified UNITECH's missing 2 December 12:50 IST bar. The bounded same-provider repair did not recover it. The shared loader now reports unresolved internal gaps explicitly, including during weekends, and preserves the received bars only as diagnostic references. The freshness check no longer hides continuity failures behind the generic earlier-session message. There is no invented zero-volume candle or forward fill; this share remains blocked until the source supplies consistent history or the missing interval leaves the required lookback.

The official NSE corporate-actions endpoint was retrieved for 1 July–5 December 2026 (`https://www.nseindia.in/api/corporates-corporateActions?index=equities&from_date=01-07-2026&to_date=05-12-2026`). Of the 1,470 returned records, TECHM was the only bonus/split/capital-reorganisation result among the audited symbols. No new adjustment factors or token aliases were inferred. Its action-table ISIN differs from the current cash/listing evidence; the app continues to bind the reviewed event to current exact NSE identity, not blindly import action-table identifiers.

Quotes were compared with the [4 December NSE daily report](https://nsearchives.nseindia.in/products/content/sec_bhavdata_full_04122026.csv). Five personal-list post-closing LTPs differ from the daily LAST_PRICE field and match CLOSE_PRICE; their previous close and OHLC agree. This is a price-field/session comparison, not a reason to replace broker prices. Display the actual exchange time and retain stale/reference warnings.

## Daily-session handling

The pre-change longer daily requests failed regular-session validation for all audited shares except TECHM, whose five post-action sessions correctly failed the 80-session warm-up. The reviewed calendar already excludes 8 November 2026 from regular research. [NSE's Muhurat notice](https://archives.nseindia.com/content/circulars/CMPT77037.pdf) confirms that Sunday special session.

`normalizeDailyWithEvidence` validates OHLC, volume and duplicate consistency before explicitly excluding dates already listed in the reviewed calendar's `excludedSpecialSessions`. The API returns the dates actually excluded and retains them in cache. All other weekends/holidays, unknown years, malformed rows, conflicting duplicates, missing regular sessions and unexplained price gaps remain blocking errors. No candle is synthesized or rescaled. Post-deployment checks must confirm which returned rows caused the prior failure and examine every remaining failure.

## My stocks

`/niftydesk/personal` uses a private account-scoped server record, stored in the existing configured Redis service under a distinct namespace. No holdings or average costs are embedded in source code or public client assets. GET and PUT remain protected by existing app authentication; responses are private/no-store. PUT validates shape and origin, and an atomic revision check rejects conflicting edits. Unreadable storage fails visibly and is never reset to an empty list automatically.

The user's screenshots are imported through the authenticated API after deployment, preserving the supplied quantities and averages. Watchlist-only rows do not gain invented quantities or costs. Existing classic watchlist and all paper journals remain untouched. The personal list syncs across signed-in devices; paper journals retain their original browser-only storage.

On-request scans use the same server master resolution, quote/history quality checks, shared Angel request budget and browser candle lock. Hidden/offline scans abort. Only existing qualified bullish or bearish strategies with fresh data produce a review label; rejected buys are not reclassified as sells. A bearish intraday review is not an automatic instruction to sell a delivery holding. Indicative holding P/L is a gross reference, not daily performance or paper-account P/L.

Selecting a share opens the existing paper plan component, including its unchanged fee estimates, quantity sizing, fresh-entry checks and combined account limits. Holding quantity is never copied into a paper trade. No background order submission or automatic journal writes were added.
