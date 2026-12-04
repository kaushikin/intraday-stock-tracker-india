# NSE cash verification

Cash quotes carry an exact comparison against the NSE CM security file. New cash plans and observed entries require current matching evidence. Quote ages, session windows, candle checks and the paper-account limits remain independent gates. No journal schema or storage key changed.

Sources reviewed on 5 December 2026:

- [NSE/MSD/60315](https://nsearchives.nseindia.com/content/circulars/MSD60315.pdf): daily MII security-file publication.
- [NSE/CMTR/73927](https://nsearchives.nseindia.in/content/circulars/CMTR73927.zip), PART-D.xlsx, Annexure 10: column mapping; Annexure 1: field meanings.
- [NSE/CMTR/68176](https://nsearchives.nseindia.com/content/circulars/CMTR68176.pdf): normal-market versus SME/call-auction eligibility.
- [NSE/CMTR/67133](https://nsearchives.nseindia.com/content/circulars/CMTR67133.pdf): security-file tick sizes.

Comparison binds NSE exchange, token, symbol plus EQ series, one-share board lot and tick (BidIntrvl / 100, rupees). NSE supplies the ISIN; Angel's cash master does not supply one, so the provider comparison does not claim a second-source ISIN match. The health panel additionally cross-matches all 50 constituent ISINs against the official Nifty 50 constituent CSV.

Admission is PrtdToTrad 0 (listed) or 1 (permitted), not 2 (BSE listed). Require ElgbltyNrmlMkt=1, CallAuctnInd=1, DelFlg=N and a non-suspended documented session state (1, 2, 4, 5 or 6). State 6 means price discovery, not suspension; the EOD master is not an intraday market-open signal. Dummy NSETEST securities with DUMMYSAN identifiers are excluded.

Only today's file or, on HTTP 404, the immediately preceding verified trading session is accepted. Preserve the actual file date, source, fetch time and SHA-256. No fallback on permission errors, throttling, malformed CSV, invalid gzip or timeout. A successful file is cached for five minutes; failures for one minute. Neither success nor failure crosses an IST date. Refresh failures cannot re-use an expired success. Provider metadata has its own daily cache and is never mutated with exchange evidence.

Indices are not EQ cash securities. Nifty and Bank Nifty retain exact Angel quote-identity checks and an explicit index-reference label. They are never marked as verified in the cash security file. CE/PE retains the separate NSE derivatives comparison.

Tests cover exact and conflicting metadata, suspended/dummy/non-EQ exclusions, malformed files, download/date boundaries, cache failures, index exclusion, display warnings and rejection of an unverified observed entry without changing journal bytes. Production verification must also check Nifty 50 coverage, a real quote/history sample, the deployed revision, authentication and unchanged paper limits.
