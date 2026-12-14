# TailScope v2 — Solana Long-Tail Radar

Entry for **Long Tail: a CoinGecko API Hackathon on Solana** (CoinGecko API × Superteam)
- Track: Trading & financial markets
- Submissions close **15 Dec 2026, 23:59 UTC (16 Dec 2026, 06:59 WIB)** — per the sponsor's builder email; results 22 Dec 2026
- Prize pool: $31,250 USDC + CoinGecko API plans worth $90,432 + 8 Seeker phones across 5 tracks / 25 winners — judged competition, no win guaranteed
- Official listing: https://superteam.fun/earn/hackathon/long-tail/

## What v2 adds over v1

v1 scored Solana long-tail tokens from a single 24h snapshot (liquidity ratio, size, 24h stability, ATH distance). That misses what actually hurts long-tail holders. **v2 uses the CoinGecko Analyst plan** to measure it:

- **30-day realized volatility & max drawdown** from daily closes (`market_chart?days=30`, plus `ohlc?days=30` candle coverage) — a token calm for 24h but down 50% in a month no longer scores as "stable".
- **Solana DEX exit liquidity**: Raydium/Orca ticker depth (cost to move price ±2%, `tickers?depth=true`) — can you actually exit, and at what slippage?
- **FDV dilution risk**: fully-diluted valuation ÷ market cap — unlock overhang made visible.
- **7d/30d trend context** (`markets?price_change_percentage=24h,7d,30d`) and a 30d sparkline per token.
- **Fresh-pool discovery**: trending Solana pools (`onchain/networks/solana/trending_pools`) with a thin-reserve + hot-move trap flag.

Verified effect on the refreshed 14 Dec 2026 Analyst snapshot (same inputs, v1 vs v2): JTO 64 → 49 (129% annualized vol, 49.9% drawdown), DRIFT 55 → 42 (151% vol, only $505 of ±2% Raydium/Orca DEX depth, vs $65,296 for ORCA and $52,493 for KMNO), TNSR 49 → 44 (no Raydium/Orca depth), BONK 53 → 52; HNT 33 → 45 (v1 over-penalized one 24h move). Risk band changed for 3 of 12 tokens. Reproduce with `node scripts/test-v2.mjs` and `node scripts/render-test.mjs` (both pass on this snapshot).

## Key safety architecture

The Analyst API key **never ships in this repo or the front-end**:

- `scripts/analyst-snapshot.mjs` runs server-side (builder machine), reads `COINGECKO_PRO_API_KEY` from the environment, and writes `data/analyst-snapshot.json` containing **derived metrics only** — no key, no key-bearing URLs.
- The public demo (`index.html`) loads that snapshot JSON. Without it, the demo falls back to the CoinGecko **public** API with clearly labelled fallbacks, and built-in sample data is always banner-labelled as SAMPLE DATA.
- `.env.example` documents the variable name only. Real keys live outside the repo.

## Risk score v2 (0–100, higher = lower risk)

Four auditable blocks of 25; every input is printed on the card:

- **Liquidity (25)** = min(15, (24h volume ÷ market cap) × 150) + DEX depth tier (≥$500k → 10, ≥$100k → 8, ≥$25k → 6, ≥$5k → 4, >$0 → 2, none → 0). Documented exception: SOL is the quote asset on Solana DEXs (no SOL-base Raydium/Orca tickers), so >$1B assets with zero DEX markets count depth as 8 (not-applicable).
- **Volatility (25)** = clamp(25 − annualized 30d realized vol ÷ 10 − 30d max drawdown ÷ 12, 0, 25).
- **Size & dilution (25)** = market-cap tier (>$1B → 15, >$200M → 11, >$50M → 7, else 3) + FDV ratio (≤1.2 → 10, ≤2 → 7, ≤4 → 4, else 1; missing → 5).
- **Trend (25)** = clamp(18 + 30d change ÷ 4, 0, 18) + clamp(7 + ATH change ÷ 15, 0, 7).

Bands: ≥60 lower risk · 40–59 medium · <40 high. Screening aid, **not financial advice**.

## Run it

```bash
# 1) (Optional, builder-side) refresh the Analyst snapshot — key stays in your shell env:
COINGECKO_PRO_API_KEY=... node scripts/analyst-snapshot.mjs
# 2) Serve the folder (fetch of the snapshot JSON needs HTTP, not file://):
python3 -m http.server 8000   # then open http://localhost:8000
# 3) Verify scores + key-leak scan:
COINGECKO_PRO_API_KEY=... node scripts/test-v2.mjs
```

No build step, no funds moved. **Refresh live prices** overlays current public CoinGecko prices on top of the snapshot inputs.

