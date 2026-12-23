import { stocks, pools, row } from './_lib.js';

export default async function handler(req, res) {
  const a = String(req.query.address || '').toLowerCase();
  if (!/^0x[0-9a-f]{40}$/.test(a)) return res.status(400).json({ error: 'Bad address' });
  try {
    const list = await stocks(), by = new Map(list.map(s => [s[2], s[0]])), ps = await pools(a);
    const self = ps.flatMap(p => [p.baseToken, p.quoteToken]).find(t => t.address.toLowerCase() === a);
    // copies hide behind spaces and invisible characters
    const plain = x => String(x).normalize('NFKC').replace(/[^\p{L}\p{N}.]/gu, '').toLowerCase();
    const twin = self && !by.has(a) && list.find(s => plain(s[0] + 'c') === plain(self.symbol));
    const fake = twin ? twin[0] + 'c' : null;
    const hit = ps.map(p => row(p, by)).filter(r => r && r[7] === a).sort((x, y) => y[5] - x[5])[0] || null;
    res.setHeader('Cache-Control', 's-maxage=60');
    res.status(200).json({ fake, row: hit });
  } catch {
    res.status(502).json({ error: 'Could not check' });
  }
}
