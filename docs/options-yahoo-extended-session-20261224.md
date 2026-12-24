# Yahoo extended-session feed — WTC Options Seller (2026-12-24)

## Data sources / behavior
- Tastytrade continues to have first priority for stock quotes, option prices and DXLink. Yahoo remains an **automatic backup** when Tastytrade cannot provide a quote.
- For Yahoo SPY/QQQ backup equity quotes, request `v8/finance/chart` with 1-minute bars, `includePrePost=true`. Prefer timestamped `meta.preMarketPrice/preMarketTime` or `postMarketPrice/postMarketTime`; if missing, consider only **nonzero-volume** bars inside an actual NYSE premarket or after-hours window.
- Show **REGULAR SESSION / CLOSE** (from Yahoo `regularMarketPrice` or a valid regular-session candle) as the primary equity price. Show the latest verified extended-hours print as a clearly separate secondary quote, with **Central-time timestamp**.
- Reject invalid timestamps, holiday quotes, unknown ticker, contradictory OHLC, and out-of-session candles. A delayed Yahoo quote is not guaranteed to be real time.
- The existing Vertex analytic chart path **continues to use `includePrePost=false`**. Never mix low-liquidity pre/post candles into its VWAP/RSI/price-turn model.
- Next Move remains driven by cash-session close/current regular price, as before. During pre/post session only, if the extended quote's timestamp is at most 20 minutes old, show a **separate extended-hours defensive level preview** (using unchanged Level 1–3 formulas) and the next price threshold. This preview is never a roll recommendation, broker ask, assignment warning or executable signal.
- After 20 minutes the extended quote may remain displayed as **last print / may be stale**, but the level preview is hidden. Sheet reconciliation failures also suppress preview.
- No auto-trading, scraping CNBC, credential changes, polling or background jobs.

## Session boundaries
NYSE cash full session 8:30 a.m.–3 p.m. CT; half-day until noon CT (Dec 24, 2026). Yahoo extended-hours quote windows 3–8:30 a.m. CT premarket, and regular close–7 p.m. CT after hours, subject to valid trading calendar. Overnight/electronic 24h trading is **not** implied or modeled.

## Validation
`tests/yahoo-fallback.test.mts` checks regular-vs-extended source integrity, latest premarket and postmarket quote, 2026-12-24 early close, chart-bar fallback, holiday rejection and that Vertex daily/intraday history still excludes extended hours.
`tests/options-reference.test.mts` checks reference-only level preview, stale-quote suppression, holiday/early-close boundary, and unchanged official regular-session defensive thresholds.
