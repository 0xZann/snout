import { stocks, pools, row } from './_lib.js';

export default async function handler(req, res) {
  try {
    const list = await stocks(), by = new Map(list.map(s => [s[2], s[0]])), best = new Map(), queue = [...list];
    await Promise.all(Array.from({ length: 8 }, async () => {
      for (let s; (s = queue.shift());) {
        try {
          for (const p of await pools(s[2])) {
            const r = row(p, by), old = r && best.get(r[7]);
            if (r && r[5] >= 1000 && (!old || old[5] < r[5])) best.set(r[7], r);
          }
        } catch {}
      }
    }));
    if (!best.size) throw new Error('no pairs');
    res.setHeader('Cache-Control', 's-maxage=180, stale-while-revalidate=600');
    res.status(200).json({ stocks: list, rows: [...best.values()].sort((a, b) => b[5] - a[5]).slice(0, 80) });
  } catch {
    res.status(502).json({ error: 'Could not load pairs' });
  }
}
