// Which official stocks and which known fakes does a wallet hold? Asks Base itself, through Multicall3. Nothing is stored.
import { stocks, address } from './_lib.js';

const RPC = ['https://mainnet.base.org', 'https://base-rpc.publicnode.com', 'https://base.drpc.org', 'https://1rpc.io/base'];
const MULTI = '0xca11bde05977b3631167028862be2a173976ca11';
const word = n => BigInt(n).toString(16).padStart(64, '0');

// true when there is no code at the address, so it can only be a wallet; null when nobody answers
async function plain(a) {
  for (const u of RPC.slice(0, 2)) {
    try {
      const r = await fetch(u, { method: 'POST', signal: AbortSignal.timeout(4000), headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_getCode', params: [a, 'latest'] }) });
      const c = (await r.json()).result;
      if (typeof c === 'string') return c === '0x';
    } catch {}
  }
  return null;
}
async function ethCall(data) {
  let err;
  for (const u of RPC) {
    try {
      const r = await fetch(u, { method: 'POST', signal: AbortSignal.timeout(7000), headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ to: MULTI, data }, 'latest'] }) });
      const j = await r.json();
      if (typeof j.result === 'string' && j.result.length > 130) return j.result.slice(2);
      err = new Error(j.error?.message || 'Empty answer');
    } catch (e) { err = e; }
  }
  throw err;
}
// aggregate3((address target, bool allowFailure, bytes callData)[])
export function pack(calls) {
  const items = calls.map(([to, d]) => {
    const len = d.length / 2;
    return word('0x' + to.slice(2)) + word(1) + word(96) + word(len) + d.padEnd(Math.ceil(len / 32) * 64, '0');
  });
  let at = calls.length * 32, heads = '';
  for (const i of items) { heads += word(at); at += i.length / 2; }
  return '0x82ad56cb' + word(32) + word(calls.length) + heads + items.join('');
}
// (bool success, bytes returnData)[] of single numbers; null when a call failed
export function unpack(hex) {
  const num = p => Number(BigInt('0x' + hex.slice(p * 2, p * 2 + 64)));
  const base = num(0), n = num(base), start = base + 32, out = [];
  for (let i = 0; i < n; i++) {
    const s = start + num(start + i * 32), ok = num(s), d = s + num(s + 32), len = num(d);
    out.push(ok && len >= 32 ? BigInt('0x' + hex.slice((d + 32) * 2, (d + 32) * 2 + 64)) : null);
  }
  return out;
}
async function read(calls) {
  const out = [];
  for (let i = 0; i < calls.length; i += 300) out.push(...unpack(await ethCall(pack(calls.slice(i, i + 300)))));
  return out;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST' });
  let b;
  try { b = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {}; } catch { b = {}; }
  const a = address(b.address), extra = [...new Set((Array.isArray(b.fakes) ? b.fakes : []).slice(0, 400).map(address).filter(Boolean))];
  if (!a) return res.status(400).json({ error: 'Bad address' });
  try {
    const list = await stocks(), known = new Set(list.map(s => s[2])), all = [...list.map(s => s[2]), ...extra.filter(x => !known.has(x))];
    const ask = '70a08231' + word('0x' + a.slice(2)), [bal, person] = await Promise.all([read(all.map(t => [t, ask])), plain(a)]);
    if (bal.slice(0, list.length).filter(x => x === null).length > list.length / 2) throw new Error('Too few answers');
    const hits = all.map((t, i) => [t, bal[i]]).filter(([, v]) => v), dec = hits.length ? await read(hits.map(([t]) => [t, '313ce567'])) : [];
    const name = new Map(list.map(s => [s[2], s[0]])), amount = (v, d) => { const k = Number(d ?? 18n); return k > 40 ? 0 : Number(v) / 10 ** k; };
    const real = [], fake = [];
    hits.forEach(([t, v], i) => (known.has(t) ? real.push({ t: name.get(t) + 'c', ad: t, n: amount(v, dec[i]) }) : fake.push({ ad: t, n: amount(v, dec[i]) })));
    res.status(200).json({ person, real, fake, stocks: list.length, fakes: all.length - list.length });
  } catch (e) {
    res.status(502).json({ error: 'Could not read the wallet' });
  }
}
