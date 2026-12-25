// Temporary: checks which Robinhood Chain sources answer from our server.
const t = async f => { const s = Date.now(); try { return { ms: Date.now() - s, ...(await f()), took: Date.now() - s }; } catch (e) { return { error: String(e.message || e), took: Date.now() - s }; } };
const H = { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0 (compatible; Snout/1.0)' };
export default async function handler(req, res) {
  const out = {};
  let list = [];
  out.assets = await t(async () => { const r = await fetch('https://api.robinhood.com/rhj/assets', { headers: H, signal: AbortSignal.timeout(9000) }); if (!r.ok) return { status: r.status }; const j = await r.json(); list = j.assets; return { status: r.status, keys: Object.keys(j), n: list.length, st: [...new Set(list.map(a => a.status))], noChain: list.filter(a => !a.deployments.some(d => Number(d.chainId) === 4663)).map(a => a.tokenSymbol), sample: list.find(a => a.tokenSymbol === 'ANT') }; });
  const ad = a => (a.deployments.find(d => Number(d.chainId) === 4663) || {}).contractAddress;
  out.all = list.map(a => a.tokenSymbol + '|' + a.tokenName.replace(' • Robinhood Token', '~') + '|' + ad(a)).join('\n');
  out.logo = await t(async () => { const a = list.find(x => x.tokenSymbol === 'ANT'), r = await fetch(a.logoUrl, { signal: AbortSignal.timeout(7000) }), b = Buffer.from(await r.arrayBuffer()); return { status: r.status, type: r.headers.get('content-type'), len: b.length }; });
  for (const u of ['https://rpc.mainnet.chain.robinhood.com', 'https://robinhood-rpc.publicnode.com', 'https://robinhood.drpc.org', 'https://4663.rpc.thirdweb.com']) out[u] = await t(async () => { const c = async (m, p) => (await fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(5000), body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: m, params: p }) })).json(); const i = await c('eth_chainId', []), k = await c('eth_getCode', ['0xca11bde05977b3631167028862be2a173976ca11', 'latest']); return { id: i.result || i.error, code: (k.result || '').length, err: k.error }; });
  out.dex = await t(async () => { const r = await fetch('https://api.dexscreener.com/latest/dex/search?q=GameStop%20robinhood', { headers: H }); const j = await r.json(); return { status: r.status, n: j.pairs.length, l: j.pairs.map(p => [p.chainId, p.baseToken.name, p.baseToken.symbol, p.baseToken.address, p.quoteToken.symbol, p.liquidity?.usd].join('|')) }; });
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json(out);
}
