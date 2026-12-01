# Data integrity release — 2 December 2026

This extends the existing private app, following outcome-journal release `89b7ce4`. It does not change strategy entry windows, manual quantity, custom brokerage, foreground-only scans, or commodity workflows. No broker order path was added.

## Changes

- Cash FULL quotes require exactly one matching exchange/token/trading-symbol response. Duplicates, missing results and wrong identities produce symbol-specific errors. Unrelated valid quotes survive a partial response. Index names are explicit `Nifty 50` / `Nifty Bank`, with Angel tokens 99926000 / 99926009; no fuzzy aliases.
- Strict timestamps accept the explicitly coded ISO, numeric day-month-year and named-month Angel formats. Unzoned values mean IST. Impossible calendar dates, clock components and offsets are rejected before parsing. Feed, last trade, receipt and request completion retain different meanings.
- Completed-candle validation returns bars and errors. Forming bars are expected exclusions; invalid completed OHLC, future bars, conflicting duplicates and unexplained >25% price discontinuities block review. Identical duplicates deduplicate deterministically. The indicator history is checked across verified sessions, including overnight/weekend/holiday gaps. Missing history is never synthesized. These discontinuity checks flag suspicious data; they do not provide corporate-action adjustment.
- Data status is visible beside plans and above scan/option review screens. Ages advance locally. Cash status and save eligibility share quote, master and chart-quality predicates; selected options share quote/contract/candle/master checks. CURRENT means data checks only, not strategy approval. Last trades are diagnostic for cash; options retain their existing last-trade freshness policy. Indices do not need a last-trade timestamp.
- Hidden/offline reviews become references; reconnecting requires a new review. Save checks rerun inside the storage lock, including freshness and the live page/selection guard. This does not prevent recording historical exits, corrections or exporting journals.
- CE/PE contracts use one runtime validator for master rows, received snapshots, assessment, calculations and stored/imported option records. It checks exact symbol/expiry/strike/type/underlying, numeric token, safe integer lot/freeze metadata, tick and date validity. Both CE and PE remain premium purchases.
- Underlying spot identity, exchange time and receipt are retained. A fresh option cannot rescue stale underlying data. Master fetch time, URL, SHA-256 and available ETag/Last-Modified are retained. Provider metadata is explicitly NOT labelled independently exchange-verified. A failed/day-crossing master refresh cannot reuse yesterday’s contracts.
- New options records capture schema 2, fee-version and stop/target charges. Legacy records validate using the frozen `nfo-paper-2026-v1` formula, not the live estimator. Expired historical contracts remain readable. Invalid storage is not overwritten; **Export original options records** preserves raw bytes for recovery. Outcome snapshots retain full contract metadata when available. Older summary-only outcomes remain legacy summaries.

## Calendar maintenance

`lib/tradingCalendar.ts` is the shared reviewed manifest for cash/NFO regular sessions. Sources: NSE CMTR71775, CMTR72260, FAOP71777 and FAOP72262; reviewed 2026-12-02. Special sessions such as Muhurat are excluded.

To add a year, obtain that year’s official NSE CM and FO circulars, reconcile holidays/amendments and explicitly excluded special sessions, then add a `validateCalendar(...)` manifest with its year, source links, version and review date. Run the calendar/rollover tests and full release checks before deploying. The date helpers use the registry across years; an unverified next/previous year throws rather than assuming weekdays are tradable. **2027 is not verified in this release.** December holding plans that need unverified January sessions remain blocked. Tests using a synthetic 2027 manifest are not calendar evidence.

## Provider metadata checks and limits

The public Angel master downloaded during this audit had SHA-256 `c81da3de833bea655935437718474d45004d8918c61d8a98a0fb7d158358bfea` (38,421,836 bytes). The new parsers accepted 2,821 cash/index entries and 3,229 supported unexpired option entries as of 2026-12-02. Observed examples:

- NSE SBIN-EQ, token 3045, provider tick ₹0.10.
- NSE Nifty 50, token 99926000; NSE Nifty Bank, token 99926009.
- NFO NIFTY08DEC2625000CE, token 42714, strike 25000, lot 65, tick ₹0.05, provider freeze_qty 1801.

