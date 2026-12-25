const DEX = 'https://api.dexscreener.com/token-pairs/v1/base/';
const COMMON = new Set(['USDC', 'WETH', 'ETH', 'CBBTC', 'USDT', 'DAI', 'EURC', 'USDS', 'AERO']);
const clean = s => s.replace(/c$/, '');
const get = async u => {
  const r = await fetch(u, { signal: AbortSignal.timeout(7000), headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0 (compatible; Snout/1.0)' } });
  if (!r.ok) throw new Error(new URL(u).hostname + ' ' + r.status);
  return r.json();
};

// One question at a time per source: everyone asking within the same moment shares the answer,
// and if a source is briefly down, the last good answer is used instead of an error.
const kept = new Map();
export async function keep(key, fresh, spare, ask) {
  const k = kept.get(key), now = Date.now();
  if (k && k.v !== undefined && now - k.at < fresh) return k.v;
  if (k?.busy) return k.busy;
  const e = k || {};
  if (!k) { if (kept.size > 800) for (const [q, x] of kept) if (q !== 'stocks' && !x.busy) { kept.delete(q); if (kept.size < 600) break; } kept.set(key, e); }
  e.busy = ask().then(v => { e.v = v; e.at = Date.now(); return v; }).catch(err => { if (e.v !== undefined && now - e.at < spare) return e.v; if (e.v === undefined) kept.delete(key); throw err; }).finally(() => { e.busy = null; });
  return e.busy;
}
export const stocks = () => keep('stocks', 600e3, 864e5, allStocks);
async function allStocks() {
  const out = [];
  let next = '';
  for (let i = 0; i < 10; i++) {
    const d = await get('https://api.coinbase.com/v1/tokenized-stocks?page_size=100' + (next ? '&page_token=' + encodeURIComponent(next) : ''));
    for (const t of d.tokens) out.push([clean(t.symbol), t.name, t.contract_address.toLowerCase(), t.icon_url || '']);
    next = d.next_page_token;
    if (!next) break;
  }
  if (out.length < 100) throw new Error('Short list');
  return out;
}
const again = async u => { try { return await get(u); } catch (e) { if (!/ (429|5\d\d)$/.test(e.message)) throw e; await new Promise(r => setTimeout(r, 500 + Math.random() * 700)); return get(u); } };
export const pools = address => keep(address, 45e3, 600e3, () => again(DEX + address));
export const batch = addresses => get('https://api.dexscreener.com/tokens/v1/base/' + addresses);

// Some pools claim a fortune that is only the token's own supply at a made-up price. When a big claim has
// under 1% real money on the other side, count the real money instead. Small new launches are left alone.
export function depth(p) {
  const l = p.liquidity || {}, usd = l.usd || 0, native = Number(p.priceNative) || 0;
  if (usd < 5e4 || !native || typeof l.quote !== 'number') return usd;
  const real = l.quote * (Number(p.priceUsd) || 0) / native;
  return real < usd * .01 ? real : usd;
}

// Row: ticker, stock, price, 24h change, market cap, liquidity, 24h volume, address, logo
export function row(p, by) {
  const b = p.baseToken, q = p.quoteToken, stock = by.get(q.address.toLowerCase());
  if (!stock || by.has(b.address.toLowerCase()) || COMMON.has(b.symbol.toUpperCase())) return null;
  return [b.symbol, stock, Number(p.priceUsd) || 0, p.priceChange?.h24 || 0, p.marketCap || p.fdv || 0, depth(p), p.volume?.h24 || 0, b.address.toLowerCase(), p.info?.imageUrl || ''];
}

// Is this token wearing a Coinbase ticker? Copies hide behind spaces and invisible characters.
// A plain "FC" is not Ford's "Fc", so a different letter case only counts when the name also claims the stock.
const bare = x => String(x).normalize('NFKC').replace(/[^\p{L}\p{N}.]/gu, '');
// One and two letter tickers ("Cc", "AIc") are too easy to hit by accident, so they need the name as well.
const brand = x => String(x).toLowerCase().replace(/^the /, '').split(/[ ,.]/)[0];
export function twin(token, list) {
  const s = bare(token.symbol), n = String(token.name || '').toLowerCase(), claims = x => n.includes('coinbase') || (brand(x[1]).length > 2 && new RegExp('(^|[^a-z0-9])' + brand(x[1]).replace(/[^a-z0-9]/g, '.')).test(n));
  return list.find(x => s === x[0] + 'c' && (x[0].length > 2 || claims(x)))
    || list.find(x => s.toLowerCase() === (x[0] + 'c').toLowerCase() && claims(x))
    || null;
}
// What a pool shows against what is really in it: the other side only, never the token's own supply.
export function money(pairs, address) {
  const m = { shown: 0, real: 0, buys: 0, sells: 0, at: 0 };
  for (const p of pairs) {
    const base = p.baseToken.address.toLowerCase() === address;
    if (!base && p.quoteToken.address.toLowerCase() !== address) continue;
    const usd = Number(p.priceUsd) || 0, native = Number(p.priceNative) || 0, l = p.liquidity || {};
    m.shown += l.usd || 0;
    m.real += base ? (native ? (l.quote || 0) * usd / native : 0) : (l.base || 0) * usd;
    m.buys += p.txns?.h24?.buys || 0;
    m.sells += p.txns?.h24?.sells || 0;
    if (p.pairCreatedAt && (!m.at || p.pairCreatedAt < m.at)) m.at = p.pairCreatedAt;
  }
  return m;
}
export const search = q => get('https://api.dexscreener.com/latest/dex/search?q=' + encodeURIComponent(q));

// One answer about one contract, for link previews. Throws when a source is down, so nothing is ever called fake or safe by accident.
export async function verdict(a) {
  const [list, ps] = await Promise.all([stocks(), pools(a)]);
  if (!list.length) throw new Error('Empty list');
  const by = new Map(list.map(s => [s[2], s[0]])), pairs = ps || [];
  if (by.has(a)) return { k: 'real', t: by.get(a) + 'c' };
  const self = pairs.flatMap(p => [p.baseToken, p.quoteToken]).find(t => t.address.toLowerCase() === a), copy = self && twin(self, list);
  if (copy) return { k: 'fake', t: copy[0] + 'c', ...money(pairs, a) };
  const hit = pairs.map(p => row(p, by)).filter(r => r && r[7] === a).sort((x, y) => y[5] - x[5])[0];
  return hit ? { k: 'pair', t: hit[1] + 'c', shown: hit[5] } : { k: 'none' };
}
export const usd = v => v >= 1e9 ? "$" + (v / 1e6).toFixed(0) + "M" : v < 100 ? "$" + v.toFixed(2) : "$" + Math.round(v).toLocaleString("en-US");
export const address = q => { const a = String(q || '').toLowerCase(); return /^0x[0-9a-f]{40}$/.test(a) ? a : ''; };
