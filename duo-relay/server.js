// AFTERSHOCK Duo relay: a tiny WebSocket server that passes messages between the two players of a Duo room.
// Used when school or home networks block direct (WebRTC) connections. Deploy it anywhere that runs Node (Railway works on the school network).
// Clients connect to  wss://<host>/?room=ABCDE&role=h|g&name=Honk
import http from 'http';
import { WebSocketServer } from 'ws';

const PORT = process.env.PORT || 8080;
const rooms = new Map(); // code -> { h, g, at }
const ok = s => /^[A-Z0-9]{5}$/.test(s);

const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/plain', 'Access-Control-Allow-Origin': '*' });
  res.end(`AFTERSHOCK duo relay is running. Rooms open: ${rooms.size}\n`);
});
const wss = new WebSocketServer({ server, maxPayload: 256 * 1024 });

function sendSys(ws, sys, extra = {}) { if (ws && ws.readyState === 1) ws.send(JSON.stringify({ sys, ...extra })); }

wss.on('connection', (ws, req) => {
  const q = new URL(req.url, 'http://x').searchParams;
  const code = String(q.get('room') || '').toUpperCase(), role = q.get('role') === 'h' ? 'h' : 'g', name = String(q.get('name') || 'Player').slice(0, 20);
  if (!ok(code)) { sendSys(ws, 'error', { msg: 'bad code' }); return ws.close(); }
  let r = rooms.get(code);
  if (role === 'h') {
    if (r && r.h && r.h.readyState === 1) { sendSys(ws, 'error', { msg: 'busy' }); return ws.close(); }
    if (!r) { r = { h: null, g: null, at: Date.now() }; rooms.set(code, r); }
    r.h = ws; r.hn = name; sendSys(ws, 'hosting');
    if (r.g && r.g.readyState === 1) { sendSys(ws, 'open', { other: r.gn }); sendSys(r.g, 'open', { other: name }); }
  } else {
    if (!r || !r.h || r.h.readyState !== 1) { sendSys(ws, 'error', { msg: 'nohost' }); return ws.close(); }
    if (r.g && r.g.readyState === 1 && r.g !== ws) { try { r.g.close(); } catch { /* old guest */ } } // a retrying guest replaces the old attempt
    r.g = ws; r.gn = name;
    sendSys(ws, 'open', { other: r.hn }); sendSys(r.h, 'open', { other: name });
  }
  ws.alive = true; ws.on('pong', () => { ws.alive = true; });
  ws.on('message', (data, bin) => {
    const room = rooms.get(code); if (!room) return;
    const other = role === 'h' ? room.g : room.h;
    if (other && other.readyState === 1) other.send(data, { binary: bin });
  });
  ws.on('close', () => {
    const room = rooms.get(code); if (!room) return;
    if (room[role] !== ws) return;
    room[role] = null; sendSys(role === 'h' ? room.g : room.h, 'gone');
    if (role === 'h') { if (room.g) try { room.g.close(); } catch { /* gone */ } rooms.delete(code); }
  });
});

// drop dead sockets and old empty rooms
setInterval(() => {
  for (const ws of wss.clients) { if (!ws.alive) { ws.terminate(); continue; } ws.alive = false; try { ws.ping(); } catch { /* gone */ } }
  for (const [code, r] of rooms) if ((!r.h || r.h.readyState > 1) && (!r.g || r.g.readyState > 1)) rooms.delete(code);
}, 15000);

server.listen(PORT, () => console.log('duo relay on', PORT));
