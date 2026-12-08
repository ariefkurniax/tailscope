// TailScope v2 — Analyst snapshot builder (Bee-side only).
// Reads COINGECKO_PRO_API_KEY from the environment. The key is NEVER written
// to the snapshot, the repo, or the front-end. Output: data/analyst-snapshot.json
// with derived risk inputs only, so the public demo works without any key.
//
// Endpoints (CoinGecko Analyst plan, pro-api.coingecko.com/api/v3):
//   GET /ping
//   GET /coins/markets?price_change_percentage=24h,7d,30d
//   GET /coins/{id}/market_chart?days=30        (30d price/volume history)
//   GET /coins/{id}/ohlc?days=30                (30d candles)
//   GET /coins/{id}/tickers?exchange_ids=raydium,orca&depth=true (Solana DEX depth)
//   GET /onchain/networks/solana/trending_pools (fresh Solana pool discovery)

import { writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

const KEY = process.env.COINGECKO_PRO_API_KEY;
if (!KEY) {
  console.error("COINGECKO_PRO_API_KEY is not set. Source the Bee-side env file first; never commit the key.");
  process.exit(1);
}
const BASE = "https://pro-api.coingecko.com/api/v3";
const TOKENS = [
  "solana", "jupiter-exchange-solana", "pyth-network", "helium", "render-token",
  "bonk", "jito-governance-token", "kamino", "raydium", "orca",
  "drift-protocol", "tensor",
];

async function get(path) {
  const r = await fetch(BASE + path, { headers: { "x-cg-pro-api-key": KEY, accept: "application/json" } });
  if (!r.ok) throw new Error(`HTTP ${r.status} for ${path.split("?")[0]}`);
  return r.json();
}
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));

function dailyCloses(prices) {
  // market_chart days=30 returns hourly points; sample one close per day.
  const byDay = new Map();
  for (const [ts, p] of prices) {
    const d = new Date(ts).toISOString().slice(0, 10);
    byDay.set(d, p); // last point of the day wins
  }
  return [...byDay.entries()].sort().map(([date, close]) => ({ date, close }));
}
function realizedVolPct(closes) {
  if (closes.length < 5) return null;
  const rets = [];
  for (let i = 1; i < closes.length; i++) rets.push(Math.log(closes[i].close / closes[i - 1].close));
  const mean = rets.reduce((a, b) => a + b, 0) / rets.length;
  const varr = rets.reduce((a, b) => a + (b - mean) ** 2, 0) / (rets.length - 1);
  return Math.sqrt(varr) * Math.sqrt(365) * 100; // annualized %
}
function maxDrawdownPct(closes) {
  let peak = -Infinity, dd = 0;
  for (const c of closes) {
    peak = Math.max(peak, c.close);
    dd = Math.max(dd, ((peak - c.close) / peak) * 100);
  }
  return dd;
}
function volTrend(volumes) {
  // volumes: [ts, v] hourly. Compare last 7d average vs prior 23d average.
  if (!volumes || volumes.length < 48) return null;
  const now = volumes[volumes.length - 1][0];
  const cut = now - 7 * 864e5;
  const recent = volumes.filter(([ts]) => ts >= cut).map(([, v]) => v);
  const prior = volumes.filter(([ts]) => ts < cut).map(([, v]) => v);
  if (!recent.length || !prior.length) return null;
  const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  return avg(recent) / avg(prior);
}

