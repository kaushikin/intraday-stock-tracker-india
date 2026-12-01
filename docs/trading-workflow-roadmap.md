# Trading app: a simpler plan-first workflow

Updated 1 December 2026. This records the user's latest direction: show trade plans; the user controls quantity and loss planning. The earlier request for a fixed ₹400 loss gate was superseded. ₹65 is the editable custom round-trip brokerage assumption, with taxes and other fees additional. It is not a broker tariff claim.

## Step 1 — Manual plans (this implementation)

Scan → select a share → see chart levels → choose quantity → review price loss, total costs and net target reward. A low budget must not hide a chart reference. Shares with unusable data do not get invented levels. Qualification remains visible separately from planning.

- Intraday references use the last completed high and three-bar low, with an explicitly calculated 3R target. These are chart scenarios, not automatic signals.
- Swing references use completed daily high/three-day low and prior resistance where available. If no target is established, a calculated 2R scenario is labelled as such.
- The user can edit entry, stop, target, quantity, brokerage and extra execution/cost allowance. Changing quantity immediately changes the loss and reward amounts.
- ₹65 brokerage is applied once for the combined buy and sell. GST is recalculated on that assumption. Delivery adds DP and GST; intraday does not.
- The calculator creates neither broker orders nor journal entries. Existing journals retain their original research rules and saved records, under an optional section. No automatic risk-limit increase was applied.
- Validate with normal, high-loss, negative-net-reward, stale-chart, invalid-number and mobile-layout cases. Confirm no journal writes.

## Step 2 — A small review list (implemented)

Each mode now has its own local list of at most five shares. Save beside a result, open its cached plan and candles, recheck that share plus Nifty, or remove it. A reload keeps the list but marks its contents as references until rechecked. Lists are independent of the existing watchlist, three-share Practice study and paper journals. Notes and cross-device sync remain deferred.

Success check: the user can find yesterday's chosen shares without running another full scan. Quotes and plans must still show their age; saved does not mean current.

## Step 3 — Chart explanations and direction (implemented)

The compact chart shows completed candles and editable entry, stop and target lines. It highlights the plan candle and its previous two candles; tapping a candle shows its OHLC prices. Nearby resistance/support remains a text warning rather than another chart line. Qualified intraday plans now use the strategy's exact levels; other plans are explicitly references. Expanding “Why Buy, Sell or Wait?” explains quote age, pattern, validity, spread, trigger, chase distance, depth and net reward.

Intraday includes a separately versioned bearish pullback research strategy and Buy/Short/Wait filters. Swing remains buy-only. A rejected Buy is never automatically a Short. Existing BUY-only journals cannot record the new short strategy; the calculator remains a paper-review tool. See [review lists and short plans](review-lists-and-short-plans.md) for scope and limitations.

Success check: the user can explain why a level was chosen without interpreting several indicator panels. Do not add indicators merely to produce more green results.

## Step 4 — Data confidence and events (proposed)

Make candle time, quote time, market status and recheck action visible together. Show a missing or discontinuous history as a data issue. Investigate the TECHM discontinuity seen on 1 December against official corporate actions and the broker chart before accepting that history. Keep manual event review until a verified event feed is available. Update the verified exchange calendar before 2027 entries.

Success check: stale prices never look executable, and a feed problem is not mistaken for a failed trading idea. Avoid repeated full scans when a one-share recheck is sufficient.

## Step 5 — Manual paper-plan journal (proposed)

If the user wants to record manually sized plans, add a new versioned journal distinct from the existing rule-based research journals. Require an explicit save, selected quantity, observed entry time/price, and a snapshot of the user's fee assumptions. Permit manual observed exits and actual fees. Store intended levels and actual observations separately; never invent fills from candle highs/lows.

Success check: a saved plan can be compared with the observed outcome, including fees and gaps, without changing old records. A manual plan must not silently bypass or overwrite an existing research strategy's history.

## Step 6 — Review actual outcomes (proposed)

Review paper outcomes by strategy and by whether the user followed or edited the suggested levels. Include net P/L after costs, average win/loss, drawdown, missed entries, skipped days and sample size. Treat the first 20–30 completed examples as an initial workflow review, not proof of profitability. Avoid rankings based on a tiny winning sample.

Success check: identify whether weak outcomes come from the chart rules, execution assumptions, fees, timing or manual changes before altering the strategy. Do not optimise rules on the same few trades used to judge them.

## Step 7 — Visible-app radar alerts (implemented 2 December)

The user's final choice is scanning only while the app is visible. Intraday repeats five minutes after a scan finishes; Swing repeats after fifteen. Both pause while reviewing, hidden or offline. Rate-limited intraday runs stop and back off. Verified directional patterns produce a deduplicated in-app pop-up, always a candidate to review rather than an approved entry. No new paid dependency or background scheduler was added.

The primary screens now lead with radar candidates, searchable eight-row pages and one focused plan. Older journal settings remain optional. See [stock radar workflow](stock-radar-workflow.md) for controls, limits, trader pain points and the next implementation sequence.

## Features to defer

Do not add automatic order placement, guaranteed-profit labels, unexplained AI scores, extra broker accounts, options/leveraged products, or many strategies to the primary screen. The current priority is understandable plans, accurate costs and trustworthy observations.

## Suggested daily routine

1. Choose Intraday or Swing and run one scan at an appropriate time.
2. Review a small number of shares and the reasons; resolve data warnings first.
3. Choose quantity and review the price-loss amount and all-in loss separately.
4. Recheck the current price and events before using a plan. A chart reference is not a fill.
5. Record actual paper observations only through an explicit journal workflow, then review outcomes periodically.
