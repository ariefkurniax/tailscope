# TailScope — Solana Long-Tail Radar

Entry for **Long Tail: a CoinGecko API Hackathon on Solana** (CoinGecko API × Superteam)
- Track: Trading & financial markets
- Submissions close 16 Dec 2026 21:30 UTC (17 Dec 2026 04:30 WIB) · Winners announced 19 Dec 2026
- Prize pool: $125,682 total across 5 tracks (per track: 1st $3,000 USDC + one-year Lite API plan, 2nd $2,000 + Lite, 3rd $1,250 + Lite, 4th–5th Analyst plan) — judged competition, no win guaranteed
- Official listing: https://superteam.fun/earn/hackathon/long-tail/

## What it is

Long-tail Solana tokens are where most retail losses happen: thin liquidity, hype spikes, and no easy way to compare risk. TailScope screens Solana long-tail tokens with **live CoinGecko market data** and a **transparent, auditable risk score**, then lets users test their judgment with **free paper prediction positions** — "will this token beat BTC in 7 days?" — settled against live prices.

- **Live data**: price, market cap, 24h volume, 24h change, distance from ATH via `api.coingecko.com`. Built-in sample data is shown first and is **clearly labelled with a SAMPLE DATA banner**; the banner disappears only when live data loads successfully, and reappears if the live fetch fails or is rate-limited.
- **Transparent risk score (0–100)**: liquidity ratio (24h volume ÷ market cap, up to 35), market-cap tier (up to 25), 24h stability (up to 20), distance from ATH (up to 20). Every input is printed on the card and the formula is shown in the app — anyone can audit the math.
- **Paper predictions**: pick a token, take a free YES/NO position vs BTC over 7 days. Entry prices (token + BTC) are recorded and positions settle from live CoinGecko prices. No funds move; positions live in the browser.
- **Read-only wallet connect**: Phantom connect is read-only and never requests a transaction.
- **Verifiable record**: a settled demo position is anchored to **Solana devnet** via the SPL Memo program (see below), so the result is a public on-chain record anyone can check.

## Run it

Open `index.html` in any browser (or serve the folder with any static host). Press **Refresh live data** to pull live prices from the CoinGecko public API. No build step, no funds, **no API keys in the client** (see `.env.example` — no key is required; it only documents an optional keyed plan for forks of the settlement script). The public endpoint is rate-limited without a key; a registered builder's free Analyst plan raises limits (a production version would call it through a small proxy so the key never ships in the client).

## How Solana is used

- **Read-only wallet connect**: Phantom connect is read-only — the app never requests a signature or transaction, and no funds ever move.
- **On-chain verifiable record**: settled paper positions are hashed (SHA-256 over the position JSON) and anchored to **Solana devnet** via the SPL Memo program, so any result can be checked publicly on the explorer (see the settled JUP vs BTC record below). Devnet only, test SOL.
- **Solana-native scope**: the screened universe is Solana long-tail tokens; positions are token-vs-BTC predictions settled from live prices.

## Screenshots

![Token grid with transparent risk scores](screenshots/1-token-grid-risk-scores.png)
![Paper position and devnet-anchored proof](screenshots/2-paper-position-proof.png)
![Live CoinGecko data view](screenshots/3-live-data-top.png)

## Verifiable devnet record

A settled demo paper position (**JUP vs BTC, 7 days**) was computed from live CoinGecko prices (entry = CoinGecko price 7 days before settlement, settle = live price at settlement):

- Entry: JUP $0.2367 · BTC $59,535
- Settlement: JUP $0.1933 · BTC $43,955 → JUP −18.33% vs BTC −26.17% → relative **+7.84pp** → **YES wins**
- Position SHA-256: `861a9d9b3caacc6e2311bdf9036e2dbf9c9fb2ada6ff61e29ad0e29f691c9fa7`
- Solana devnet memo transaction: https://explorer.solana.com/tx/5cedzT65aeu8qCX5G8GLPfbaYErJ7dizQzMrspFh3tvwwim6QfHZ9JLrSD4VowiBT99VbZ7s4EnxBLs1eiJfbVEH?cluster=devnet

The memo contains the position hash; recomputing SHA-256 over the published position JSON must match. Devnet only — test SOL, no real funds. Reproduction scripts (settlement from CoinGecko + devnet memo anchor) are described in the submission package.

## Demo video

A 88-second demo video (screen recording + English voiceover and subtitles) walks through: the long-tail risk problem → live CoinGecko refresh and the transparent risk score → watchlist + paper position → settlement and the devnet verifiable record → closing. Watch it here: https://ariefkurniax.github.io/tailscope/demo.mp4 (also in this repo as `demo.mp4`).

## How CoinGecko API is used

- `GET /api/v3/coins/markets` — live price, market cap, 24h volume/change, ATH distance for the Solana token set + BTC settlement price.
- `GET /api/v3/coins/{id}/market_chart` — 7-day-ago entry prices for the settled demo position.
- Sample fallback data is labelled in the UI whenever live data is not loaded.

## Tech

Single-file HTML/JS app (`index.html`), no build step, no keys in the client, no funds moved. Settlement + anchoring scripts run in Node (`@solana/web3.js`, SPL Memo program `MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr`) against Solana devnet.

## Honesty notes

- The risk score is a screening aid, **not financial advice**; the formula is shown in the app.
- Paper positions move no funds. Wallet connect never requests a transaction.
- The $84,240 API-plan figure is CoinGecko's valuation, not cash.
- This is a judged hackathon entry; no prize is guaranteed.

## License

MIT — see `LICENSE`.

## Data credit

Market data by CoinGecko (api.coingecko.com).
