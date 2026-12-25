import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { verdict, usd, address } from './_lib.js';

let html = '';
const SAY = {
  fake: v => [`Fake ${v.t}`, `It calls itself ${v.t}, but Robinhood didn't issue it. Pool shows ${usd(v.shown)}. Real money inside: ${usd(v.real)}.`],
  real: v => [`Real ${v.t}`, "This contract is on Robinhood's official list."],
  pair: v => [`Paired with ${v.t}`, `The pool holds Robinhood's official ${v.t}. The token itself can still go to zero.`],
  none: v => ['Not a Stock Token', `${v.same ? `It uses the ticker ${v.same}, but this` : 'This'} contract isn't on Robinhood's official list.`]
};

export default async function handler(req, res) {
  const a = address(req.query.a);
  if (!a) return res.redirect(307, '/');
  html ||= readFileSync(join(process.cwd(), 'index.html'), 'utf8');
  let v = null;
  try { v = await Promise.race([verdict(a), new Promise((_, no) => setTimeout(no, 5000))]); } catch {}
  let out = html;
  if (v) {
    const [t, d] = SAY[v.k](v), set = (k, val) => { out = out.replace(new RegExp(`(<meta (?:property|name)="${k}" content=")[^"]*`), (_, h) => h + val.replace(/&/g, '&amp;').replace(/"/g, '&quot;')); };
    set('og:title', `${t} | Snout`); set('og:description', d); set('description', d);
    set('og:image', `https://snout.lol/api/card?a=${a}`); set('og:url', `https://snout.lol/check/${a}`);
    out = out.replace(/<title>[^<]*<\/title>/, () => `<title>${t} | Snout</title>`).replace('<link rel="canonical" href="https://snout.lol/">', `<link rel="canonical" href="https://snout.lol/check/${a}">`);
  }
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', v ? 'public, s-maxage=300, stale-while-revalidate=3600' : 'no-store');
  res.status(200).send(out);
}
