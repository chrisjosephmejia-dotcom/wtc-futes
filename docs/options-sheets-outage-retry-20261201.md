# Options Seller — transient Google Sheets recovery

**Incident: 2026-12-01.** At 19:26 UTC the production authenticated `/api/positions` GET completed with HTTP 200. At 20:00 UTC it returned HTTP 503 after Google Sheets `values:batchGet` responded HTTP 500. The independent Tastytrade stock quote feed still worked. This was not a UI routing or service-account-login failure.

## Changes

- Retry Google Sheets `429/500/502/503/504`, selected transport errors and invalid successful JSON up to **three** attempts with bounded **250/750 ms** backoff; no retry for `403` or `404`.
- Distinguish temporary upstream outages from actual service-account Viewer permission failures in the error message.
- Keep the most recent **in-memory only** authenticated spreadsheet snapshot visible if a refresh fails, but label **PREVIOUS SNAPSHOT / DATA CHECK** and withhold actionable position advice. The previous snapshot is not persisted in localStorage, cookie, or server storage.
- A new successful read clears the failure warning and re-enables evaluated recommendations; a 401 clears authenticated positions.
- No changes to Google credentials, Spreadsheet P&L, live trading rules, or option quote calculation.

## Validation

`tests/sheets-retry.test.mts` exercises an initial 500 followed by success, repeated 429/503s, persistent 500, permission errors, transport timeouts, and invalid JSON responses.

The live endpoint still requires its existing private session cookie. An anonymous HTTP 401 smoke test confirms the auth guard, not an authenticated Google read. Full connection verification requires clicking **Refresh sheet** from a signed-in browser after production deploy.
