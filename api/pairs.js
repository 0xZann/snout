import { stocks, pools, batch, row } from './_lib.js';

// Asked one by one, since these hold nearly all stock-paired pools.
const FIRST = 'ANT NVDA AMZN AAPL META SPCX GOOGL MSTR TSLA MU MSFT IQQ AVGO SKHY AMD HOOD PLTR GME CRCL INTC TTWO NFLX ORCL COIN BMNR RKLB CRWV SMCI SNDK AMC'.split(' ');
// DEX Screener returns at most 30 pools per stock, so Snout's own small pool can fall off the end. Same rules apply to it.
const OWN = '0x9237b9daaaf167b5008f327e2c7795e621eecccc';
let last = null;

const each = async (list, n, f) => {
  const queue = [...list];
  await Promise.all(Array.from({ length: n }, async () => { for (let x; (x = queue.shift());) await f(x); }));
};

export default async function handler(req, res) {
  const why = [];
  try {
    const list = await stocks(), by = new Map(list.map(s => [s[2], s[0]])), best = new Map();
    const add = ps => {
      for (const p of ps) {
        const r = row(p, by), old = r && best.get(r[7]);
        if (r && r[5] >= 1000 && (!old || old[5] < r[5])) best.set(r[7], r);
      }
    };
    const note = e => { if (why.length < 3) why.push(String(e.message || e)); };
    const top = FIRST.map(t => list.find(s => s[0] === t)).filter(Boolean), rest = list.filter(s => !top.includes(s)), groups = [];
    for (let i = 0; i < rest.length; i += 30) groups.push(rest.slice(i, i + 30).map(s => s[2]).join(','));
    await each(top, 6, s => pools(s[2]).then(add).catch(note));
    await pools(OWN).then(add).catch(note);
    await each(groups, 4, g => batch(g).then(add).catch(note));
    if (!best.size) throw new Error('No pairs came back');
    last = { stocks: list, rows: [...best.values()].sort((a, b) => b[5] - a[5]).slice(0, 80) };
    const own = best.get(OWN);
    if (own && !last.rows.includes(own)) last.rows[last.rows.length - 1] = own;
    res.setHeader('Cache-Control', 's-maxage=180, stale-while-revalidate=86400');
    res.status(200).json(last);
  } catch (e) {
    if (last) { res.setHeader('Cache-Control', 's-maxage=30, stale-while-revalidate=86400'); return res.status(200).json(last); }
    res.status(502).json({ error: String(e.message || e), why });
  }
}
