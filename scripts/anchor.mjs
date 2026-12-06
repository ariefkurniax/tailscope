// TailScope devnet anchor: write settled-position hash via SPL Memo program.
// Devnet only. Run from the repo root: node scripts/anchor.mjs
// Creates/loads ./devnet-wallet.json (mode 600, gitignored, never printed). Fund it with devnet SOL first
// (e.g. a provider-RPC requestAirdrop); the memo tx costs 5000 lamports.
import { Connection, Keypair, PublicKey, Transaction, TransactionInstruction, sendAndConfirmTransaction, LAMPORTS_PER_SOL } from '@solana/web3.js';
import { existsSync, readFileSync, writeFileSync, chmodSync } from 'node:fs';

const MEMO_PROGRAM_ID = new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr');
const RPC = 'https://api.devnet.solana.com';
const walletPath = new URL('../devnet-wallet.json', import.meta.url).pathname;

let kp;
if (existsSync(walletPath)) {
  kp = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(walletPath, 'utf8'))));
  console.log('wallet: loaded existing Bee devnet wallet');
} else {
  kp = Keypair.generate();
  writeFileSync(walletPath, JSON.stringify(Array.from(kp.secretKey)), { mode: 0o600 });
  chmodSync(walletPath, 0o600);
  console.log('wallet: created new Bee devnet wallet (secret saved mode 600, not printed)');
}
console.log('pubkey:', kp.publicKey.toBase58());

const conn = new Connection(RPC, 'confirmed');
let bal = await conn.getBalance(kp.publicKey);
console.log('balance SOL:', bal / LAMPORTS_PER_SOL);
if (bal < 0.05 * LAMPORTS_PER_SOL) {
  let ok = false;
  for (const amt of [1, 0.5, 0.2, 0.1]) {
    for (let attempt = 1; attempt <= 3 && !ok; attempt++) {
      try {
        console.log(`airdrop try: ${amt} SOL attempt ${attempt}`);
        const sig = await conn.requestAirdrop(kp.publicKey, amt * LAMPORTS_PER_SOL);
        const bh = await conn.getLatestBlockhash('confirmed');
        await conn.confirmTransaction({ signature: sig, ...bh }, 'confirmed');
        ok = true;
        console.log('airdrop confirmed:', sig);
      } catch (e) {
        console.log('airdrop failed:', String(e.message || e).slice(0, 200));
        await new Promise(r => setTimeout(r, 8000));
      }
    }
    if (ok) break;
  }
  bal = await conn.getBalance(kp.publicKey);
  console.log('balance after airdrop SOL:', bal / LAMPORTS_PER_SOL);
  if (bal < 0.01 * LAMPORTS_PER_SOL) { console.log('RESULT: AIRDROP_FAILED'); process.exit(2); }
}

const settled = JSON.parse(readFileSync(new URL('../evidence/settled-position.json', import.meta.url), 'utf8'));
const p = settled.position;
const memo = `TailScope settled paper position anchor v1 | sha256:${settled.sha256} | ${p.token.symbol} vs BTC 7d | pick:${p.pick} result:${p.result} rel:${p.returns.relativePp}pp | entry:${p.entry.at} settle:${p.settle.at} | source:CoinGecko | devnet demo, no funds`;
console.log('memo:', memo);

const ix = new TransactionInstruction({
  keys: [{ pubkey: kp.publicKey, isSigner: true, isWritable: false }],
  programId: MEMO_PROGRAM_ID,
  data: Buffer.from(memo, 'utf8'),
});
const tx = new Transaction().add(ix);
const sig = await sendAndConfirmTransaction(conn, tx, [kp], { commitment: 'confirmed' });
console.log('tx signature:', sig);
const explorer = `https://explorer.solana.com/tx/${sig}?cluster=devnet`;
console.log('explorer:', explorer);

// Verify on-chain: fetch tx and check memo log present
await new Promise(r => setTimeout(r, 3000));
const fetched = await conn.getTransaction(sig, { commitment: 'confirmed', maxSupportedTransactionVersion: 0 });
const logs = fetched?.meta?.logMessages || [];
const memoFound = logs.some(l => l.includes(settled.sha256));
console.log('verified memo hash in tx logs:', memoFound);
console.log('tx slot:', fetched?.slot, 'err:', fetched?.meta?.err);

const proof = {
  cluster: 'devnet',
  rpc: RPC,
  memoProgram: MEMO_PROGRAM_ID.toBase58(),
  walletPubkey: kp.publicKey.toBase58(),
  txSignature: sig,
  explorerUrl: explorer,
  slot: fetched?.slot ?? null,
  memo,
  positionSha256: settled.sha256,
  position: p,
  verifiedMemoInLogs: memoFound,
  anchoredAt: new Date().toISOString(),
};
writeFileSync(new URL('../evidence/anchor-proof.json', import.meta.url), JSON.stringify(proof, null, 2));
console.log('RESULT: ANCHOR_OK');
