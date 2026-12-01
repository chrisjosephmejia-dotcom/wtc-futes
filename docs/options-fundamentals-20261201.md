# WTC Options Seller — Live Option Fundamentals (read-only)

## Data flow
- The existing password-protected `/api/positions` GET reads WTC Options Google Sheets and identifies the single open call in each selected SPY and QQQ account.
- The server creates an **exact OCC call symbol** from the spreadsheet: ticker, expiration, call, strike.
- It requests quotes for the underlying and exact call using Tastytrade `GET /market-data/by-type` under the **existing server-side OAuth grant**, plus dividend metadata via `GET /market-metrics?symbols=...`.
- Responses are **never public**, are not cached in browsers, and include no OAuth secrets. No order endpoints or trade writes are involved.
- Missing, stale, mismatched, crossed or implausible quotes become **unavailable**, never zero time value.
- Refresh is manual. The website never represents an old quote as live.

## Values displayed (per share)
- Intrinsic = max(underlying spot − short call strike, 0).
- Extrinsic (indicative) = option midpoint − intrinsic.
- Buyback ask = option offer used to approximate worst displayed touch price, not guaranteed execution.
- Bid-side extrinsic is additionally examined for dividend-related early-exercise incentives. The bid, ask, extrinsic range, indicated dividend and date are expandable details.
- These are per-share numbers; 100-share contract multiplier must be applied to estimate dollars per contract.

## Fundamental recommendation overlay
The existing 1/2/3 ITM depth / DTE levels remain unchanged. A verified, time-aligned quote showing meaningful extrinsic value is explicitly labeled a **time-value buffer**: ITM alone is not an instruction to roll.

When ALL of the following occur, the site escalates to **DIVIDEND / ASSIGNMENT REVIEW** (Level 3, decision requested; no automatic trade):
- The open short call is ITM.
- Current option and underlying quotes are both fresh (within five minutes), timestamp aligned (within two minutes), and matched to the **exact contract**.
- Tastytrade reports a **future** ex-dividend date within four calendar days and before the call expires.
- Bid-side option extrinsic is less than or equal to the indicated dividend per share.

This is a heuristic for *review*, not a probability or guarantee of assignment. Dividend dates and amounts from market metrics may be estimates: **verify the issuer's declared ex-date and distribution**. If either is unknown, do not assert that dividend assignment risk is absent.

When quote or dividend data is unavailable, retain existing price/DTE decision support and clearly display **Extrinsic unavailable**; do not escalate from guessed numbers.

## Testing
- `tests/option-fundamentals.test.mts`: exact OCC symbols, quote matching, intrinsic/extrinsic math, upcoming dividends, missing/stale/asynchronous quotes.
- `tests/options-advice.test.mts`: assignment-review overlay only with fresh matched data, time-value buffer without forced roll.
- Production deploy after passing GitHub checks and Netlify preview build.

Reference docs: https://developer.tastytrade.com/reference/market-data/getMarketDataByType/ and https://developer.tastytrade.com/reference/market-metrics/getMarketMetricsIndex/
