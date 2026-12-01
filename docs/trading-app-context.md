# Trading app context and handoff

Updated 2 December 2026. This document describes the implementation; deployment and phone-check evidence is recorded in the release report. It is not a claim of trading profitability.

## Purpose and user's decisions

Build a private Indian-market paper-research workspace that is easy to use on a phone: scan, understand a Buy/Short/Wait result, inspect a chart and charges, save a review candidate, and record a paper outcome. The user trades through Angel One and wants morning and afternoon coverage plus 3–5-session swing research and Nifty/Bank Nifty CE/PE review.

Quantity and loss planning belong to the user. Earlier ₹400 risk discussions do not establish an enforced risk budget in the current manual-plan flow. ₹65 is the user's editable combined entry/exit brokerage assumption, with estimated taxes and other fees added separately; it is not a verified Angel tariff. Optional older rule-based research journals still have their own fixed sizing rules and history.

The user prefers simple cards and clear reasons over more indicators, automatic size recommendations or an artificial signal count. Buy and Short are independent strategies. A failed Buy does not become a Short. Wait and missing-data results are useful results, not errors to hide.

## Product and deployment

- App: https://intraday-stock-tracker-india.vercel.app
- GitHub: https://github.com/kaushikin/intraday-stock-tracker-india
- Local repository: `/Users/knataraj/Documents/Codex/2026-11-20/he-latest-intraday-stock-tracker-india/work/app`
- Stack: Next.js 14, React 18, TypeScript 5, Tailwind CSS, browser local storage and authenticated Next server routes.
- Production follows GitHub `main` through Vercel. Do not create a replacement Vercel project or force-push to deploy.
- Angel credentials remain server-side. App authentication is separate from broker authentication. Never copy credentials into a context handoff, screenshots or client code.
- No broker-order endpoint is part of the scanner workflow. Paper actions do not place real trades.

## Main screens and sessions

| Mode | Route | Scope | Current review window |
| --- | --- | --- | --- |
| Morning | `/market` | Nifty 50 cash Buy and Short candidates | 09:45–11:15 IST |
| Afternoon paper | `/market/afternoon` | Same directional rules, independently versioned paper research | 13:00–14:45 IST |
| Swing | `/market/swing` | Long delivery setups, intended 3–5 trading sessions | Daily patterns; current-session quote review before 15:20 IST |
| CE / PE | `/market/options` | Nifty and Bank Nifty option purchases | 09:45–14:45 IST |
| Outcome journal | `/outcomes` | Manual plans, entries, exits, skips and net results | Manual observations; no market scan |
| Existing research journals | `/trades` and optional tools | Older practice/scanner/swing research history | Separate rules and records |

These are strategy/research windows, not exchange opening hours or proven best times to trade. The calendar currently verifies regular 2026 sessions. Add official 2027 dates before relying on scans in 2027; unknown sessions fail closed.

## Strategy and qualification

Morning cash Buy: completed five-minute EMA20/VWAP pullback, aligned rising stock and Nifty fifteen-minute trend, a candle-based entry trigger, stop below the setup candle and a 3R gross target with room below session resistance. Warm-up and complete-bar requirements apply.

Cash Short: independent bearish rejection/pullback with falling stock and Nifty trend, entry below the setup candle, stop above it, 3R gross target and enough room above session support. Short means selling cash shares first and reviewing the same-day buyback; it is not an option sale.

Afternoon applies the directional rules to fresh afternoon patterns with separate versions, reports, cooldowns, review lists and plans. A morning pattern cannot silently become an afternoon setup. Afternoon performance is unvalidated.

Swing uses completed daily history, EMA20/50 alignment, pullback structure, volume, ATR and target room. It is long-only delivery research. Overnight gaps, events, corporate actions and delivery fees matter. Its original fixed-budget research simulator remains separate from the user's manually sized review.

CE/PE uses completed five- and fifteen-minute index trends as directional context. It lists three nearby strikes across the next two available future expiries using actual instrument metadata, excludes expiry-day contracts, and checks premium timestamps/depth/spread/tick/lot size. The user chooses stop premium, target premium and whole lots. Buy PE is a premium purchase for a bearish view, not short-selling an option. IV, Greeks, expiry/exercise settlement and a validated options-entry model are not supplied.

All main plans distinguish chart context from a current, eligible paper setup. Current quote identity, exchange/receipt timestamps, tick, depth, spread, chase limits and session validity are checked. Quotes expire after 30 seconds. Reference-only or edited scenarios cannot be saved as though they passed the original strategy. Save rechecks eligibility rather than trusting the earlier card.

## Charges and decisions

The review shows entry, stop, target, chosen quantity, estimated net gain at target and planned total loss including costs. Intraday, delivery and options have separate charge calculators. Delivery includes applicable DP assumptions; options use premium turnover, not index notional.

Wait applies when net target gain is no greater than total planned loss. A net reward/risk below 2× is warned about, as is costs/reserve taking at least 25% of gross reward. These are review guardrails, not calibrated predictors. No entry, stop, target or quantity is adjusted simply to force a pass. Actual gaps, slippage and extra orders can exceed the estimate.

## Daily workflow

