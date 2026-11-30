# Swing daily pullback pilot — delivery paper trading

Open **Scan → Swing · 3–5 days** (`/market/swing`). Intraday Scan and Practice keep their existing strategies, fee estimators and journals. Swing is a separate research strategy (`daily-pullback-delivery-v1`) and separate browser-local journal (`swing_paper_journal_v1`). No broker order endpoint is used.

## Workflow

1. Run a daily scan after 16:00 IST, or use the previous completed session before/during the next session. The current incomplete daily candle is never eligible. Every Nifty 50 member stays visible, with pass/fail reasons.
2. Watch means a daily setup fits the standalone cost/risk scenario. Ready for review additionally requires a fresh quote meeting the trigger, cash and remaining shared risk. Neither is a prediction of a 3–5-day profit. Search and status filters only affect the view.
3. Review a share and recheck daily history, membership and quote. Quotes expire after 30 seconds. Review broker price/daily close, events through day 5, corporate actions and exact delivery fees. Enter your own verification evidence; the app does not fabricate it or auto-mark events clear.
4. Explicitly record an entry at the observed ask during its one valid next session, before 15:20 IST. No chasing more than 10% of the original stop distance. Stop and target stay fixed.
5. Review on holding session 3. Record earlier observed stop/target exits, or a time exit from 15:20 IST on session 5. Manual/missed exits stay in the record. Nothing closes automatically. The observed exit can be worse than the stop after a gap.
6. Export JSON backups. Restore merges records, rejects conflicting versions/overlaps and never changes Intraday/Practice history. Restored scan reports are reference only and cannot restore live quote eligibility.

## Frozen research rules

- Official current Nifty 50, long NSE cash shares, whole quantities, no leverage. Eighty consecutive verified completed daily sessions for stock and Nifty. Server requests `ONE_DAY` separately; the existing five-minute endpoint remains unchanged.
- Last close above EMA20 above EMA50, with EMA50 above its value five sessions earlier. Nifty close above EMA20 above EMA50.
- At least one of the last three daily lows touches the EMA20 area (within 0.5% above); their lowest low remains above current EMA50. Latest close is above its open and previous close. Volume meets the previous 20-session average.
- Trigger one tick above recovery-day high; stop one tick below the three-day low. Distance no greater than 1.5 ATR14. Target is one tick below the nearest prior daily pivot high above the trigger, capped at three ATR above trigger. Prior pivots use the preceding 57 bars of the last 60 and adjacent highs. At least 2R gross room is required; net reward/risk must also be at least 1.2 after all costs/reserves.
- No future-data or same-closing-price entry. Setup expires after the next verified session. Verified calendar currently covers regular 2026 sessions only. Any five-session horizon entering an unverified year is blocked rather than guessed.
- Provider history is not independently certified adjusted. Large discontinuities (>25% opening gap) block screening. This is not a complete corporate-action detector. Broker-chart/action verification is mandatory before entry. Announced events are manually checked using official sources; unknown is never treated as no events.

## Costs and shared account

Versioned delivery estimate: one buy and one delivery sell, minimum/maximum brokerage and exchange ceiling, delivery STT on both sides, delivery stamp on buy, exchange/SEBI/IPFT, GST and one DP debit plus GST. Sources reviewed 2026-12-01:

- https://www.angelone.in/exchange-transaction-charges
- https://www.angelone.in/support/charges-and-cashbacks/dp-charges

DP is ₹20 plus 18% GST per ISIN per transaction, per the published standard tariff. Account-specific fees must be verified. Planning reserves the larger stop/target fee total, at least ₹1 tax rounding, extra verified account charges and execution allowance at least max(₹5, twice the spread × quantity, twice the tick × quantity). This is not a guaranteed loss bound. No fee floor is reduced to create a candidate.

Risk remains at most ₹50 and 0.5% of combined equity, subject to remaining shared daily/weekly/monthly/drawdown limits. Purchase value at most ₹5,000; cash plus reserves at most ₹9,500 and remaining account allowance. High delivery costs can legitimately yield zero qualifying shares.

One open cash paper position across Swing/Scanner/Practice. Swing uses a single-entry day across those journals. Closed swing P/L is included in combined equity/risk; strategy performance remains separate. Journal writers take the common Practice lock before the Scanner/Swing locks. Exit-only writes remain possible when an unrelated journal is unreadable. Refresh old app tabs after updating and use one browser profile; there is no cross-device synchronization or automatic background supervision.

Overnight exits use delivery charges. Early same-session exits use intraday charges and no delivery DP, with the saved rounding/extra reserves. An observed gap price is used directly; execution planning allowance is not deducted twice. No historical stop/target fill is inferred from a daily candle.

## Validation and limits

Tests cover incomplete/stale/missing candles, holidays/weekends/year boundary, fees, trigger/chase/depth, independent evidence, shared risk/position checks, gap exits, early same-day charges, day-5 time exit, corrupt/conflicting backups, UI filters, no automatic entries and preservation of old journals. These validate mechanics, not trading profitability. This release includes neither a claimed backtest nor a trained prediction model. Forward paper results must include skipped days, all fees, gaps and manual/time exits before any performance judgment.

Daily history is paced and cached briefly per completed session. Same-browser feed locking prevents simultaneous scanner candle jobs. There is no paid AI dependency, new subscription, broker auto-execution or background polling for Swing. Existing provider/hosting quotas still apply.
