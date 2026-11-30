# Position-aware action guidance — Nov 30, 2026

Read-only recommendations for WTC Options Seller.

## How guidance is generated
- Uses the authenticated Google Sheets **open-call record** and historical roll campaign.
- Uses the website's existing SPY/QQQ **underlying equity quote**, including its timestamp and freshness check.
- Does **not** have a live executable option ask, actual option delta, implied probability of profit, available replacement options, or brokerage order status.
- Labels actions as conditional suggestions. Never sends trades or modifies Google Sheets.

## Current QQQ example
On Nov 30 the live ledger shows one QQQ Dec 18 $660 call and a three-leg (two-roll) defensive campaign. The user's screenshot captured QQQ at $656.23 (0.57% below strike) with 18 calendar DTE.
- Suggested next action: **HOLD / MONITOR** rather than extend again automatically.
- Cumulative net premiums after completed buybacks, before closing the open call: $753.80.
- Campaign roughly breaks even if the entire open-call buyback costs no more than $753.80 (about $7.53/share for one contract, before future execution fees).
- 70% profit capture on the current leg initially sold for $16.58/share corresponds to a buyback of about $4.97/share.
- These are thresholds, **not current market quotes**.

When the price crosses the strike, present **PLAN DEFENSE / WATCH**, becoming **PRIORITY DEFENSE REVIEW** when five or fewer calendar days remain. Show possible UP/OUT considerations, but not fabricated net credits. At a drop below the strike with plenty of time, remain **HOLD / MONITOR** (or STRIKE WATCH), with conditional DOWN/IN analysis as the stock weakens. A defensive status alone never triggers a roll.

With invalid/stale sheet or stock quote, show **VERIFY / REFRESH**, not a trade recommendation.

## Later enhancement
To issue a real "CLOSE", "ROLL UP/OUT", or "ROLL DOWN/IN" recommendation with an executable credit and 75%+ COP, first obtain verified current quotes for the exact open contract and proposed replacement contracts, including expiration, bid/ask, option multiplier, time and fees. Compare campaign-level economics and strike retention; do not infer a trade from underlying price alone.