These are timestamped provider observations, not hardcoded new contract assumptions. Public master checks do not prove live quote accuracy. NSE `qtyfreeze.csv` / `fo_mktlots.csv` downloads failed (HTTP/2 error / timeout), so independent exchange checks remain pending. The existing conservative **units < provider freeze_qty** comparator is unchanged. No interpretation of an inclusive/exclusive exchange threshold was invented.

Official references:
- https://smartapi.angelone.in/docs/ResponseStructure
- https://www.nseindia.in/static/products-services/equity-derivatives-contract-information
- https://www.nseindia.in/all-reports-derivatives

## Verification boundaries

Deterministic tests use synthetic prices, contracts and clocks, without broker credentials. They cover strict dates/age boundaries, wrong quote identities, partial responses, full lookback gaps, duplicates, CE/PE metadata, stale underlying, frozen historical fees, no-write invalid imports, lock expiry and page pause/reconnect. A complete mocked master → spot → index candles → option quotes → selected candles flow is exercised. Existing outcome correction, concurrent-save, foreground scan and commodity regressions remain in the suite.

Live-session verification is separate and pending: compare exact Nifty spot, SBIN, one current CE and one current PE against Angel terminal over at least two five-minute boundaries. Capture feed/trade/receipt times, bid/ask quantities, contract source/hash and completed OHLC. Do not demand equal LTPs from separately timed samples. The audit occurred outside regular trading hours. No synthetic result should be quoted as live evidence, an accuracy percentage or a win rate.

Optional infrastructure: `npm run test:redis` requires a dedicated local Redis and explicit `REDIS_CLI_BIN` / `REDIS_TEST_PORT`. It is not safe to point this at the production account ledger. The deterministic transport/rate-limit tests are included in `npm test`.

## Daily use

1. Open the app. Read market state and **Data status**. If missing/stale/invalid/reference, use **Recheck data** or wait for the correct regular session.
2. Choose **Morning** (09:45–11:15), **Afternoon · Paper** (13:00–14:45), **Swing · 3–5 days** (completed daily bars), or **CE / PE** (09:45–14:45). These are research windows, not guarantees.
3. Use **Scan Nifty 50**, **Scan swing setups** or **Check CE / PE**. Open a few candidates. Buy/Short/CE/PE cards are review ideas; no order or fill is created.
4. Read **Why Buy, Short or Wait?**, **Chart with entry, stop & target**, and **Edit prices & charges**. Choose your quantity. For options, inspect exact expiry/strike/type, whole lots, premium spread/depth and provider metadata. Correct index direction can still lose money through time decay/volatility.
5. **Refresh plan data** or **Refresh this contract**, resolve every WAIT reason, then explicitly **Save paper plan** or **Save options paper plan**. Saved review-list items are references until rechecked.
6. In **Outcome journal**, use **Record paper entry** only for an observed entry. Later record the observed full exit and actual total charges. Do not infer fills from candle touches. Partial exits are not modelled. Hidden-app scans do not monitor or close positions.
7. Use **Backup & restore** to export. Review Morning, Afternoon, Swing and Options separately. Consider sample size, net results, skipped reasons and the sequence of losses; drawdown is not yet a dedicated journal statistic and must not be presented as measured by this screen.

## Release checks

- Final source: 264 automated tests passed; TypeScript and production build passed.
- Actual Android Chrome, isolated synthetic origin: afternoon cash review/explicit save; CE review/schema-2 save/reload; local 31-second staleness disables saving without broker requests; Swing stale-daily reason and 420 CSS-pixel layout checked. The production journals were read only and compared separately.
- Redis infrastructure integration was not run: no dedicated local Redis binary/port was configured. No production Redis was used for tests.
- Live Angel-terminal comparison remains pending for a verified regular session. Independent NSE lot/freeze comparison remains pending because the public downloads failed.
- Rollback source: `89b7ce401bb3df7b596532b9b2649d19730279c3`. Use the prior Vercel deployment, or revert the integrity commit through the normal Git workflow. Do not clear browser storage during rollback; preserve/export the original options bytes if an older reader cannot interpret schema 2.
