# Cash mapping and price-display review — 5 December 2026

The 4 December NSE CM file and freshly retrieved Angel master were compared. All 50 Nifty constituents still match. The 29 excluded provider entries comprise:

| Count | Entries | Reason |
| --- | --- | --- |
| 22 | NSETEST symbols | Dummy DUMMYSAN identifiers; not real trading ISINs. |
| 5 | GOYALALUM, HALEOSLABS, NECCLTD, TAKE, THOMASCOTT | EQ regular-market eligibility is zero; a separate BE token is eligible. This EQ-only app does not substitute BE. |
| 1 | DCMFINSERV | CallAuctnInd=4 and regular-market eligibility zero: illiquid call-auction security. |
| 1 | ROML | NSE token 359 is already labelled RAJCC in the latest file; Angel still supplies ROML. |

[NSE/CML/77705](https://nsearchives.nseindia.in/content/circulars/CML77705.pdf) makes ROML → RAJCC effective on 7 December 2026. This is a documented symbol transition, not an arbitrary token replacement. Diagnosis is dated and sourced; it does not grant an alias or entry permission. Keep the old symbol blocked until the current provider master, NSE identity and returned quote agree. A provider master that subsequently supplies RAJCC with the exact NSE fields verifies normally. Never rename historical journals automatically.

## Bank-price evidence

An authenticated production quote/history request on 5 December returned HDFCBANK-EQ token 1333 and ICICIBANK-EQ token 4963. Both matched NSE metadata. Their returned LTPs matched the LAST_PRICE values in the [4 December NSE daily report](https://nsearchives.nseindia.in/products/content/sec_bhavdata_full_04122026.csv): HDFC Bank ₹862.10 and ICICI Bank ₹1,663.00. These are historical observations, not present live-price promises.

The last included 15:10–15:15 research candles closed at ₹866.05 and ₹1,663.60 respectively. Those earlier bars intentionally exclude the closing auction and do not represent the later LTP. The API's `close` means previous-session close, confirmed in [SmartAPI's response documentation](https://smartapi.angelone.in/docs/ResponseStructure): ₹862.00 and ₹1,643.00 in this sample. REST quote prices are already rupees and are not divided by 100 as binary WebSocket prices would be.

Confirmed application fixes:

- The older AppContext quote adapter now retains exchange/token/trading symbol, NSE proof, quality errors and distinct exchange/receipt/trade times. It rejects missing/ambiguous identities and mismatched cash proof. It preserves percentage change separately from absolute rupee change.
- Watchlist/dashboard cards show unavailable values instead of ₹0.00, identify LTP, display exchange time, and age into WAIT without new network calls. Misleading simulated-price and unconditional live-price copy was removed.
- Data Health separates LTP, previous close, bid/ask and the last completed research candle close. Missing bid/ask stays unavailable.
- Scan progress says "Quote requests checked" rather than "Fresh quotes": this is a request counter, not proof that the returned exchange timestamp is current.
- The metadata panel exposes a reason and any supporting circular for each excluded security. No entry guard or paper-account limit was relaxed, and no journal storage format or key was changed.

The user subsequently confirmed that entry/exit prices now display correctly. Their pasted weekend screen shows HDFC's reference entry ₹868.25 versus LTP ₹862.10, and ICICI's reference entry ₹1,664.10 versus LTP ₹1,663.00. Strategy entry, stop and target are proposed levels, not executed prices or LTP. The reported bank mismatch was not reproduced in the authenticated API sample; confirmed display defects were repaired without inventing replacement prices.
