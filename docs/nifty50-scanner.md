# Nifty 50 scanner — separate exploratory screen

Open **Scan** (`/market`). This replaces the legacy market overview and its broken >20-symbol request. The three-share Practice strategy, stored universe, journal and 100-trade/50-session sample remain separate. Entry safety now checks both paper journals together; their statistics are never pooled. See the [scanner paper journal and readiness guide](scanner-paper-journal.md).

New entries now use **scanner-cash-3r-v2**. Read the [active 3R protocol](scanner-3r.md) for version separation, cost floors and daily limits. Old 2R scanner records are preserved.

## Run a scan

1. Confirm the standalone risk and cash scenario: up to ₹50 total planned risk and ₹9,500 unleveraged cash from the ₹10,000 baseline. Lower these if less is actually available. The shortlist is a standalone scenario. Its separate paper journal rechecks remaining combined cash/loss limits before an entry.
2. Keep realistic execution and tax-rounding reserves plus any extra round-trip charges. Active floors are ₹5 / ₹1 / ₹0; the calculated execution reserve rises with spread, ticks and quantity. Published charges are estimates until reconciled. Neither reserve can be lowered below its floor.
3. Click **Scan Nifty 50** in the 09:45–11:15 IST entry window. Outside it, **Check Nifty 50 feeds** performs a connection check only; there is no live shortlist. Keep the tab visible. A full run can take a few minutes.
4. Optional repeat scans run five minutes after the previous run finishes, while visible and in the entry window. No overlapping scan starts. Hiding the tab or leaving the page cancels the current run. Reopen and run again; there is no background or closed-app monitoring.
5. Open **Results** to see every scanned share. Search a company name or symbol, or choose **Fits budget**, **Rules not met**, **Needs fresh data** or **Outside entry hours**. Each card shows its fetched price, exchange time and first reason. Qualifying rows appear first; rows within a status are alphabetical, not a performance ranking. Open **Details & recheck SYMBOL** for setup prices, estimated costs and all exclusions.
6. Use **Recheck SYMBOL** to fetch that stock's candles, NIFTY candles and a fresh quote. Quotes expire after 30 seconds; shortlist eligibility is recomputed every five seconds and can disappear. A full scan refreshes the entire universe. A one-share recheck retains other observations but does not make their quotes fresh.
7. Independently verify the broker's stock/index bars, timestamps, exact account charges and scheduled events before interpreting a candidate. Export the scan snapshot if useful. Scan snapshot exports contain observations and settings; they do not create trades. Use **Review paper entry** to complete comparisons and fees, then explicitly save in the separate scanner journal. Study shares must be entered in Practice.

## Membership and data

