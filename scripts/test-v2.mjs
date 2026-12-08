// TailScope v2 verification: score consistency + key-leak check.
// Run: node scripts/test-v2.mjs  (reads data/analyst-snapshot.json; key check
// compares file contents against COINGECKO_PRO_API_KEY from env if set,
// without ever printing the key).
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const root = new URL("..", import.meta.url).pathname;
const snap = JSON.parse(readFileSync(join(root, "data/analyst-snapshot.json"), "utf8"));
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const depthTier = (d) => (d >= 500000 ? 10 : d >= 100000 ? 8 : d >= 25000 ? 6 : d >= 5000 ? 4 : d > 0 ? 2 : 0);
function scoreV2(t) {
  const ratio = (t.total_volume || 0) / Math.max(t.market_cap || 1, 1);
  const dex = t.dex_solana; const hasDex = dex && typeof dex.depth2pct_usd === "number";
  const depthPts = hasDex ? (dex.markets === 0 && t.market_cap > 1e9 ? 8 : depthTier(dex.depth2pct_usd)) : 0;
  const liq = hasDex ? Math.min(15, ratio * 150) + depthPts : Math.min(25, ratio * 250);
  const h = t.history_30d || {};
  const vol = (h.realized_vol_ann_pct != null && h.max_drawdown_30d_pct != null)
    ? clamp(25 - h.realized_vol_ann_pct / 10 - h.max_drawdown_30d_pct / 12, 0, 25)
    : clamp(20 - Math.abs(t.price_change_percentage_24h || 0) * 1.6, 0, 20) + 2.5;
  const size = t.market_cap > 1e9 ? 15 : t.market_cap > 2e8 ? 11 : t.market_cap > 5e7 ? 7 : 3;
  const fdvRatio = (t.fully_diluted_valuation && t.market_cap) ? t.fully_diluted_valuation / t.market_cap : null;
  const dil = fdvRatio == null ? 5 : fdvRatio <= 1.2 ? 10 : fdvRatio <= 2 ? 7 : fdvRatio <= 4 ? 4 : 1;
  const chg30 = t.price_change_percentage_30d != null ? t.price_change_percentage_30d : (t.price_change_percentage_24h || 0);
  const trend = clamp(18 + chg30 / 4, 0, 18) + clamp(7 + (t.ath_change_percentage || -90) / 15, 0, 7);
  return { total: Math.round(clamp(liq + vol + size + dil + trend, 0, 100)), liq, vol, sizeDil: size + dil, trend, fdvRatio };
}
function scoreV1(t) {
  const liq = Math.min(35, (t.total_volume / Math.max(t.market_cap, 1)) * 350);
  const size = t.market_cap > 1e9 ? 25 : t.market_cap > 2e8 ? 18 : t.market_cap > 5e7 ? 11 : 5;
  const stab = Math.max(0, 20 - Math.abs(t.price_change_percentage_24h || 0) * 1.6);
  const ath = Math.max(0, 20 + ((t.ath_change_percentage || -90) / 5));
  return Math.round(Math.min(100, liq + size + stab + ath));
}

let fail = 0;
console.log(`snapshot: ${snap.tokens.length} tokens, generated ${snap.generated_at}`);
console.log("SYM    v1  v2  liq   vol   sizeDil trend  fdvX  dexDepth$  vol30%  dd30%");
const rows = [];
for (const t of snap.tokens) {
  const v2 = scoreV2(t), v1 = scoreV1(t);
  rows.push({ sym: t.symbol, v1, v2: v2.total });
  console.log(
    `${t.symbol.padEnd(6)} ${String(v1).padStart(3)} ${String(v2.total).padStart(3)}  ${v2.liq.toFixed(1).padStart(5)} ${v2.vol.toFixed(1).padStart(5)}  ${String(v2.sizeDil).padStart(3)}     ${v2.trend.toFixed(1).padStart(5)}  ${v2.fdvRatio != null ? v2.fdvRatio.toFixed(2) : "  - "}  ${String(t.dex_solana?.depth2pct_usd ?? "-").padStart(8)}  ${t.history_30d?.realized_vol_ann_pct?.toFixed(0) ?? "-"}     ${t.history_30d?.max_drawdown_30d_pct?.toFixed(1) ?? "-"}`
  );
  if (v2.total < 0 || v2.total > 100) { console.error("FAIL range:", t.symbol); fail++; }
  for (const [k, v] of [["liq", v2.liq], ["vol", v2.vol], ["sizeDil", v2.sizeDil], ["trend", v2.trend]]) {
    if (v < 0 || v > 25) { console.error(`FAIL block range ${t.symbol} ${k}=${v}`); fail++; }
  }
  if (!t.history_30d?.daily_closes || t.history_30d.daily_closes.length < 20) { console.error("FAIL history:", t.symbol); fail++; }
}
// Rank correlation sanity: v2 must not be identical to v1 (it measures more).
const identical = rows.filter((r) => r.v1 === r.v2).length;
console.log(`v1==v2 for ${identical}/${rows.length} tokens (expect few; v2 adds DEX depth, 30d vol, dilution)`);
const changedBand = rows.filter((r) => (r.v1 >= 60) !== (r.v2 >= 60) || (r.v1 >= 40) !== (r.v2 >= 40)).length;
console.log(`risk band changed for ${changedBand}/${rows.length} tokens`);

// Key-leak check across every v2 file (key value never printed).
const key = process.env.COINGECKO_PRO_API_KEY || "";
function walk(dir) {
  for (const e of readdirSync(dir)) {
    const p = join(dir, e);
    if (statSync(p).isDirectory()) walk(p);
    else {
      const c = readFileSync(p, "utf8");
      if (/CG-[A-Za-z0-9_\-]{10,}/.test(c)) { console.error("FAIL key-pattern found in:", p); fail++; }
      if (key && c.includes(key)) { console.error("FAIL exact key found in:", p); fail++; }
      if (c.includes("x-cg-pro-api-key") && p.endsWith("index.html")) { console.error("FAIL pro header in front-end:", p); fail++; }
    }
  }
}
walk(root);
console.log(key ? "key-leak check: exact-key + pattern scan done" : "key-leak check: pattern scan only (env key not set in this shell)");
console.log(fail === 0 ? "ALL TESTS PASSED" : `TESTS FAILED: ${fail}`);
process.exit(fail === 0 ? 0 : 1);
