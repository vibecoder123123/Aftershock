import crypto from 'node:crypto';
import { db, send, readBody, currentPlayer, ownerPassword, configured } from './_lib.js';

// Speedrun leaderboard. A run gets a signed start ticket from the server; the finish is only accepted
// for that player and category, no faster than real time has passed since the ticket, and above a sane minimum.
const CATS = ['main', 'frost'];
const MIN_MS = process.env.SR_TEST_MIN ? { main: +process.env.SR_TEST_MIN, frost: +process.env.SR_TEST_MIN } : { main: 6 * 60e3, frost: 3 * 60e3 };
const MAX_MS = 6 * 3600e3;
const sign = s => crypto.createHmac('sha256', 'aftershock-speedrun:' + ownerPassword()).update(s).digest('hex');
const board = all => Object.fromEntries(CATS.map(c => [c, Object.entries((all && all[c]) || {}).map(([lower, r]) => ({ lower, name: r.name, ms: r.ms, at: r.at })).sort((a, b) => a.ms - b.ms).slice(0, 25)]));

export default async function handler(req, res) {
  if (!configured()) return send(res, 500, { error: 'The server is not set up yet.' });
  if (req.method === 'GET') return send(res, 200, { board: board(await db.get('speedrun')) });
  if (req.method !== 'POST') return send(res, 405, { error: 'Not allowed.' });
  const p = await currentPlayer(req);
  if (!p || p.kicked) return send(res, 401, { error: 'Sign in first.' });
  if (p.banned) return send(res, 403, { error: 'This account is banned.' });
  const b = await readBody(req), cat = CATS.includes(b.cat) ? b.cat : null;
  if (!cat) return send(res, 400, { error: 'Unknown category.' });

  if (b.action === 'start') {
    const raw = `${p.lower}.${cat}.${Date.now()}`;
    return send(res, 200, { ticket: `${raw}.${sign(raw)}` });
  }
  if (b.action === 'finish') {
    const [lower, c, t, sig] = String(b.ticket || '').split('.');
    const good = lower === p.lower && c === cat && sig && sig.length === 64 && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(sign(`${lower}.${c}.${t}`)));
    if (!good) return send(res, 400, { error: 'This run could not be verified.' });
    const ms = Math.round(Number(b.ms)), elapsed = Date.now() - Number(t);
    if (!Number.isFinite(ms) || ms < MIN_MS[cat] || ms > MAX_MS || ms > elapsed + 5000) return send(res, 400, { error: 'That time could not be verified.' });
    const all = (await db.get('speedrun')) || {};
    const cur = all[cat] || {}, prev = cur[p.lower];
    const best = !prev || ms < prev.ms;
    if (best) { cur[p.lower] = { name: p.name, ms, at: Date.now() }; all[cat] = cur; await db.set('speedrun', all); }
    const list = board(all)[cat], rank = list.findIndex(r => r.lower === p.lower) + 1;
    return send(res, 200, { best, prev: prev ? prev.ms : null, rank, board: board(all) });
  }
  return send(res, 400, { error: 'Unknown action.' });
}
