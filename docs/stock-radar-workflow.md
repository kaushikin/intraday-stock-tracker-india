# Simple stock radar and visible-app scanning

Updated 2 December 2026. The user chose scanning only while the app is open after asking about background API usage. This release introduces no scheduler, push subscription, paid service or broker order. Existing Gold Petal alerts are separate and unchanged.

## Daily use

1. Open Scan and choose Intraday or Swing. Intraday now has **Morning** and **Afternoon · Paper**. Run one scan, or press **Start auto**.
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
3. Use the new outcome journal for explicitly observed paper entries, exits and charges. Never invent fills from a candle touching a level.
4. Review a meaningful forward sample before tuning strategy rules. Initial 20–30 examples are workflow evidence, not proof of a reliable edge. Do not optimise and evaluate on the same small sample.
5. Add verified event context and exposure summaries. Defer automatic order placement, more indicators, AI confidence percentages and paid feeds until a measured limitation justifies them.

## Sources

- [MDN Page Visibility API](https://developer.mozilla.org/en-US/docs/Web/API/Page_Visibility_API): visibility events and background timer limitations. The implementation deliberately does not promise locked-phone scanning.
- [SEBI's July 2024 cash-intraday study](https://www.sebi.gov.in/reports-and-statistics/research/jul-2024/study-analysis-of-intraday-trading-by-individuals-in-equity-cash-segment_84946.html): relevant evidence for treating trading frequency, losses and transaction costs as product concerns. It does not estimate this app's performance.

## Practical-trading audit — 2 December 2026 (before this update)

The user confirmed **Angel One** as the execution broker and wants **morning and afternoon** coverage. Quantity and loss planning remain manual. The ₹65 round-trip brokerage setting remains the user's assumption, not a verified account tariff. Intraday and Swing review lists stay separate. No additional background scanner, paid feed, broker order or new strategy was enabled during this audit.

### What the data can establish

The current quote adapter retains the best bid/ask and quantities, prices, exchange/receipt times and instrument tick size. It does not retain an order-by-order history, participant identities, or the trader's actual fills. Five-minute candles and a top-of-book snapshot cannot establish that an operator deliberately targeted a stop. A wick through a level followed by a reversal is an observation; intent is unknown.

Treat suspected stop-outs as measurable outcomes: record the level, candle close, spread, quote age, intended entry, actual paper assumption, adverse/favourable movement and time of day. Do not introduce an “operator detected” label, a guaranteed safe stop or an unsupported accuracy percentage.

### Match between practical problems and this implementation

| Scenario | Current coverage | Next useful change / limit |
| --- | --- | --- |
| Old price mistaken for a live opportunity | Exchange and receipt timestamps must pass the 30-second check; saved results are references | Make the data age and next action prominent. A fresh snapshot still cannot guarantee the later fill. |
| Alert arrives after price has moved | Candle expiry, trigger, already-hit levels and chase-distance checks | Measure scan-to-review delay. Five-minute polling can miss short-lived moves; do not describe it as continuous monitoring. |
| A narrow stop lies inside normal movement | Stops are tied to the pattern with a tick buffer | Add recent-range/volatility context and compare stop distance with it in paper tests. Do not automatically widen an existing stop or increase quantity. |
| A breakout reverses immediately | Completed candles, stock/index trend and VWAP/EMA pattern rules | Compare confirmation/retest variants on held-out data; additional confirmation can also delay entry and miss trades. |
| Displayed liquidity disappears | Best bid/ask, spread and quantity checks | Add traded-value and repeated-snapshot context if justified. Visible depth is not reserved liquidity and cannot prove absence of spoofing. |
| Fees erase the target | Custom brokerage plus estimated fees, negative net target blocked | **Gap:** assessment currently requires only positive net reward. The phone fixture passed with net reward/risk of 0.93. Highlight weak after-cost reward separately; agree a paper-test threshold before changing eligibility. |
| Market order slips or a limit order never fills | Extra execution reserve is editable; fills are not sent by this calculator | Record unfilled, partial, delayed and slipped outcomes; do not mark a paper trade filled merely because a candle touched the price. |
| Results, corporate actions or sudden news change the setup | Manual event/broker warning only | Add dated exchange announcements and a clearly visible “not checked” state. No event data must never become “no events.” |
| ASM/GSM, trade-for-trade or circuit restrictions | No live verification in the present quote adapter | Add current restriction/price-band sources and broker eligibility. Unknown is not permission to short. Surveillance inclusion is not proof of misconduct. |
| Circuit prevents an intraday exit | No protective execution capability | Explain possible failed exit/auction exposure; broker square-off is best effort, not guaranteed. |
| Afternoon trades behave differently | Intraday currently stops new candidates at 11:15 | Keep the existing morning baseline. Evaluate afternoon data separately with predefined rules and an exit buffer; do not simply widen the timer and claim the morning strategy is validated all day. |
| Several correlated positions lose together | This plan calculator assesses one share | Later show manually declared open exposure and sector concentration; do not invent account positions. |
| Offline phone, stale tab or provider limit | Visibility cancellation, no overlapping runs, cooldown and explicit errors | Keep scans foreground-only. A request already accepted by the server can finish after cancellation. |
| Good-looking examples conceal a losing system | No validated live win-rate or expectancy | Track all candidates and skips, morning/afternoon and Buy/Short separately; include costs, drawdown and adverse movement. |

### Angel One checks that need account confirmation

Angel's public brokerage page currently states a per-executed-order formula, not a flat ₹65 round trip. Match the app against one completed buy-and-sell example from **Account → Trades & Charges**, including taxes and order count. Keep personal identifiers out of the working example. Leave the custom setting unchanged until reconciled. [Angel brokerage documentation](https://www.angelone.in/support/charges-and-cashbacks/brokerage-charges)

There is a material discrepancy in the public square-off guidance checked today: the support page states 15:15 for equity, while the risk policy distinguishes cash stocks with F&O eligibility at 15:10 and other cash stocks at 15:25. Do not hard-code one universal deadline from these conflicting pages; confirm the applicable in-app/product rule and use an earlier manual review buffer. [Support](https://www.angelone.in/support/your-orders/square-off), [Risk policy](https://www.angelone.in/riskpolicy)

Exchange surveillance and price-band restrictions must be treated as current inputs, not timeless strategy constants. [NSE ASM framework](https://nsearchives.nseindia.com/web/sites/default/files/inline-files/FAQs%20-%20Additional%20Surveillance%20Measure%20%28ASM%29_5.9.25.pdf). SEBI also issued an October 2026 warning about invitation-only WhatsApp stock tips; channel popularity or claims of operator access are not evidence of trade quality. [SEBI, 22 October 2026](https://www.sebi.gov.in/media-and-notifications/press-releases/oct-2026/caution-to-investors-against-stock-tips-offered-through-invitation-only-whatsapp-groups_105389.html)

### Implementation sequence proposed after this audit

1. Reconcile Angel charges and deadlines; improve the distinction between a radar candidate, an eligible paper setup and a weak after-cost scenario.
2. Add a compact risk section with spread/depth, volatility context, event-check status and restriction-check status. Keep detailed explanations collapsed. Missing critical data must remain visible.
3. Create an explicit paper-research variant for afternoon data with its own version and reporting. Preserve the current morning strategy as the comparison baseline.
4. Replay historical sessions chronologically using only information available at each decision. Include gaps, missing/stale bars, wide spreads, rejects and ambiguous stop/target ordering. Separate tuning data from evaluation data.
5. Forward-test on varied sessions. An initial 20–30 observations can find workflow faults; they do not establish an edge. Measure net expectancy, drawdown, signal count, skipped setups, time-to-review and intended-versus-observed prices before making performance claims.
6. Reuse existing candle/quote calls where possible, cache slower-changing reference data and recheck only a selected share. Verify each provider's limits and data-use terms before expanding collection. Do not add a paid service merely to fill the dashboard.

### Phone checks performed in this session

Both synthetic Buy and Short alerts were exercised on the connected iQOO phone, with a visible TEST DATA banner and isolated browser origins. Auto start, plan opening, review pause, five-minute cooldown display, same-pattern deduplication, save interaction and the no-horizontal-overflow check passed. Hiding Chrome cancelled a scan; fixture request count remained unchanged during the subsequent eight-second observation. The five-minute repeat interval itself was not waited through on the phone in this session.

The real production page correctly waited outside entry hours. A single SBIN recheck returned a previous-session quote (₹1,135.70, 1 December 16:08:11 IST), not a current entry. SBIN was saved as a bookmark without an available chart snapshot; the existing HDFCBANK reference was retained. Reload/preservation and final device-setting restoration are recorded separately in the session's phone-verification report when the USB connection is available. These checks prove UI behaviour, not trading profitability.


## Released afternoon and after-cost update — 2 December 2026

- Morning remains 09:45–11:15 IST. Afternoon paper research uses **13:00–14:45 IST** on verified regular sessions. These are test settings, not claims of profitable hours. Afternoon uses separate strategy versions, report storage, five-share review list, cooldown, alert identities and paper plan log. It does not activate the morning BUY-only journal.
- Both directional patterns require a fresh completed pullback, stock and Nifty trend alignment, target room, current tick data and fresh quotes. Afternoon expiry is clipped at 14:45. Morning candles cannot become afternoon setups. Swing remains unchanged except the shared stronger cost assessment.
- The review now shows **WAIT** when net target gain is no greater than total planned loss (price loss plus stop charges and the user’s reserve). It warns below 2× net reward/risk, and separately when costs/reserve consume at least 25% of gross reward. These are paper-review guardrails, not calibrated profitability thresholds. No quantity, stop or target is changed to force a pass.
- The ₹65 combined brokerage remains a custom assumption plus estimated taxes. Users choose quantity. Costs compare entry/exit scenarios, not actual execution or an Angel account tariff.
- **Save paper plan** is explicit, available only after current chart/quote/cost checks, and revalidates at click time. It saves a `PLANNED` record, never a fill or realised profit. The log shows latest 10 and exports all up to 100 records. It requires browser Web Locks, merges from current storage, deduplicates the same pattern and refuses corrupt data without overwriting it. Morning and Swing records are untouched.
- Automatic scans remain off by default, every five minutes after completion, ten minutes after feed failures. They pause while reviewing, offline or hidden; leaving the route aborts browser scanning. No background schedule, push subscription, new paid feed or broker-order endpoint was added.

### Validation

220 automated tests passed, including independent afternoon Buy/Short patterns, session boundaries/holidays, stale feeds, net-reward comparisons, separate storage, paper-save deduplication and no journal writes from scanning. Next production build passed. A browser mobile-layout walkthrough verified auto start, candidate pop-up, review pause, the 0.93× case becoming WAIT, explicit plan saving, review-list persistence after reload, and Morning opening with auto off and its own list. The browser reported 487 CSS pixels with no horizontal overflow under a requested 390×844 viewport override. All UI-test prices were synthetic; no broker orders or live paper fills were sent.

The phone itself remains unverified for this release until USB is restored. macOS currently enumerates the hub and peripherals but no Android phone; ADB’s device list is empty. The previous temporary screen-awake setting still needs restoration to `stay_on_while_plugged_in=0` when the phone reconnects.

## Nifty and Bank Nifty CE / PE paper review — 2 December 2026

Open **Scan → CE / PE**, choose the index, then press **Check CE / PE**. Review one of the nearby contracts, enter your own stop premium, target premium and whole lots, inspect the chart and after-cost result, confirm your review and save a paper plan. CE and PE are both option purchases; PE is not an option short sale. This page makes no broker request until explicitly refreshed, and it has no automatic scan or order placement.

The existing Angel connection supplies the actual contract symbol, expiry, lot size, tick, freeze quantity, premium, timestamps and depth. The nearest two available expiries and three nearby strikes keep the list small. Expiry-day contracts are excluded. Index direction uses completed 5-minute and 15-minute trends as context, not a validated option entry strategy. No IV, Greeks, event feed or confidence percentage is implied. Time decay and volatility can reduce the premium despite a favourable index move.

Paper review is limited to 09:45–14:45 IST on verified regular sessions. Missing/stale quotes, inconsistent contract identity, insufficient depth, invalid tick/whole-lot sizing, wide spreads, chasing and weak after-cost reward produce explicit WAIT reasons. A saved record is PLANNED, never an assumed fill. The separate options journal revalidates at save time, preserves corrupt records for recovery, deduplicates the same contract/index bar and exports up to 100 records. Stock and swing records are unchanged.

Charges use the user's custom ₹65 combined brokerage plus estimated option taxes/fees and an editable execution reserve. This is not a confirmed Angel account tariff. Option sell-premium STT is 0.15%; exchange charges are 0.0355299% of premium each side plus 0.0000001% IPFT, with SEBI fees, buy stamp duty and applicable GST. Exercise/expiry settlement and additional orders are excluded. Sources: [NSE March 2026 transaction-fee circular](https://nsearchives.nseindia.com/content/circulars/FA73061.pdf), [NSE April 2026 STT circular](https://nsearchives.nseindia.com/content/circulars/FATAX73524.pdf), [Angel charges](https://www.angelone.in/exchange-transaction-charges).

### Verification

232 automated tests and the production build passed. Four targeted UI tests also passed after the last stale-header/cooldown-label adjustment. On the actual connected phone, isolated synthetic CE and PE reviews showed the chart and charges, blocked a weak after-cost plan, saved two explicit paper plans and preserved them after reload. The 420-CSS-pixel viewport had no horizontal overflow. These tests establish workflow behaviour, not live trading accuracy. Production feed checks and device cleanup are recorded in the release report.

The phone subsequently reconnected over wireless debugging. The earlier afternoon release's phone checks and preservation of existing records were completed separately; the disconnected-device paragraph above is a historical release-stage note.

## Manual outcome journal and clear decisions — 2 December 2026

The main review now leads with **Buy**, **Short** or **Wait**, one reason, entry/stop/target and the estimated net result for the user's chosen quantity. Why-checks, charts and full charge calculations are expandable. Scan rows remain candidates; they are not instructions to place an order. Data failures and stale quotes remain Wait with a refresh reason.

**Save paper plan → Outcome journal → Record paper entry → Record paper exit** is the new manual workflow. Entry requires the observed price, user-chosen quantity and IST time. Exit requires the observed exit, explicit total round-trip charges, time and reason. A plan can instead be skipped with a reason. An open entry or closed result can be corrected; previous observations stay in correction history. Only closed records contribute to the net-result total. Buy and Short calculations use the correct direction and subtract charges exactly once; the old estimate/reserve is not charged again.

Morning, Afternoon, Swing and CE/PE have separate filters and retained strategy identities. The existing afternoon/options PLANNED records are read without migrating or overwriting their originals. Existing rule-based research journals remain separate. All data is browser-local; export and validate a backup before changing devices or clearing browser storage. Restore merges identical records and refuses conflicting observations, corrupt data, impossible timestamps and invalid whole-lot option quantities. Storage failures preserve existing records. The size limit is 5 MB; a combined backup is validated before download.

No automatic fills, partial-exit accounting, broker order, background stock scan or new paid service is introduced. The journal records the user's observations; it does not verify actual brokerage fills. Price gaps and execution differences can exceed the planned loss. The custom ₹65 brokerage estimate still needs reconciliation with the user's Angel contract note.

Validation: 250 automated tests and the production build passed. The actual connected phone completed an isolated synthetic Buy plan, observed entry, entry correction, explicit exit and charges, and reload. ₹70 gross minus ₹90 total charges correctly showed a ₹20 loss. Blank charges were rejected; the 420-CSS-pixel screen had no horizontal overflow. Browser-native form validation and hiding the candidate popup during review were fixed after the first phone pass. Real user records were not used for test entries. Production and cleanup evidence is kept in the release report outside the repository.
