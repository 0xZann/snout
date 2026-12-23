// Serves official stock icons from our own domain, so the 3D coins can draw them.
export default async function handler(req, res) {
  const s = String(req.query.s || '').toUpperCase();
  if (!/^[A-Z]{1,6}(\.[A-Z])?$/.test(s)) return res.status(400).end();
  try {
    const r = await fetch(`https://api.coinbase.com/v1/tokenized-stocks/images/${s}c.png`);
    const type = r.headers.get('content-type') || '';
    if (!r.ok || !/^image\/(png|jpeg|webp)/.test(type)) return res.status(404).end();
    res.setHeader('Content-Type', type);
    res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=2592000');
    res.status(200).send(Buffer.from(await r.arrayBuffer()));
  } catch {
    res.status(502).end();
  }
}
