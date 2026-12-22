const DEX = 'https://api.dexscreener.com/token-pairs/v1/base/';
const COMMON = new Set(['USDC', 'WETH', 'ETH', 'CBBTC', 'USDT', 'DAI', 'EURC', 'USDS', 'AERO']);
const clean = s => s.replace(/c$/, '');
const get = async u => { const r = await fetch(u); if (!r.ok) throw new Error(u + ' ' + r.status); return r.json(); };

export async function stocks() {
  const out = [];
  let next = '';
  for (let i = 0; i < 10; i++) {
    const d = await get('https://api.coinbase.com/v1/tokenized-stocks?page_size=100' + (next ? '&page_token=' + encodeURIComponent(next) : ''));
    for (const t of d.tokens) out.push([clean(t.symbol), t.name, t.contract_address.toLowerCase(), t.icon_url || '']);
    next = d.next_page_token;
    if (!next) break;
  }
  return out;
}
export const pools = address => get(DEX + address);

// Row: ticker, stock, price, 24h change, market cap, liquidity, 24h volume, address, logo
export function row(p, by) {
  const b = p.baseToken, q = p.quoteToken, stock = by.get(q.address.toLowerCase());
  if (!stock || by.has(b.address.toLowerCase()) || COMMON.has(b.symbol.toUpperCase())) return null;
  return [b.symbol, stock, Number(p.priceUsd) || 0, p.priceChange?.h24 || 0, p.marketCap || p.fdv || 0, p.liquidity?.usd || 0, p.volume?.h24 || 0, b.address.toLowerCase(), p.info?.imageUrl || ''];
}