The server retrieves the [NSE Indices constituent CSV](https://www.niftyindices.com/IndexConstituent/ind_nifty50list.csv), with the [official NSE archive](https://archives.nseindia.com/content/indices/ind_nifty50list.csv) as an alternate source. It validates exactly 50 unique EQ members, names and ISINs, caches only within the same IST date, and reports when the file was checked. There is no old hardcoded-list fallback. An unexpected count or source failure stops the scan.

The provider's current NSE cash instrument master resolves each symbol and tick size, including constituents absent from the legacy supported-share list. This expands feed coverage only; it does not expand the fixed study's allowed universe or journal-entry validation. Missing instruments remain visible failures and are not silently skipped.

The client fetches two shares per candle request, sequentially, with spacing between requests. Smaller responses limit the impact of a slow or interrupted download. NIFTY is fetched once with the final candle batch. Quotes follow in batches of at most 15, so history loading does not age the initial quotes. Background Watch/Practice polling pauses on the scanner page; visiting Practice restores its normal polling without changing the study. The API's 20-symbol limit stays intact. Failures clear affected data; there is no stale fallback. The latest stock and NIFTY completed bars must align and remain current. A scan crossing a five-minute boundary can therefore exclude early observations until they are rechecked.

### Connection recovery (23 November 2026)

- Market-data reads retry temporary network, gateway or unreadable-response failures once. Rate-limit errors get at most two retries with minimum waits of two and four seconds, respecting longer Retry-After instructions and the route deadline. Angel's plain-text HTTP 403 rate-limit response is distinguished from a permission denial. Persistent failures show the feed and HTTP status; credentials and raw provider payloads are not exposed.
- Requests are paced within each server instance, concurrent login requests share one login, and duplicate in-flight candle requests share one fetch. This is not an account-wide limiter across separate Vercel instances or other devices. Avoid running simultaneous full scans from multiple tabs/devices.
- Updated tabs on the same site and browser profile coordinate candle access with Web Locks: full scans and rechecks take turns, and Watch/Practice candle polling skips while a scan owns the feed. Quote supervision continues. A waiting scan shows its status and can be cancelled. Refresh any already-open tabs to load this change. Other browsers, devices, alternate deployment URLs, old tabs and browsers without Web Locks are not covered; use one active scanner. This reduces app-side overlap, but does not prove the cause of Angel's HTTP 403 responses.
- Completed candles are cached for at most 60 seconds and never beyond the next candle close. Expired cache entries are not used to conceal a provider failure. Route requests have a deadline so they can return explicit per-stock errors before the hosting timeout.
- A failed recheck retains the previous scan for reference and keeps the Recheck controls available. The failed stock and index confirmation are invalidated; old results cannot authorize an entry. Shortlist eligibility is suspended during the recheck. Recover by rechecking again once the connection works.
- Recheck also works outside the entry window for data verification. It cannot open an entry or produce a tradable shortlist outside 09:45–11:15 IST. Neither scanning nor rechecking writes either paper journal, the study universe, or a broker order.

## Setup and cost filters

The optional [Upstox comparison panel](upstox-comparison.md) displays one share and NIFTY side by side for verification only. It does not feed the scanner, save broker evidence, or modify either journal or the fixed study. Setup and token instructions are included in the panel.

The scanner uses a separately versioned `findScanner3RSetup`, preserving the original Practice function. Both require: long cash shares, completed five-minute EMA20/VWAP pullback, stock and NIFTY 15-minute trend confirmation, warm-up history, unobstructed target and two-bar setup expiry. It does not use the old buy/sell score or Hugging Face sentiment.

Fresh quote checks, actual ask at/above trigger, no chasing beyond 10% of the original stop distance, valid bid/ask and sufficient displayed depth are required. Observed spread stays within 10% of the original stop distance. Spread cost plus the full execution reserve must stay within 25% of original gross stop risk.

For each whole-share quantity, the scanner recomputes published round-trip fees for both stop and target exits. It reserves the larger total, plus rounding and extra charges. Slippage is included separately in both loss and reward estimates and in cash required. A result passes only if unrounded risk and cash fit and net reward/risk is at least 1.2. It chooses the largest quantity satisfying all these conditions. A pathological quantity above 100,000 is rejected instead of performing unbounded computation.

At ₹50 risk and a 3R price target, total costs and reserves may be at most ₹22.50 when the entire risk allowance can be used; integer quantities and late asks can make it stricter. A zero-candidate result is valid; no fee floors, risk caps or thresholds are relaxed. The 3R target remains anchored to the original trigger and chart stop. Purchase value cannot exceed ₹5,000.

## Separation and limits

- Paper-entry actions write only the scanner journal key. Successful scans also save the separate display-only `scanner_last_report_v1` report key. No Watchlist or study writes, automatic entries/exits, or broker orders. Practice and scanner entry paths use the same lock and combined risk check.
- Raw quotes and candles stay in component memory and optional exported JSON; reloading clears them. A compact last-scan report (symbols, names, fetched prices, times, statuses and first reasons) remains in this browser. Restored reports are explicitly reference-only: they cannot restore a shortlist, recheck context, comparisons or entry eligibility. Run a new scan for current results. A failed full rescan retains earlier rows for reference while invalidating eligibility. Storage failure leaves the current results visible and asks you to export before leaving. Explicit paper trades, comparisons, fee checks and notes persist separately in browser storage. Back up both journals; the samples are not pooled.
- Displayed shortlist fit refers to the entered standalone scenario. The journal recomputes sizing using remaining shared cash/risk, enforces one open position and the 3R single-entry day across both journals, and requires saved broker comparisons and exact-plan fee evidence.
- The existing calendar covers regular 2026 NSE sessions and fails closed in unverified years.
- Published fees include the per-order exchange brokerage ceiling, but not extra orders, delivery/DP, call-and-trade, account charges or special account offers; keep differences in the extra-charge reserve and verify actual costs.
- A live Monday broker-terminal comparison is still required. Off-hours tests establish connectivity, not a tradable setup, fill quality, profitability or a 70% win rate.

### Workspace navigation

The main flow is **Scan → see results → open a share**. Results appear immediately after the scan controls, with no outer disclosure hiding the 50 rows. The header links to Results, Paper journal, Settings and Help. Repeat-scan and raw-export controls are under **More scan options**. Budget inputs are under **Budget and cost assumptions**. **Help** opens the unchanged Monday checklist, ONGC demo link and detailed cost explanation. **Feed connection & comparison tools** keeps request-allowance and Upstox setup controls below the results. The scanner paper journal and its open-position supervision remain mounted and accessible via **Paper journal**. Existing checklist and budget deep links expand their containing sections.

Desktop navigation is in the sidebar. Mobile navigation has Home, Scan, Practice, Trades and **More** for the remaining tools. Home links directly to the 3R scanner and the separate three-stock study; its legacy manual-journal overview remains separate. This presentation change does not change setup rules, entry hours, fees, sizing, journal formats or saved records.
