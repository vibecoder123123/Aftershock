import { send, currentPlayer, configured } from './_lib.js';

// Duo matchmaking ("signalling"): the two players swap their WebRTC connection details through here,
// then talk to each other directly. A room is tiny and short-lived: { host, guest, offer, answer, at }.
// Rooms live in Redis if the project has it, otherwise as one small file per room in the storage GitHub repo.
const REDIS_URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const REDIS_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const GH_REPO = process.env.GITHUB_REPO, GH_TOKEN = process.env.GITHUB_TOKEN;
const GH_API = process.env.GITHUB_API_URL || 'https://api.github.com';
const ghHead = { Authorization: `Bearer ${GH_TOKEN}`, Accept: 'application/vnd.github+json', 'User-Agent': 'aftershock' };
const TTL = 15 * 60e3;
const mem = new Map(); // last copy of each room this server instance saw, so polling can use cheap "not changed" checks

async function redis(...cmd) {
  const r = await fetch(REDIS_URL, { method: 'POST', headers: { Authorization: `Bearer ${REDIS_TOKEN}`, 'Content-Type': 'application/json' }, body: JSON.stringify(cmd) });
  const j = await r.json(); if (j.error) throw new Error(j.error); return j.result;
}
const ghUrl = code => `${GH_API}/repos/${GH_REPO}/contents/duo/${code}.json`;
async function getRoom(code) {
  if (REDIS_URL) { const v = await redis('GET', 'duo:' + code); return v ? { room: JSON.parse(v) } : { room: null }; }
  const was = mem.get(code);
  const r = await fetch(ghUrl(code), { cache: 'no-store', headers: { ...ghHead, 'Cache-Control': 'no-cache', ...(was ? { 'If-None-Match': was.etag } : {}) } });
  if (r.status === 304 && was) return was;
  if (r.status === 404) { mem.delete(code); return { room: null }; }
  if (!r.ok) throw new Error('storage ' + r.status);
  const j = await r.json(), out = { room: JSON.parse(Buffer.from(j.content, 'base64').toString('utf8') || 'null'), sha: j.sha, etag: r.headers.get('etag') || '' };
  mem.set(code, out); return out;
}
async function putRoom(code, room, sha) {
  if (REDIS_URL) return redis('SET', 'duo:' + code, JSON.stringify(room), 'PX', TTL);
  const r = await fetch(ghUrl(code), { method: 'PUT', headers: { ...ghHead, 'Content-Type': 'application/json' }, body: JSON.stringify({ message: 'duo room', content: Buffer.from(JSON.stringify(room)).toString('base64'), ...(sha ? { sha } : {}) }) });
  mem.delete(code);
  if (r.status === 409 || r.status === 422) return false; // someone else changed it first
  if (!r.ok) throw new Error('storage ' + r.status);
  return true;
}
async function delRoom(code, sha) {
  if (REDIS_URL) return redis('DEL', 'duo:' + code);
  if (!sha) return; mem.delete(code);
  await fetch(ghUrl(code), { method: 'DELETE', headers: { ...ghHead, 'Content-Type': 'application/json' }, body: JSON.stringify({ message: 'duo room closed', sha }) });
}
// change a room, retrying if two saves collide
async function change(code, fn) {
  for (let i = 0; i < 6; i++) {
    const { room, sha } = await getRoom(code), fresh = room && Date.now() - room.at < TTL ? room : null;
    const next = fn(fresh); if (!next || next.error) return next;
    next.at = Date.now();
    if (await putRoom(code, next, sha)) return next;
    await new Promise(w => setTimeout(w, 150 + Math.random() * 300));
  }
  return { error: 'The server is busy. Try again.' };
}
async function body(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  let raw = ''; for await (const c of req) { raw += c; if (raw.length > 40000) break; }
  try { return JSON.parse(raw || '{}'); } catch { return {}; }
}

export default async function handler(req, res) {
  if (!configured()) return send(res, 500, { error: 'The server is not set up yet.' });
  const p = await currentPlayer(req);
  if (!p || p.kicked) return send(res, 401, { error: 'Sign in first.' });
  if (p.banned) return send(res, 403, { error: 'This account is banned.' });
  try {
    if (req.method === 'GET') {
      const code = String(req.query.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
      const { room } = await getRoom(code), fresh = room && Date.now() - room.at < TTL ? room : null;
      return send(res, 200, { room: fresh });
    }
    if (req.method !== 'POST') return send(res, 405, { error: 'Not allowed.' });
    const b = await body(req), code = String(b.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5), sdp = String(b.sdp || '').slice(0, 30000), id = String(b.id || '').slice(0, 20);
    if (code.length !== 5) return send(res, 400, { error: 'Bad code.' });
    let out;
    if (b.op === 'host') out = await change(code, r => (r && r.hostLower !== p.lower ? { error: 'busy' } : { host: p.name, hostLower: p.lower, guest: '', offer: null, answer: null, id: '' }));
    else if (b.op === 'offer') out = await change(code, r => (!r ? { error: 'No game with that code.' } : { ...r, guest: p.name, offer: sdp, id, answer: null }));
    else if (b.op === 'answer') out = await change(code, r => (!r || r.hostLower !== p.lower ? { error: 'Not your room.' } : r.id !== id ? { error: 'stale' } : { ...r, answer: sdp }));
    else if (b.op === 'close') { const { room, sha } = await getRoom(code); if (room && room.hostLower === p.lower) await delRoom(code, sha); return send(res, 200, { ok: true }); }
    else return send(res, 400, { error: 'Unknown action.' });
    if (out && out.error) return send(res, out.error === 'busy' ? 409 : 400, { error: out.error });
    return send(res, 200, { ok: true });
  } catch (err) {
    return send(res, 500, { error: 'Online play server error: ' + err.message });
  }
}