1. Open Scan and choose Morning, Afternoon, Swing or CE/PE.
2. Run one scan. Use Buy/Short candidates first; inspect All shares for explicit Wait/data reasons.
3. Open a candidate; review action, reason, entry/stop/target, then expand the chart and evidence.
4. Enter your quantity and review charges. Recheck a stale quote before treating the card as current.
5. Save a bookmark in My review list if you only want to revisit the share. There are five slots per stock mode, with independent lists and one-share rechecks.
6. Save paper plan only when you intend to track that qualifying setup. It remains Planned and contributes no profit.
7. In Outcome journal, explicitly record the observed entry or skip the plan. Later record the full exit and total round-trip charges. Review closed results by mode and export backups.

## Auto scan and API usage

Stock auto scanning is off by default. It runs only while the scan page is visible, online and not reviewing a share: five minutes after an intraday scan completes, fifteen minutes for Swing. Intraday feed failures back off; provider rate limiting stops further batch calls. Hiding/locking cancels browser work, though a request already accepted by the server may finish.

New candidates produce in-app Buy/Short pop-ups, deduplicated by mode/symbol/direction/pattern. A pop-up is a candidate for review, not an entry or win probability. Leaving or reloading the page turns auto off. CE/PE checks are manual. No new server scheduler, locked-phone stock scanning or push subscription is introduced. Existing Gold Petal background tools are separate and must not be confused with this stock feature.

Browser Web Locks and cooldowns coordinate same-browser tabs. Server feed locks/rate limits provide additional controls. Limits are not a promise of unlimited free API usage, and browser coordination does not cover all devices.

## Outcome journal and storage

The new `manual_outcome_journal_v1` key holds manual outcomes. Older afternoon/options plan keys are read without overwriting their originals. Morning, Afternoon, Swing and CE/PE retain mode/strategy identities. Existing review lists and research journals remain separate.

States are Planned, Open, Closed and Skipped. Only Closed records contribute to net totals. Buy net = (observed exit − observed entry) × observed quantity − total charges. Cash Short reverses that price difference. Both CE and PE use the Buy formula. Estimates and execution reserves are not subtracted a second time.

Forms require explicit observed prices, IST times and whole quantities; option units must match saved contract lots. Blank charges are not silently zero. Future/impossible times, stale concurrent edits and conflicting restores are rejected. Correcting an entry/result preserves prior observations. Full-position exits are supported; partial exits and automatic broker reconciliation are not.

Data is local to that browser/origin, not an account-synced database. Changing devices, clearing site data or using another origin can hide records. Export before doing so. Backups include all outcome modes and legacy plans, validate before download, and merge without silently overwriting conflicting history. Corrupt/over-capacity storage is left intact with an error. This journal makes no market-data requests.

## Important limitations

- Passing software tests proves implementation behavior, not a profitable strategy or accurate forecast.
- No validated win rate, expectancy or drawdown for the new manual/afternoon/options workflows has been established.
- Candles and top-of-book quotes cannot prove that an operator deliberately targeted a stop.
- News, earnings, corporate-action, ASM/GSM and broker-specific shorting/restriction checks are not a comprehensive verified feed.
- ₹65 brokerage is still an assumption; reconcile it and all fees against an actual Angel contract note.
- 2027 sessions need official calendar data. Background stock scanning is intentionally not enabled.
- Old optional analytics/research books should not be mistaken for statistics from the new outcome journal.

## Files for the next developer

- `components/IntradayWorkspace.tsx`, `RadarResults.tsx`, `ManualTradePlan.tsx`, `TradeDecisionCard.tsx`: stock scan/review UI.
- `lib/scanner3R.ts`, `intradayShort.ts`, `intradaySession.ts`, `niftyScanner.ts`: directional rules/session orchestration.
- `lib/swingStrategy.ts`, `swingFeed.ts`, `swingCalendar.ts`: delivery research.
- `components/IndexOptionsWorkspace.tsx`, `lib/indexOptions.ts`, `indexOptionFeed.ts`: CE/PE context and contract checks.
- `lib/planAssessment.ts`, `brokerCharges.ts`, `deliveryCharges.ts`: eligibility and cost estimates.
- `lib/reviewList.ts`, `stockRadar.ts`: saved candidates and foreground scanning.
- `lib/outcomeJournal.ts`, `components/OutcomeJournal.tsx`, `app/outcomes/page.tsx`: manual outcome lifecycle and UI.
- `lib/angel*.ts`, `cashInstruments.ts`, `marketDataQuality.ts`, `app/api/market/*`: provider/data handling.
- `tests/*.test.cjs`: Node tests via `tests/load-ts.cjs`; UI flows use JSDOM. Run `npm test` and `npm run build`.

## Next priorities

1. Complete real-session paper observations in each mode, with costs and reasons for skipping. Keep modes/strategy versions separate when comparing results.
2. Reconcile Angel fees/deadlines with actual account evidence and update the verified exchange calendar for 2027.
3. Summarise the new journal by mode/version: net average outcome, average win/loss, drawdown, observation count and intended-versus-observed prices. Add these only after enough clean records exist; no invented confidence score.
4. Add verified event/restriction context and open-exposure/sector overlap without automatically deciding quantity.
5. Implement chronological replay with gaps, costs, ambiguous candle ordering and separate tuning/evaluation periods before changing strategy rules.
6. Add partial exits or multi-device sync only after a demonstrated need. Keep the main scan → review → save → outcome path short.
