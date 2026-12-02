# Defensive urgency — Nov 30, 2026

Automatic covered-call status is still based on the read-only WTC Options Sheet and a recent Tastytrade underlying-price snapshot. **The urgency level is an observational recommendation**, not an order or live options mark. The currently selected Vertex expiration does not change the actual short-call's DTE or guidance.

## Rule table

| Conditions (as of current Central Time date) | Level | Suggested next action |
|---|---|---|
| ITM with >7 DTE and less than 0.75% ITM | 1 — Watch | Watch challenged strike; do not force a roll |
| ITM with <=7 calendar DTE, or at least 0.75% ITM | 2 — Prepare | Prepare higher-strike UP/OUT roll candidates; minimize added time, prefer credit |
| ITM with <5 calendar DTE | 3 — Decision | Explicit close-versus-roll decision required under the existing share-retention rule |
| ITM at least 1.5% and <=7 DTE | 3 — Decision | Escalate earlier for significant ITM depth |
| ITM at least 3%, **regardless of DTE** | 3 — Decision | Review deep ITM early, even with significant time remaining; not an automatic roll |
| OTM within 0.5% of strike and <=2 DTE | 2 — Expiration review | Near-strike warning, NOT a mandatory roll |
| OTM, not near expiry/strike | 1 — Hold/Watch | Continue position or campaign monitoring |
| Stale price/sheet, ambiguous trade rows | 0 — Verify | Withhold trade suggestion and refresh/reconcile |

At the strike, we count the position as challenged, but **ITM percentage** is zero until underlying moves above the strike. All thresholds are deterministic heuristics for attention; they are **not calibrated probabilities** or substitutes for options extrinsic-value/assignment analysis.

## Current SPY reference case

On November 30, SPY $730.71, short 4 × $729 Dec 7 calls, exactly 7 DTE: **Level 2 — PREPARE TO ROLL — UP/OUT**. The position is about 0.235% ITM. The site advises evaluating alternatives, not placing an order.

## QQQ example — Dec 2, 2026

For the short QQQ $660 Dec 18 call (16 DTE), 3% ITM begins at **$679.80**. With QQQ at $666.77, the page displays **NEXT LEVEL 3 · QQQ ≥ $679.80 (+$13.03) · OR Dec 14 if ≥ $660**. Level 3 calls for a close-versus-roll review, with the actual extrinsic value and dividend exposure still informing the decision.

## Safeguards

- Retain share-ownership priority and never auto-execute.
- Below five DTE and ITM, a **decision is required**, but it can be close or roll; if no attractive credit is available, consider a buyback instead of extending indefinitely.
- New roll terms (strike, expiry, credit, bid/ask, delta, COP, assignment risk, ex-dividend exposure) **cannot be validated** without live options-chain quotes.
- If currently OTM in an active rolled campaign, preserve the existing HOLD/RECOVERY assessment unless near-strike expiration risk justifies a watch.
- No automatic continuous rolls, P&L ledger writes, or modifications to the underlying Vertex entry signals.
- Tests: `tests/options-advice.test.mts`.
