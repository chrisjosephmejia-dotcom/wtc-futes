# December 23, 2026 — Tastytrade feed interruption

## Evidence
Netlify request logs at approximately 11:05 a.m. CT showed:
- `/api/positions` = 200 (authenticated Google Sheets ledger works).
- `/api/equity-quote?ticker=QQQ` = 500.
- `/api/vertex-signal?ticker=QQQ` = 503.
- The same failed for SPY.

The official Tastytrade status page documented a December 23 service interruption; public reports also described revoked personal OAuth grants. The Netlify **production** environment already has both `TASTY_CLIENT_SECRET` and `TASTY_REFRESH_TOKEN`, so absence is not the obvious root cause. Their values were last changed in October 2026 (masked; NOT accessed or logged here). A revoked grant or temporary upstream service issue can explain both failing feeds.

## Repair
- Both quote and DXLink endpoints now return a safe **machine-readable error code** for failed Tastytrade authorization vs unavailable market data.
- The mobile/desktop UI displays **Tastytrade reconnect needed** only on an authentication rejection or missing credentials. Other outages display **Tastytrade unavailable**.
- On failure, the expiration dropdown and calendar are disabled and the endless **Loading listed expirations** text is replaced with a concise cause.
- Preserve Sheets data and refuse any stale/fabricated Vertex signal.
- No secrets are logged, moved to browsers, emailed, or committed. No order routing was changed.

## Recovering a revoked authorization
1. Confirm Tastytrade itself is available: https://status.tastytrade.com/.
2. On https://my.tastytrade.com/, inspect the existing OAuth grant under **My Profile → API**. If it was deactivated, create a fresh read-only grant.
3. Replace the `TASTY_REFRESH_TOKEN` in the Netlify project's **Production** environment with the new grant. Replace `TASTY_CLIENT_SECRET` only if the OAuth application's secret was also regenerated or changed.
4. Redeploy the Netlify production site if the secret change requires a fresh deploy, then press **Analyze / Refresh**.

Never share the tokens in ChatGPT, screenshots, or GitHub. A successful Netlify build proves the code compiles; it does NOT prove Tastytrade has reauthorized the production grant.
