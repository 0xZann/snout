import { stocks, search, twin, money } from './_lib.js';

const FIRST = 'ANT NVDA TSLA AAPL META GOOGL MSFT AMZN SPCX COIN MSTR HOOD PLTR AMD GME CRCL NFLX MU AVGO INTC ORCL IQQ SKHY TTWO BMNR RKLB CRWV SMCI SNDK AMC'.split(' ');
let last = null;

export default async function handler(req, res) {
  try {
    const list = await stocks(), real = new Set(list.map(s => s[2])), found = new Map(), checked = [];
    const queue = FIRST.filter(t => list.some(s => s[0] === t));
    const total = queue.length;
    await Promise.all(Array.from({ length: 6 }, async () => {
      for (let t; (t = queue.shift());) {
        try {
          const ps = ((await search(t + 'c')).pairs || []).filter(p => p.chainId === 'base');
          checked.push(t);
          for (const p of ps) for (const k of [p.baseToken, p.quoteToken]) {
            const a = k.address.toLowerCase();
            if (real.has(a)) continue;
            const s = twin(k, list);
            if (!s) continue;
            const f = found.get(a) || { s: s[0], name: String(k.name).slice(0, 80), pairs: new Map() };
            f.pairs.set(p.pairAddress, p);
            found.set(a, f);
          }
        } catch {}
      }
    }));
    if (checked.length < total / 2) throw new Error('Too few answers');
    const fakes = [...found].map(([ad, f]) => ({ s: f.s, ad, name: f.name, ...money([...f.pairs.values()], ad) })).sort((a, b) => b.shown - a.shown);
    last = { at: Date.now(), checked, total: fakes.length, fakes: fakes.slice(0, 24) };
    res.setHeader('Cache-Control', 's-maxage=1800, stale-while-revalidate=86400');
    res.status(200).json(last);
  } catch (e) {
    if (last) { res.setHeader('Cache-Control', 's-maxage=60'); return res.status(200).json(last); }
    res.status(502).json({ error: String(e.message || e) });
  }
}
