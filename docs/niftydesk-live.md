# Niftydesk live workspace

Niftydesk is served at `/niftydesk` inside the existing private Vercel app. It reuses the existing authenticated server-side Angel One adapter, shared request budget, strict cash/option validation and explicit paper journals. No credentials are copied into the browser or a new hosting provider.

Routes: `/niftydesk`, `/niftydesk/afternoon`, `/niftydesk/swing`, `/niftydesk/options`, `/niftydesk/journal`, `/niftydesk/health`, `/niftydesk/guide`. The login return path is restricted to explicitly recognized internal workspace destinations. Existing classic routes remain available. Niftydesk links preserve mode query parameters and journal identity.

The shell disables the generic background polling provider. Existing visible-app scan scheduling remains opt-in; options remain manually refreshed. The health endpoint exposes presence booleans and public session/release metadata only, makes no broker request, is uncached, and stays behind the existing authentication middleware.

Niftydesk uses the existing browser/origin paper journals. The separately downloaded static prototype's `niftydesk_demo_journal_v1` is neither imported nor displayed. No migration or production test entries are performed. Existing outcome correction history and export/restore remain supported.

Provider quote identity, real-date parsing, metadata schema, lot/tick/freeze fields, exact contract selection, missing history, stale underlying, cross-tab save-time checks, and after-cost constraints are supplied by the integrity engine. Master data is labelled provider-only unless separately verified; no independent NSE verification is fabricated.

Verification: existing suite plus dedicated workspace route mapping, no-secret configuration response and middleware tests; TypeScript/build; local browser login return, options navigation, status behavior and width check. Production checks are recorded separately. Live Angel quotes may succeed while strategy review remains WAIT because required history is incomplete. Do not loosen gates to force entries.

No broker order endpoint was introduced. The workspace remains paper research, not a profitability claim. The reviewed calendar currently covers 2026; unverified future years are blocked.
