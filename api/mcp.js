// Snout for AI apps: a small read-only MCP server. No keys, no wallet, nothing stored.
// Speaks the 2026-07-28 protocol and the older initialize handshake.
import { stocks, verdict, usd, address } from './_lib.js';

const NOW = '2026-07-28', OLD = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const INFO = { name: 'snout', title: 'Snout', version: '1.0.0', websiteUrl: 'https://snout.lol', icons: [{ src: 'https://snout.lol/logo.png', mimeType: 'image/png' }] };
const HELP = "Snout checks tokens on Robinhood Chain against Robinhood's official list of Stock Tokens. Use check_contract when someone asks whether a stock token is real or fake, and official_contract when they want the right address. Being on the list, or trading against a real stock, does not make a token a good or safe buy. Snout is independent and not affiliated with Robinhood.";
const only = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true };
const TOOLS = [
  { name: 'check_contract', title: 'Check a contract', description: "Tell whether a token contract on Robinhood Chain is an official Robinhood Stock Token, a fake using a stock's ticker and name, a token whose pool holds an official stock, or none of these. For fakes it also gives what the pool shows and how much real money is in it.", inputSchema: { type: 'object', properties: { address: { type: 'string', description: 'Contract address on Robinhood Chain: 0x and 40 hex characters' } }, required: ['address'], additionalProperties: false }, annotations: only },
  { name: 'official_contract', title: 'Find the official contract', description: "Give the official Robinhood Chain contract address of a Robinhood Stock Token, from its ticker, such as NVDA.", inputSchema: { type: 'object', properties: { ticker: { type: 'string', description: 'Stock ticker, such as NVDA' } }, required: ['ticker'], additionalProperties: false }, annotations: only },
  { name: 'list_fakes', title: 'List known fakes', description: 'List the fake stock tokens Snout currently finds on Robinhood Chain, largest claimed pool first.', inputSchema: { type: 'object', properties: { limit: { type: 'integer', minimum: 1, maximum: 24, description: 'How many to return, 10 by default' } }, additionalProperties: false }, annotations: only }
];

const memo = new Map();
const cached = async (k, ms, f) => {
  const m = memo.get(k);
  if (m && Date.now() - m.at < ms) return m.v;
  const v = await f();
  if (memo.size > 500) memo.clear();
  memo.set(k, { at: Date.now(), v });
  return v;
};
class Bad extends Error {}

