import { stocks, pools, row, twin, same, money } from './_lib.js';

export default async function handler(req, res) {
  const a = String(req.query.address || '').toLowerCase();
  if (!/^0x[0-9a-f]{40}$/.test(a)) return res.status(400).json({ error: 'Bad address' });
  try {
    const list = await stocks(), by = new Map(list.map(s => [s[2], s[0]])), ps = (await pools(a)) || [];
    const self = ps.flatMap(p => [p.baseToken, p.quoteToken]).find(t => t.address.toLowerCase() === a);
    const copy = self && !by.has(a) ? twin(self, list) : null;
    const hit = ps.map(p => row(p, by)).filter(r => r && r[7] === a).sort((x, y) => y[5] - x[5])[0] || null;
    res.setHeader('Cache-Control', 's-maxage=60');
    res.status(200).json({ fake: copy ? copy[0] : null, same: self && !copy && !by.has(a) ? same(self, list)?.[0] || null : null, row: hit, seen: self ? self.symbol : null, money: copy ? { ...money(ps, a), name: self.name } : null });
  } catch {
    res.status(502).json({ error: 'Could not check' });
  }
}
