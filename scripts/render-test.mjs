import { readFileSync } from "node:fs";
const root = process.env.HOME + "/workspace/goals/long-tail-hackathon-submission/hidden_files/tailscope-v2";
const html = readFileSync(root + "/index.html", "utf8");
const js = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const snap = JSON.parse(readFileSync(root + "/data/analyst-snapshot.json", "utf8"));
// Minimal DOM stubs sufficient for the page script.
const els = {};
function el(id){ if(!els[id]) els[id] = { id, value: id==="sort"?"score": id==="filter"?"all":"", innerHTML:"", textContent:"", className:"", style:{}, addEventListener(){}, onclick:null }; return els[id]; }
globalThis.document = { getElementById: el };
globalThis.localStorage = { _d:{}, getItem(k){ return this._d[k] ?? null; }, setItem(k,v){ this._d[k]=v; } };
globalThis.window = {};
globalThis.fetch = async (url) => {
  if (String(url).includes("analyst-snapshot.json")) return { ok:true, status:200, json: async () => snap };
  throw new Error("unexpected fetch in render test: " + url);
};
eval(js);
await new Promise(r => setTimeout(r, 50)); // let loadSnapshot() resolve
const grid = els["grid"].innerHTML, banner = els["dataBanner"].innerHTML, pools = els["pools"].innerHTML, status = els["status"].textContent;
const checks = [
  ["banner ANALYST SNAPSHOT", banner.includes("ANALYST SNAPSHOT")],
  ["status snapshot", status.includes("Analyst snapshot")],
  ["12 cards rendered", (grid.match(/class="card"/g) || []).length === 12],
  ["SOL v2 score 66", grid.includes("SOL") && grid.includes("<b>66/100</b>")],
  ["JTO v2 score 49", grid.includes("<b>49/100</b>")],
  ["DRIFT v2 score 42", grid.includes("<b>42/100</b>")],
  ["score blocks printed", grid.includes("Liquidity <b>") && grid.includes("Volatility <b>") && grid.includes("Size &amp; dilution <b>") && grid.includes("Trend <b>")],
  ["sparklines rendered", (grid.match(/<svg class="spark"/g) || []).length >= 10],
  ["DEX depth tags", grid.includes("DEX depth $")],
  ["SOL quote-asset label", grid.includes("DEX depth n/a (quote asset)")],
  ["TNSR no-depth warning", grid.includes("No Raydium/Orca depth")],
  ["dilution tag JUP/RAY", grid.includes("Dilution 2.1") || grid.includes("Dilution 2.0")],
  ["30d vol + drawdown text", grid.includes("30d vol") && grid.includes("Max drawdown")],
  ["pools table rows", pools.includes("<table>") && pools.includes("CONCENTRIC")],
  ["thin+hot trap flag", pools.includes("Thin + hot")],
  ["paper token options", els["ptok"].innerHTML.includes("JUP — Jupiter")],
  ["no SAMPLE banner in analyst mode", !banner.includes("SAMPLE DATA")],
];
let fail = 0;
for (const [name, ok] of checks) { console.log((ok ? "PASS" : "FAIL"), name); if (!ok) fail++; }
console.log(fail === 0 ? "RENDER TEST: ALL PASSED" : `RENDER TEST: ${fail} FAILED`);
process.exit(fail === 0 ? 0 : 1);
