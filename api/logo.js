import { stocks } from './_lib.js';

// Serves official stock icons from our own domain, so the 3D coins can draw them.
const kind = b => {
  const h = b.subarray(0, 12).toString('latin1');
  if (h.startsWith('\x89PNG')) return 'image/png';
  if (h.startsWith('\xff\xd8\xff')) return 'image/jpeg';
  if (h.startsWith('RIFF') && h.slice(8) === 'WEBP') return 'image/webp';
  if (h.startsWith('GIF8')) return 'image/gif';
  if (/<svg[\s>]/i.test(b.subarray(0, 600).toString('utf8'))) return 'image/svg+xml';
  return null;
};

export default async function handler(req, res) {
  const s = String(req.query.s || '').toUpperCase();
  if (!/^[A-Z]{1,6}(\.[A-Z])?$/.test(s)) return res.status(400).json({ error: 'Bad ticker' });
  // Robinhood's own logo first; some are missing there, so fall back to another public copy of the same company icon
  let r, body, type;
  try {
    const own = (await stocks().catch(() => [])).find(x => x[0] === s)?.[3];
    for (const url of [own, `https://api.coinbase.com/v1/tokenized-stocks/images/${s}c.png`]) {
      if (!/^https:\/\/(cdn\.robinhood\.com|api\.coinbase\.com)\//.test(url || '')) continue;
      r = await fetch(url, { signal: AbortSignal.timeout(7000), headers: { Accept: 'image/*,*/*;q=0.8', 'User-Agent': 'Mozilla/5.0 (compatible; Snout/1.0)' } });
      body = Buffer.from(await r.arrayBuffer());
      if ((type = r.ok && kind(body))) break;
    }
    if (!r) throw new Error('No source');
    if (!type) {
      res.setHeader('Cache-Control', 's-maxage=60');
      return res.status(200).json({ error: 'No icon', upstream: r.status, type: r.headers.get('content-type'), start: body.subarray(0, 60).toString('latin1') });
    }
    res.setHeader('Content-Type', type);
    res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox");
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=2592000');
    res.status(200).send(body);
  } catch (e) {
    res.status(502).json({ error: String(e.message || e) });
  }
}
