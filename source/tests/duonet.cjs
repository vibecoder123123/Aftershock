// Real online Duo over WebRTC, with the real /api/duo matchmaking (backed by a fake in-memory Redis).
// Run from source/: node tests/duonet.cjs          direct WebRTC
//                   node tests/duonet.cjs relay    WebRTC blocked, everything through duo-relay/
//                   node tests/duonet.cjs badrelay relay unreachable, falls back to direct
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const PORT = 4821, RPORT = 4822, USE_RELAY = process.argv[2] === 'relay', BAD = process.argv[2] === 'badrelay', store = new Map();
process.env.KV_REST_API_URL = `http://localhost:${PORT}/redis`; process.env.KV_REST_API_TOKEN = 'x'; process.env.ADMIN_PASSWORD = 'test-only';
(async () => {
  const api = path.resolve(__dirname, '../../aftershock/api');
  const lib = await import(path.join(api, '_lib.js')), duo = (await import(path.join(api, 'duo.js'))).default;
  const srv = http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname === '/redis') { let raw = ''; for await (const c of req) raw += c; const [cmd, k, v] = JSON.parse(raw); let result = null;
      if (cmd === 'GET') result = store.has(k) ? store.get(k) : null; else if (cmd === 'SET') { store.set(k, v); result = 'OK'; } else if (cmd === 'DEL') { result = store.delete(k) ? 1 : 0; }
      res.setHeader('Content-Type', 'application/json'); return res.end(JSON.stringify({ result })); }
    if (u.pathname === '/api/duo') { req.query = Object.fromEntries(u.searchParams); return duo(req, res); }
    const f = path.join(__dirname, '../dist', u.pathname === '/' ? 'index.html' : u.pathname);
    if (fs.existsSync(f)) { res.setHeader('Content-Type', 'text/html'); return res.end(fs.readFileSync(f)); }
    res.statusCode = 404; res.end();
  }).listen(PORT);
  if (USE_RELAY) { process.env.PORT = RPORT; await import(path.resolve(__dirname, '../../duo-relay/server.js')); }
  // two accounts with real session cookies
  const cookie = async name => { const p = { name, lower: name.toLowerCase(), ...lib.newPass('pw'), sv: 0 }; store.set('player:' + p.lower, JSON.stringify(p)); let c = ''; lib.setSession({ setHeader: (k, v) => { c = v; } }, p); return /as=([^;]+)/.exec(c)[1]; };
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'] });
  const errs = [];
  const mk = async (n) => { const ctx = await b.newContext({ viewport: { width: 400, height: 225 } }); await ctx.addCookies([{ name: 'as', value: await cookie(n), url: `http://localhost:${PORT}` }]);
    const p = await ctx.newPage(); p.on('pageerror', x => errs.push(n + ': ' + x.message)); await p.addInitScript(([r]) => { delete window.AudioContext; if (r) { window.AS_RELAY = r; if (!r.includes('4999')) delete window.RTCPeerConnection; } }, [USE_RELAY ? `ws://localhost:${RPORT}` : BAD ? 'ws://localhost:4999' : '']);
    await p.goto(`http://localhost:${PORT}/index.html?test`); await p.waitForFunction(() => window.__AS); return p; };
  const H = await mk('Hosty'), Gp = await mk('Guesty');
  await H.click('#duob'); await H.click('#dhost');
  let code = ''; for (let i = 0; i < 40 && code.length !== 5; i++) { await H.waitForTimeout(250); code = (await H.textContent('#dcodeShow')).trim(); }
  console.log('code', code, '| host:', await H.textContent('#dstat'));
  await Gp.click('#duob'); await Gp.fill('#dcode', code); await Gp.click('#djoin');
  let ok = false;
  for (let i = 0; i < 80 && !ok; i++) { await H.waitForTimeout(500); ok = await H.evaluate(() => !document.getElementById('dstart').disabled); }
  console.log('host:', await H.textContent('#dstat'), '| guest:', await Gp.textContent('#dstat'), '| linked:', ok);
  if (ok) {
    await H.click('#dstart'); await H.waitForTimeout(500);
    for (let k = 0; k < 30; k++) { await H.evaluate(() => { for (let i = 0; i < 10; i++) __AS.step(1 / 60); }); await Gp.evaluate(() => { for (let i = 0; i < 10; i++) __AS.step(1 / 60); }); }
    console.log(JSON.stringify(await Gp.evaluate(() => ({ mode: __AS.G.mode, duo: !!__AS.G.duo, boss: __AS.G.boss ? __AS.G.boss.name : null }))));
  }
  console.log(USE_RELAY ? 'mode: relay (direct WebRTC disabled)' : 'mode: direct WebRTC'); console.log(errs.slice(0, 5).join('\n') || 'no errors'); await b.close(); srv.close(); process.exit(0);
})();
