# Niftydesk live workspace

Niftydesk is served at `/niftydesk` inside the existing private Vercel app. It reuses the existing authenticated server-side Angel One adapter, shared request budget, strict cash/option validation and explicit paper journals. No credentials are copied into the browser or a new hosting provider.

Routes: `/niftydesk`, `/niftydesk/afternoon`, `/niftydesk/swing`, `/niftydesk/options`, `/niftydesk/journal`, `/niftydesk/health`, `/niftydesk/guide`. The login return path is restricted to explicitly recognized internal workspace destinations. Existing classic routes remain available. Niftydesk links preserve mode query parameters and journal identity.

The shell disables the generic background polling provider. Existing visible-app scan scheduling remains opt-in; options remain manually refreshed. The health endpoint exposes presence booleans and public session/release metadata only, makes no broker request, is uncached, and stays behind the existing authentication middleware.

Niftydesk uses the existing browser/origin paper journals. The separately downloaded static prototype's `niftydesk_demo_journal_v1` is neither imported nor displayed. No migration or production test entries are performed. Existing outcome correction history and export/restore remain supported.

Provider quote identity, real-date parsing, metadata schema, lot/tick/freeze fields, exact contract selection, missing history, stale underlying, cross-tab save-time checks, and after-cost constraints are supplied by the integrity engine. Master data is labelled provider-only unless separately verified; no independent NSE verification is fabricated.

Verification: existing suite plus dedicated workspace route mapping, no-secret configuration response and middleware tests; TypeScript/build; local browser login return, options navigation, status behavior and width check. Production checks are recorded separately. Live Angel quotes may succeed while strategy review remains WAIT because required history is incomplete. Do not loosen gates to force entries.

No broker order endpoint was introduced. The workspace remains paper research, not a profitability claim. The reviewed calendar currently covers 2026; unverified future years are blocked.

2026-12-04 feed corrections: option premiums do not use the cash corporate-action gap heuristic. All OHLC, identity, session, continuity, age and depth gates remain. Historical reads share a bounded cache and cancellable in-flight load. At most two exact missing ranges are requested through the existing account-wide Angel budget; conflicts and unresolved holes stay blocked. Final spot and premium quotes are fetched together after history. Provider throttles, including plain-text HTTP 403, propagate as HTTP 429 with a shared minimum 60-second cooldown and no immediate retry.

Session research policy: from 2026-08-03 through 2026-12-04, cash/index indicators use the common 09:15–15:15 continuous window; supplied later auction bars are explicitly excluded after structural validation. Non-CAS shares also use this conservative common research window. NFO options trade to 15:40. From 2026-12-07 the cash/index window ends at 15:30 and non-expiring NFO history ends at 15:45. Expiry-day selections remain prohibited. Original comparison-proof validation remains available for stored historical evidence; storage keys, record schema and restore behavior are unchanged.

Sources: [NSE CAS FAQ v3](https://nsearchives.nseindia.com/web/mediaattachment/2026-10/FAQs_on_Closing_Auction_Session_CAS_in_the_CM_and_changes_in_FO_Segment_ver3_20261023220345.pdf), [SEBI 23843/2026](https://www.sebi.gov.in/sebi_data/attachdocs/oct-2026/1792079571420.pdf). These dated rules do not extend the app's paper-review windows.
