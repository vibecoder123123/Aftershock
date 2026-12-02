import { db, OWNER, newPass, same, ownerPassword, configured, inviteCode, send, readBody, annList, unsavedSeen, unsavedStats, mergeStats } from './_lib.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'Not allowed.' });
  if (!configured()) return send(res, 500, { error: 'The server is not set up yet.' });
  const b = await readBody(req);
  if (!same(b.password || '', ownerPassword())) { await new Promise(r => setTimeout(r, 700)); return send(res, 403, { error: 'Wrong password.' }); }
  const key = 'player:' + String(b.name || '').toLowerCase();
  if (b.action === 'backup') return send(res, 200, { backup: await db.dump(), at: Date.now() });
  let newLoginKey;
  if (b.action === 'reset') {
    if (String(b.name || '').toLowerCase() === OWNER) return send(res, 400, { error: 'Honk logs in with the owner password.' });
    const p = await db.get(key); if (!p) return send(res, 404, { error: 'Player not found.' });
    // you can type the new password yourself; leave it blank to get a random 6-digit one
    const chosen = String(b.newPassword || '').trim();
    if (chosen && (chosen.length < 4 || chosen.length > 64)) return send(res, 400, { error: 'New password needs 4 to 64 characters.' });
    newLoginKey = chosen || String(Math.floor(100000 + Math.random() * 900000)); await db.set(key, { ...p, ...newPass(newLoginKey), sv: (p.sv || 0) + 1 });
  }
  if (b.action === 'kick') {
    if (String(b.name || '').toLowerCase() === OWNER) return send(res, 400, { error: 'You cannot kick yourself.' });
    const p = await db.get(key); if (!p) return send(res, 404, { error: 'Player not found.' });
    await db.set(key, { ...p, kick: Date.now() });
  }
  if (b.action === 'announce') {
    const text = String(b.text || '').trim().slice(0, 200);
    if (!text) return send(res, 400, { error: 'Type a message first.' });
    const list = annList(await db.get('setting:announce'));
    if (list.length >= 10) return send(res, 400, { error: 'Remove an announcement first (10 max).' });
    await db.set('setting:announce', [...list, { id: Date.now() + Math.floor(Math.random() * 1000), text }]);
  }
  if (b.action === 'srdel') {
    // remove one player's speedrun time (for a time that looks wrong)
    const all = (await db.get('speedrun')) || {}, cat = b.cat === 'frost' ? 'frost' : 'main';
    if (all[cat]) { delete all[cat][String(b.name || '').toLowerCase()]; await db.set('speedrun', all); }
  }
  if (b.action === 'unannounce') {
    // removes only the exact message clicked, so a slow or repeated click can never remove a newer one
    await db.set('setting:announce', annList(await db.get('setting:announce')).filter(a => a.id !== b.id));
  }
  if (['ban', 'unban', 'remove'].includes(b.action)) {
    if (String(b.name || '').toLowerCase() === OWNER) return send(res, 400, { error: 'You cannot ban yourself.' });
    const p = await db.get(key); if (!p) return send(res, 404, { error: 'Player not found.' });
    if (b.action === 'remove') await db.del(key); else await db.set(key, { ...p, banned: b.action === 'ban' });
  }
  if (b.action === 'invite') {
    const code = String(b.code || '').trim();
    if (code.length < 3 || code.length > 40) return send(res, 400, { error: 'Use 3 to 40 characters.' });
    await db.set('setting:invite', code);
  }
  const seen = { ...((await db.get('seen')) || {}), ...unsavedSeen() }, stats = mergeStats(await db.get('stats'), unsavedStats());
  const players = (await db.list('player:')).map(p => ({ name: p.name, banned: !!p.banned, created: p.created, owner: !!p.owner, seen: seen[p.lower] || 0, stats: stats[p.lower] || null })).sort((x, y) => (y.seen - x.seen) || (x.created - y.created));
  return send(res, 200, { speedrun: (await db.get('speedrun')) || {}, players, announce: annList(await db.get('setting:announce')), invite: await inviteCode(), now: Date.now(), newKey: newLoginKey, keyFor: newLoginKey ? b.name : undefined });
}