async function main() {
  const ping = await get("/ping");
  console.log("ping:", ping.gecko_says);

  const markets = await get(
    `/coins/markets?vs_currency=usd&ids=${TOKENS.join(",")},bitcoin&order=market_cap_desc&per_page=50&page=1&price_change_percentage=24h,7d,30d`
  );
  const byId = Object.fromEntries(markets.map((m) => [m.id, m]));
  const btc = byId["bitcoin"];

  const tokens = [];
  for (const id of TOKENS) {
    const m = byId[id];
    if (!m) { console.warn("missing market row:", id); continue; }
    await sleep(300);
    const chart = await get(`/coins/${id}/market_chart?vs_currency=usd&days=30`);
    await sleep(300);
    let ohlc = [];
    try { ohlc = await get(`/coins/${id}/ohlc?vs_currency=usd&days=30`); } catch (e) { console.warn("ohlc failed:", id, e.message); }
    await sleep(300);
    let dex = { markets: 0, depth2pct_usd: 0, best_spread_pct: null, venues: [] };
    try {
      const tk = await get(`/coins/${id}/tickers?exchange_ids=raydium,orca&include_exchange_logo=false&page=1&depth=true`);
      const list = tk.tickers || [];
      dex.markets = list.length;
      dex.venues = [...new Set(list.map((t) => t.market?.name).filter(Boolean))];
      let depth = 0, spread = null;
      for (const t of list) {
        depth += (t.cost_to_move_up_usd || 0) + (t.cost_to_move_down_usd || 0);
        if (typeof t.bid_ask_spread_percentage === "number") spread = spread === null ? t.bid_ask_spread_percentage : Math.min(spread, t.bid_ask_spread_percentage);
      }
      dex.depth2pct_usd = Math.round(depth);
      dex.best_spread_pct = spread;
    } catch (e) { console.warn("tickers failed:", id, e.message); }

    const closes = dailyCloses(chart.prices || []);
    // Downsampled 30d price series for the front-end sparkline (daily closes).
    tokens.push({
      id,
      symbol: (m.symbol || "").toUpperCase(),
      name: m.name,
      current_price: m.current_price,
      market_cap: m.market_cap,
      fully_diluted_valuation: m.fully_diluted_valuation ?? null,
      total_volume: m.total_volume,
      price_change_percentage_24h: m.price_change_percentage_24h ?? null,
      price_change_percentage_7d: m.price_change_percentage_7d_in_currency ?? null,
      price_change_percentage_30d: m.price_change_percentage_30d_in_currency ?? null,
      ath_change_percentage: m.ath_change_percentage ?? null,
      high_24h: m.high_24h ?? null,
      low_24h: m.low_24h ?? null,
      history_30d: {
        daily_closes: closes,
        realized_vol_ann_pct: realizedVolPct(closes),
        max_drawdown_30d_pct: maxDrawdownPct(closes),
        volume_trend_7d_vs_30d: volTrend(chart.total_volumes),
        ohlc_candles_30d: Array.isArray(ohlc) ? ohlc.length : 0,
      },
      dex_solana: dex,
    });
    console.log(`ok ${id}: closes=${closes.length} dex_markets=${dex.markets} depth=$${dex.depth2pct_usd}`);
  }

  let freshPools = [];
  try {
    await sleep(300);
    const tp = await get("/onchain/networks/solana/trending_pools");
    freshPools = (tp.data || []).slice(0, 10).map((p) => ({
      name: p.attributes?.name ?? null,
      reserve_usd: p.attributes?.reserve_in_usd ? Number(p.attributes.reserve_in_usd) : null,
      volume_24h_usd: p.attributes?.volume_usd?.h24 ? Number(p.attributes.volume_usd.h24) : null,
      price_change_24h_pct: p.attributes?.price_change_percentage?.h24 ? Number(p.attributes.price_change_percentage.h24) : null,
    }));
  } catch (e) { console.warn("trending pools failed:", e.message); }

  const snapshot = {
    generated_at: new Date().toISOString(),
    source: "CoinGecko Analyst plan (pro-api.coingecko.com) via Bee-side snapshot; no API key in this file",
    endpoints_used: [
      "GET /coins/markets?price_change_percentage=24h,7d,30d",
      "GET /coins/{id}/market_chart?days=30",
      "GET /coins/{id}/ohlc?days=30",
      "GET /coins/{id}/tickers?exchange_ids=raydium,orca&depth=true",
      "GET /onchain/networks/solana/trending_pools",
    ],
    btc: btc ? { current_price: btc.current_price, price_change_percentage_7d: btc.price_change_percentage_7d_in_currency ?? null, price_change_percentage_30d: btc.price_change_percentage_30d_in_currency ?? null } : null,
    tokens,
    fresh_solana_pools: freshPools,
  };
  const out = new URL("../data/analyst-snapshot.json", import.meta.url);
  mkdirSync(dirname(fileURLToPath(out)), { recursive: true });
  writeFileSync(out, JSON.stringify(snapshot, null, 1));
  console.log(`snapshot written: ${tokens.length} tokens, ${freshPools.length} fresh pools, at ${snapshot.generated_at}`);
}

main().catch((e) => { console.error("snapshot failed:", e.message); process.exit(1); });
