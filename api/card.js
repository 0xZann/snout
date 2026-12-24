import { deflateSync, inflateSync, crc32 } from 'node:zlib';
import { verdict, usd, address } from './_lib.js';
import art from './_art.js';

const W = 1200, H = 630, CREAM = [255, 240, 220], PINK = [255, 111, 142], INK = [26, 18, 22], cache = {};
const unpack = s => inflateSync(Buffer.from(s, 'base64'));
function background(k) {
  const d = Buffer.from(cache[k] ||= unpack(art.bg[k]));
  for (let y = 0; y < H; y++) for (let i = y * W * 3 + 3, e = (y + 1) * W * 3; i < e; i++) d[i] = d[i] + d[i - 3];
  return d;
}
function text(px, s, x, y, font, c) {
  const f = art.font[font], g = cache[font] ||= unpack(f.px);
  for (const ch of s) {
    const m = f.m[ch];
    if (!m) continue;
    const [gx, gw, adv] = m, ox = Math.round(x) - 6;
    for (let j = 0; j < f.h; j++) for (let i = 0; i < gw; i++) {
      const a = g[j * f.w + gx + i], X = ox + i, Y = y + j;
      if (!a || X < 0 || X >= W || Y >= H) continue;
      const o = (Y * W + X) * 3;
      for (let k = 0; k < 3; k++) px[o + k] += (c[k] - px[o + k]) * a / 255;
    }
    x += adv + f.ls;
  }
}
const chunk = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]), l = Buffer.alloc(4), c = Buffer.alloc(4); l.writeUInt32BE(d.length); c.writeUInt32BE(crc32(b) >>> 0); return Buffer.concat([l, b, c]); };
export function png(px) {
  const S = W * 3, raw = Buffer.alloc((S + 1) * H), h = Buffer.alloc(13);
  for (let y = 0; y < H; y++) { const r = y * (S + 1), p = y * S; raw[r] = 1; for (let i = 0; i < S; i++) raw[r + 1 + i] = px[p + i] - (i > 2 ? px[p + i - 3] : 0); }
  h.writeUInt32BE(W); h.writeUInt32BE(H, 4); h[8] = 8; h[9] = 2;
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', h), chunk('IDAT', deflateSync(raw, { level: 6 })), chunk('IEND', Buffer.alloc(0))]);
}
export function draw(v, a) {
  const px = background(v.k), end = a.slice(0, 6) + '\u2026' + a.slice(-4);
  if (v.k === 'fake') { text(px, v.t, 64, 186, 'big', CREAM); text(px, usd(v.shown), 64, 368, 'mid', CREAM); text(px, usd(v.real), 64, 466, 'mid', PINK); }
  if (v.k === 'real') { text(px, v.t, 64, 186, 'big', INK); text(px, end, 64, 378, 'sm', INK); }
  if (v.k === 'pair') { text(px, v.t, 64, 160, 'big', PINK); text(px, usd(v.shown), 64, 368, 'mid', CREAM); }
  if (v.k === 'none') text(px, end, 64, 404, 'sm', CREAM);
  return png(px);
}

export default async function handler(req, res) {
  const a = address(req.query.a);
  if (!a) return res.status(400).json({ error: 'Bad address' });
  try {
    const out = draw(await verdict(a), a);
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'public, s-maxage=600, stale-while-revalidate=86400');
    res.status(200).send(out);
  } catch {
    // no answer from the sources: show the general card, never a guess
    res.setHeader('Cache-Control', 'no-store');
    res.redirect(302, 'https://snout.lol/og-card.png');
  }
}