const RUN = {
  async check_contract({ address: raw }) {
    const a = address(String(raw || '').trim());
    if (!a) throw new Bad('That is not a contract address. It starts with 0x and has 42 characters.');
    const v = await cached('v' + a, 60e3, () => verdict(a)), link = 'https://snout.lol/check/' + a;
    const say = {
      real: () => `Real. ${a} is on Robinhood's official list as ${v.t}.`,
      fake: () => `Fake. ${a} poses as ${v.t}, but it is not on Robinhood's official list. Its pool shows ${usd(v.shown)}, with ${usd(v.real)} of real money in it.`,
      pair: () => `Not a stock. ${a} is a token whose pool holds Robinhood's official ${v.t}. The pool shows ${usd(v.shown)}. The token itself can still go to zero.`,
      none: () => `${a} is not on Robinhood's official list of Stock Tokens, and Snout found no pool against an official stock.${v.same ? ` It does use the ticker ${v.same}, but its name does not claim to be the company.` : ''} It may be an unrelated token, or not a token at all.`
    }[v.k]();
    return [`${say}\n${link}`, { verdict: { real: 'real', fake: 'fake', pair: 'paired_with_stock', none: 'not_a_stock' }[v.k], address: a, ...(v.t ? { ticker: v.t } : {}), ...(v.shown != null ? { pool_shows_usd: Math.round(v.shown) } : {}), ...(v.real != null ? { real_money_usd: Math.round(v.real * 100) / 100 } : {}), link }];
  },
  async official_contract({ ticker }) {
    const q = String(ticker || '').trim().replace(/^\$/, '');
    if (!/^[A-Za-z][A-Za-z.]{0,9}$/.test(q)) throw new Bad('Give a stock ticker, such as NVDA.');
    const list = await cached('list', 600e3, stocks), up = q.toUpperCase();
    const s = list.find(x => x[0].toUpperCase() === up);
    if (!s) return [`${up} is not on Robinhood's official list, so any token on Robinhood Chain using that ticker is not a Robinhood Stock Token.`, { found: false, ticker: up }];
    return [`The official ${s[0]} contract on Robinhood Chain is ${s[2]}.\nhttps://snout.lol/check/${s[2]}`, { found: true, ticker: s[0], address: s[2], link: 'https://snout.lol/check/' + s[2] }];
  },
  async list_fakes({ limit }) {
    const n = Math.min(24, Math.max(1, Math.floor(Number(limit)) || 10));
    const pull = (q, ms) => fetch('https://snout.lol/api/hunt' + q, { signal: AbortSignal.timeout(ms) }).then(r => { if (!r.ok) throw new Error('hunt ' + r.status); return r.json(); });
    const h = await cached('hunt', 300e3, async () => {
      const m = await pull('', 20000), more = await Promise.allSettled(Array.from({ length: m.parts || 0 }, (_, i) => pull('?p=' + i, 3000))), all = new Map(m.fakes.map(x => [x.ad, x]));
      for (const p of more) if (p.status === 'fulfilled') { m.checked = m.checked.concat(p.value.checked); for (const x of p.value.fakes) all.set(x.ad, x); }
      return { ...m, total: Math.max(m.total, all.size), fakes: [...all.values()].sort((x, y) => y.shown - x.shown) };
    });
    const f = h.fakes.slice(0, n).map(x => ({ ticker: x.s, address: x.ad, pool_shows_usd: Math.round(x.shown), real_money_usd: Math.round(x.real * 100) / 100 }));
    return [`Snout last found ${h.total} fakes across ${h.checked.length} tickers, at ${new Date(h.at).toISOString()}. It does not search every ticker, so a token missing here is not proven real.\n` + f.map(x => `${x.ticker} ${x.address}: pool shows ${usd(x.pool_shows_usd)}, real money ${usd(x.real_money_usd)}`).join('\n'), { total: h.total, checked_at: new Date(h.at).toISOString(), fakes: f }];
  }
};

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept, Authorization, Mcp-Protocol-Version, Mcp-Method, Mcp-Name, Mcp-Session-Id, Last-Event-ID');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') {
    // someone opened the address in a browser: show them what it is for
    if (req.method === 'GET' && /text\/html/.test(req.headers.accept || '')) return res.redirect(302, '/ai');
    res.setHeader('Allow', 'POST, OPTIONS');
    return res.status(405).json({ error: 'Send MCP requests with POST' });
  }
  const fail = (http, id, code, message, data) => res.status(http).json({ jsonrpc: '2.0', ...(id !== undefined ? { id } : {}), error: { code, message, ...(data ? { data } : {}) } });
  let m;
  try { m = typeof req.body === 'string' ? JSON.parse(req.body) : req.body; } catch { return fail(400, undefined, -32700, 'Parse error'); }
  if (!m || Array.isArray(m) || typeof m !== 'object' || m.jsonrpc !== '2.0') return fail(400, undefined, -32600, 'Send one JSON-RPC 2.0 message');
  if (m.id === undefined || typeof m.method !== 'string') return res.status(202).end();
  if (typeof m.id !== 'string' && typeof m.id !== 'number') return fail(400, undefined, -32600, 'Bad id');

  const p = m.params && typeof m.params === 'object' ? m.params : {}, meta = p._meta || {}, asked = meta['io.modelcontextprotocol/protocolVersion'], modern = asked !== undefined;
  const h = k => req.headers[k];
  if (modern) {
    if (asked !== NOW) return fail(400, m.id, -32022, 'Unsupported protocol version', { supported: [NOW], requested: String(asked) });
    if (typeof meta['io.modelcontextprotocol/clientCapabilities'] !== 'object') return fail(400, m.id, -32602, 'Missing client capabilities');
    if ((h('mcp-protocol-version') && h('mcp-protocol-version') !== asked) || (h('mcp-method') && h('mcp-method') !== m.method) || (m.method === 'tools/call' && h('mcp-name') && h('mcp-name') !== p.name)) return fail(400, m.id, -32020, 'Headers do not match the message');
  }
  const ok = (r, keep) => res.status(200).json({ jsonrpc: '2.0', id: m.id, result: modern ? { resultType: 'complete', ...r, ...(keep ? { ttlMs: 3600000, cacheScope: 'public' } : {}), _meta: { 'io.modelcontextprotocol/serverInfo': INFO } } : r });

  if (m.method === 'server/discover' && modern) return ok({ supportedVersions: [NOW], capabilities: { tools: {} }, instructions: HELP }, true);
  if (m.method === 'initialize' && !modern) return ok({ protocolVersion: OLD.includes(p.protocolVersion) ? p.protocolVersion : OLD[0], capabilities: { tools: {} }, serverInfo: INFO, instructions: HELP });
  if (m.method === 'ping' && !modern) return ok({});
  if (m.method === 'tools/list') return ok({ tools: TOOLS }, true);
  if (m.method === 'tools/call') {
    if (!Object.hasOwn(RUN, p.name)) return fail(modern ? 400 : 200, m.id, -32602, 'Unknown tool');
    try {
      const [text, data] = await RUN[p.name](p.arguments || {});
      return ok({ content: [{ type: 'text', text }], structuredContent: data });
    } catch (e) {
      return ok({ isError: true, content: [{ type: 'text', text: e instanceof Bad ? e.message : "Couldn't check right now: a data source did not answer. This says nothing about the token. Try again in a minute." }] });
    }
  }
  return fail(modern ? 404 : 200, m.id, -32601, 'Method not found');
}