## Execution — how to run and verify

- **Live demo (no key needed):** https://ariefkurniax.github.io/tailscope/ — loads a bundled, key-free Analyst snapshot of derived metrics (refreshed 14 Dec 2026). The snapshot date is shown in the app; if live data cannot load, sample data is clearly labelled with a banner, and "Refresh live prices" overlays current public CoinGecko prices.
- **Run locally:** serve the folder with any static host (e.g. `python3 -m http.server`) and open `index.html`. No build step, no funds, no API key in the client.
- **Refresh the snapshot with your own key:** run `node scripts/analyst-snapshot.mjs` with your own CoinGecko Analyst key in the environment (see `.env.example`). The key is used only by the build script on your machine and is never shipped to the browser. Never commit a real key — a leaked hackathon key means disqualification.
- **Verify the score:** every score input (30d volatility, max drawdown, ±2% DEX depth, FDV dilution, 7d/30d trend) is printed on each token card and the full formula is shown in the app, so any score can be recomputed by hand. `node scripts/test-v2.mjs` checks score ranges and scans for key leakage.
- **Verify the on-chain record:** recompute SHA-256 over the published settled-position JSON and compare it with the memo in the Solana devnet transaction linked under "How Solana is used".

## How Solana is used

- **Solana-native risk inputs**: Raydium/Orca DEX depth and on-chain trending Solana pools are first-class score/discovery inputs, not decoration.
- **Read-only wallet connect**: Phantom connect is read-only — never requests a signature or transaction.
- **On-chain verifiable record**: a settled paper position (JUP vs BTC, 7d: entry JUP $0.2367/BTC $59,535 → settle JUP $0.1933/BTC $43,955, relative +7.84pp, YES wins; SHA-256 `861a9d9b3caacc6e2311bdf9036e2dbf9c9fb2ada6ff61e29ad0e29f691c9fa7`) is anchored to Solana devnet via the SPL Memo program: https://explorer.solana.com/tx/5cedzT65aeu8qCX5G8GLPfbaYErJ7dizQzMrspFh3tvwwim6QfHZ9JLrSD4VowiBT99VbZ7s4EnxBLs1eiJfbVEH?cluster=devnet (devnet only, test SOL).

## How CoinGecko API is used

Analyst plan (`pro-api.coingecko.com/api/v3`, header `x-cg-pro-api-key`, server-side only):

- `GET /coins/markets?price_change_percentage=24h,7d,30d` — prices, caps, FDV, 7d/30d trend
- `GET /coins/{id}/market_chart?days=30` — daily closes → realized vol, drawdown, volume trend, sparkline
- `GET /coins/{id}/ohlc?days=30` — candle coverage check
- `GET /coins/{id}/tickers?exchange_ids=raydium,orca&depth=true` — Solana DEX ±2% depth & spreads
- `GET /onchain/networks/solana/trending_pools` — fresh-pool discovery

Public fallback (`api.coingecko.com/api/v3/coins/markets`) keeps the demo live without a key; fallback inputs are labelled on each card.

## Built during the hackathon window (1–15 Dec 2026)

- **1–6 Dec (v1)**: single-file Solana long-tail radar — live public CoinGecko prices, transparent 24h-snapshot risk score, paper "beat BTC in 7 days" positions, read-only Phantom connect, and a settled JUP-vs-BTC position anchored to Solana devnet. Demo video recorded 6 Dec.
- **8 Dec (v2, this update)**: CoinGecko Analyst integration — server-side snapshot builder (`scripts/analyst-snapshot.mjs`), 30d realized-volatility/drawdown scoring, Raydium/Orca DEX depth, FDV dilution risk, 7d/30d trend + sparklines, on-chain fresh-pool discovery, v1-vs-v2 verification tests (`scripts/test-v2.mjs`), and a Solana screening research brief from live Analyst data.

## Honesty notes

- Risk scores are a screening aid, not financial advice; the full formula is in the app and above.
- Paper positions move no funds; wallet connect never requests a transaction.
- DEX depth covers Raydium/Orca tickers returned by CoinGecko; CEX depth is not measured (SOL handled by the documented quote-asset exception).
- The API-plan dollar figure is CoinGecko's valuation, not cash. Judged competition; no prize guaranteed.

## License

MIT — see `LICENSE`.

## Data credit

Market data by CoinGecko (api.coingecko.com / pro-api.coingecko.com).

## Screenshots (v2, live demo 8 Dec 2026)

![Risk score grid](screenshots/v2-grid.png)

![JTO detail: score blocks + 30d sparkline](screenshots/v2-jto-detail.png)

![Fresh Solana pools with trap flags](screenshots/v2-pools.png)
