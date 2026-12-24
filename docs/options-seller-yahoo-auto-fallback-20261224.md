# Yahoo fallback for WTC Options Seller — 2026-12-24

## What works without Tastytrade
- **SPY/QQQ underlying price:** `/api/equity-quote` prefers Tastytrade; on OAuth rejection, quote failure, or timeout it retrieves the most recent Yahoo 1-minute price/chart metadata. The time is exposed and the banner labels it **Yahoo backup**; unlike broker quotes, there is no assumed live bid/ask. The backup can be stale outside the trading session.
- **Historical/intraday analytics:** the Vertex endpoint falls back to Yahoo 1-minute (5-day) and daily (2-year) charts, preserving the formula and history requirements. Yahoo Vertex output is **read-only context**; it cannot confirm a new CC/CSP entry.
- **Recorded short call:** the existing authenticated Sheets reader still determines the exact outstanding strike and expiry. It attempts an exact OCC contract in Yahoo's options chain when Tastytrade is unavailable. Yahoo's OPRA option prices are delayed **at least 15 minutes**, the quote's actual bid/ask timestamp is not verified, and Yahoo's public options API may refuse access. If inaccessible, show **unavailable**, not a made-up value. If available, show approximate mid extrinsic and buyback ask, never a live trading price or dividend-trigger confirmation.
- **Ex-dividend:** the existing issuer calendar fallback remains visible, independent of broker connectivity.
- **Levels:** price-based urgency Levels 1–3 and next-level reference price are unchanged. During an active cash session, a recently timestamped Yahoo equity price can support **review alerts**, not an executable roll suggestion. No automatic orders or live option assignments are inferred.
- **Holiday:** Thursday Dec 24, 2026 NYSE closes at noon CT and Friday Dec 25 is closed; the defense panel does not describe these times as an open cash session.
- **Recovery:** whenever Tastytrade returns healthy data it automatically takes priority again.

## Safety and limitations
- Yahoo's chart and options endpoints are **not contracted, guaranteed APIs** and can return 401, 429 or incomplete candles. A lack of valid price data forces **DATA CHECK**.
- Do not compute a fresh options mark from Yahoo's `lastTradeDate`. That is a last transaction timestamp, not bid/ask quote timestamp. Yahoo option valuation is approximate and never treated as fresh for assignment/rolling escalation.
- Quotes are only reference data. Verify with the brokerage before placing any order.
- Google Sheets authentication, options ledger, buyback targets, campaign logic and all trading permissions are unchanged.

## Tests
`tests/yahoo-fallback.test.mts` validates allowed ticker whitelist, market chart integrity, missing OHLC placeholders, exact contract matching and no fabricated option quotes. Existing WTC defense/Vertex/Sheets tests remain active.
