const CHAIN = 'robinhood', DEX = `https://api.dexscreener.com/token-pairs/v1/${CHAIN}/`;
const COMMON = new Set(['USDG', 'USDC', 'USDE', 'WETH', 'ETH', 'CBBTC', 'WBTC', 'USDT', 'DAI']);
const get = async u => {
  const r = await fetch(u, { signal: AbortSignal.timeout(7000), headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0 (compatible; Snout/1.0)' } });
  if (!r.ok) throw new Error(new URL(u).hostname + ' ' + r.status);
  return r.json();
};
const title = n => String(n).replace(/\s*\u2022\s*Robinhood Token\s*$/i, '').replace(/^.*Inc\. (?=T\. Rowe)/, '').replace(/,? (Class [A-C]\b.*|Common Stock|American Depositary.*)$/i, '').trim();

// Robinhood's own registry. Row: ticker, name, contract, logo, shares per token
export async function stocks() {
  const d = await get('https://api.robinhood.com/rhj/assets'), out = [];
  for (const t of d.assets || []) {
    const c = (t.deployments || []).find(x => Number(x.chainId) === 4663)?.contractAddress;
    if (c && t.status === 'ASSET_STATUS_ACTIVE') out.push([t.tokenSymbol, title(t.tokenName), c.toLowerCase(), t.logoUrl || '', Number(t.currentMultiplier) || 1]);
  }
  if (out.length < 50) throw new Error('Short list');
  return out;
}
export const pools = address => get(DEX + address);
export const batch = addresses => get('https://api.dexscreener.com/tokens/v1/' + CHAIN + '/' + addresses);

// Row: ticker, stock, price, 24h change, market cap, liquidity, 24h volume, address, logo
export function row(p, by, list) {
  const b = p.baseToken, q = p.quoteToken, stock = by.get(q.address.toLowerCase());
  if (!stock || by.has(b.address.toLowerCase()) || COMMON.has(b.symbol.toUpperCase()) || (list && twin(b, list))) return null;
  return [b.symbol, stock, Number(p.priceUsd) || 0, p.priceChange?.h24 || 0, p.marketCap || p.fdv || 0, p.liquidity?.usd || 0, p.volume?.h24 || 0, b.address.toLowerCase(), p.info?.imageUrl || ''];
}

// Is this token posing as a stock? A ticker alone is not enough: "CAT" or "GME" can be an honest joke coin.
// It also has to use the company's name, or call itself a Robinhood Token. Copies hide behind spaces and invisible characters.
const bare = x => String(x).normalize('NFKC').replace(/[^\p{L}\p{N}.]/gu, '').toUpperCase();
const plain = x => String(x).normalize('NFKC').replace(/\p{Cf}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();
const brand = x => plain(x).replace(/^the /, '').split(/[ ,.]/)[0];
const names = (n, x) => { const b = brand(x[1]); return b.length > 2 && new RegExp('(^|[^a-z0-9])' + b.replace(/[^a-z0-9]/g, '.') + '(?![a-z0-9])').test(n); };
const poses = n => n.includes('robinhood token') || n.includes('stock token');
export const same = (token, list) => list.find(x => bare(token.symbol) === x[0]) || null;
export function twin(token, list) {
  const n = plain(token.name || ''), s = same(token, list);
  if (s && (names(n, s) || poses(n))) return s;
  return n.endsWith('robinhood token') ? list.find(x => n.startsWith(brand(x[1])) && names(n, x)) || null : null;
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
  if (by.has(a)) return { k: 'real', t: by.get(a) };
  const self = pairs.flatMap(p => [p.baseToken, p.quoteToken]).find(t => t.address.toLowerCase() === a), copy = self && twin(self, list);
  if (copy) return { k: 'fake', t: copy[0], ...money(pairs, a) };
  const hit = pairs.map(p => row(p, by)).filter(r => r && r[7] === a).sort((x, y) => y[5] - x[5])[0];
  if (hit) return { k: 'pair', t: hit[1], shown: hit[5] };
  const s = self && same(self, list);
  return s ? { k: 'none', same: s[0] } : { k: 'none' };
}
export const usd = v => v >= 1e9 ? "$" + (v / 1e6).toFixed(0) + "M" : v < 100 ? "$" + v.toFixed(2) : "$" + Math.round(v).toLocaleString("en-US");
export const address = q => { const a = String(q || '').toLowerCase(); return /^0x[0-9a-f]{40}$/.test(a) ? a : ''; };
