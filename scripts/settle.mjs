// TailScope: build a settled paper position from live CoinGecko data.
// Entry = CoinGecko price 7 days ago (market_chart), settle = live price now.
// This is a backtest-style demo settlement, labelled as such everywhere.
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';

const TOKEN = { id: 'jupiter-exchange-solana', symbol: 'JUP' };
const now = Date.now();
const entryAt = now - 7 * 24 * 3600 * 1000;

async function getJson(url) {
  const r = await fetch(url, { headers: { accept: 'application/json' } });
  if (!r.ok) throw new Error(`HTTP ${r.status} for ${url}`);
  return r.json();
}
function priceAt(prices, ts) {
  let best = null;
  for (const [t, p] of prices) if (!best || Math.abs(t - ts) < Math.abs(best[0] - ts)) best = [t, p];
  return best;
}

const [tokChart, btcChart, markets] = await Promise.all([
  getJson(`https://api.coingecko.com/api/v3/coins/${TOKEN.id}/market_chart?vs_currency=usd&days=8`),
  getJson(`https://api.coingecko.com/api/v3/coins/bitcoin/market_chart?vs_currency=usd&days=8`),
  getJson(`https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=${TOKEN.id},bitcoin&order=market_cap_desc&per_page=10&page=1`),
]);
const tokNow = markets.find(x => x.id === TOKEN.id);
const btcNow = markets.find(x => x.id === 'bitcoin');
const [tokEntryTs, tokEntry] = priceAt(tokChart.prices, entryAt);
const [btcEntryTs, btcEntry] = priceAt(btcChart.prices, entryAt);

const tokRet = tokNow.current_price / tokEntry - 1;
const btcRet = btcNow.current_price / btcEntry - 1;
const relativePp = (tokRet - btcRet) * 100;
const position = {
  app: 'TailScope',
  kind: 'paper-prediction-settled-demo',
  question: `Will ${TOKEN.symbol} beat BTC in 7 days?`,
  pick: 'YES',
  token: TOKEN,
  entry: { at: new Date(tokEntryTs).toISOString(), tokenPriceUsd: tokEntry, btcPriceUsd: btcEntry, btcAt: new Date(btcEntryTs).toISOString() },
  settle: { at: new Date(now).toISOString(), tokenPriceUsd: tokNow.current_price, btcPriceUsd: btcNow.current_price },
  returns: { tokenPct: +(tokRet * 100).toFixed(4), btcPct: +(btcRet * 100).toFixed(4), relativePp: +relativePp.toFixed(4) },
  result: relativePp > 0 ? 'YES_WINS' : 'NO_WINS',
  source: 'CoinGecko public API (api.coingecko.com) market_chart + markets, fetched live at settle time',
  note: 'Demo settlement: entry prices are CoinGecko historical prices from 7 days before settlement. No funds moved.',
};
const canonical = JSON.stringify(position);
const hash = createHash('sha256').update(canonical).digest('hex');
const out = { position, sha256: hash, canonicalJson: canonical };
writeFileSync(new URL('../evidence/settled-position.json', import.meta.url), JSON.stringify(out, null, 2));
console.log(JSON.stringify({ token: TOKEN.symbol, entry: position.entry, settle: position.settle, returns: position.returns, result: position.result, sha256: hash }, null, 2));
