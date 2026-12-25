import { stocks, search, twin, money } from './_lib.js';

const FIRST = 'ANT NVDA GME TSLA SPCX AAPL META GOOGL MSFT AMZN COIN MSTR SPY PLTR AMD HIMS CRCL MU INTC NFLX QQQ AVGO SNDK RKLB CRWV AMC BMNR ORCL SKHY DJT'.split(' ');
const SIZE = 45; // tickers per extra part; each part is cached on its own
const last = {};

export default async function handler(req, res) {
  const part = /^\d{1,2}$/.test(req.query.p || '') ? Number(req.query.p) : -1;
  try {
    const list = await stocks(), real = new Set(list.map(s => s[2])), found = new Map(), checked = [];
    const main = FIRST.filter(t => list.some(s => s[0] === t)), rest = list.map(s => s[0]).filter(t => !main.includes(t)).sort(), parts = Math.ceil(rest.length / SIZE);
    const queue = part < 0 ? main : rest.slice(part * SIZE, (part + 1) * SIZE);
    if (!queue.length) return res.status(404).json({ error: 'No such part' });
    const total = queue.length, stop = Date.now() + (part < 0 ? 8e3 : 40e3);
    await Promise.all(Array.from({ length: part < 0 ? 6 : 2 }, async () => {
      for (let t; (t = queue.shift());) {
        try {
          const s0 = list.find(s => s[0] === t), ps = [];
          // once by ticker, once by company name: each search only returns the 30 biggest pools
          for (const q of new Set([t, s0[1].replace(/^The /, '').split(/[ ,]/)[0]])) ps.push(...((await search(q + ' robinhood')).pairs || []).filter(p => p.chainId === 'robinhood'));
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
        } catch {
          // DEX Screener is asking to slow down: put the ticker back and wait
          if (Date.now() < stop) { queue.push(t); await new Promise(r => setTimeout(r, 3000)); }
        }
      }
    }));
    if (checked.length < total / 2) throw new Error('Too few answers');
    const fakes = [...found].map(([ad, f]) => ({ s: f.s, ad, name: f.name, ...money([...f.pairs.values()], ad) })).sort((a, b) => b.shown - a.shown);
    last[part] = { at: Date.now(), parts, all: list.length, checked, total: fakes.length, fakes: fakes.slice(0, 40) };
    res.setHeader('Cache-Control', `s-maxage=${part < 0 ? 1800 : checked.length < total * .9 ? 600 : 21600}, stale-while-revalidate=86400`);
    res.status(200).json(last[part]);
  } catch (e) {
    if (last[part]) { res.setHeader('Cache-Control', 's-maxage=60'); return res.status(200).json(last[part]); }
    res.status(502).json({ error: String(e.message || e) });
  }
}
