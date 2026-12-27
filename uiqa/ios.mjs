// Real Safari on an iOS simulator, through Apple's own safaridriver. node uiqa/ios.mjs "iPhone SE" no,en n,lg,xl out
import fs from 'node:fs'; import { execSync, spawn } from 'node:child_process'; import { STATES, ADVISOR, js } from './states.mjs';
const [, , want, ls, fs_, out] = process.argv, B = 'http://localhost:4300', D = 'http://127.0.0.1:4444'; fs.mkdirSync(out, { recursive: true });
const sh = c => execSync(c, { encoding: 'utf8' }), sleep = ms => new Promise(r => setTimeout(r, ms));
const J = JSON.parse(sh('xcrun simctl list devices available -j')).devices; const pool = Object.entries(J).filter(([k]) => /iOS/.test(k)).sort((a, b) => b[0].localeCompare(a[0], undefined, { numeric: true })).flatMap(([k, d]) => d.map(x => ({ ...x, os: k.split('.').pop() })));
console.log(pool.map(d => d.os + ' ' + d.name).join('; ')); if (want === 'iPhone SE') { const rt = JSON.parse(sh('xcrun simctl list runtimes -j')).runtimes.filter(r => r.platform === 'iOS' && r.isAvailable).pop(); const u = sh(`xcrun simctl create 'iPhone SE' 'iPhone SE (3rd generation)' ${rt.identifier}`).trim(); pool.unshift({ name: 'iPhone SE', udid: u, os: rt.name, state: 'Shutdown' }); }
const dev = pool.find(d => d.name === want) || pool.find(d => d.name.startsWith(want)); if (!dev) throw Error('no ' + want); console.log('using', dev.os, dev.name);
if (dev.state !== 'Booted') sh(`xcrun simctl boot ${dev.udid}`); sh(`xcrun simctl bootstatus ${dev.udid} -b > /dev/null`); if (process.env.DARK) sh(`xcrun simctl ui ${dev.udid} appearance dark`);
const drv = spawn('safaridriver', ['-p', '4444', '--diagnose'], { stdio: 'inherit' }); drv.on('exit', c => console.log('driver exit', c)); await sleep(4000);
try { console.log('status', await (await fetch(D + '/status')).text()); } catch (e) { console.log('status', e.cause || e); console.log(sh('lsof -nP -iTCP -sTCP:LISTEN | grep -i safari || true')); }
const w = async (m, p, b) => { const r = await fetch(D + p, { method: m, headers: { 'content-type': 'application/json' }, body: b ? JSON.stringify(b) : undefined, signal: AbortSignal.timeout(240000) }); const j = await r.json(); if (j.value && j.value.error) throw Error(j.value.error + ' ' + String(j.value.message).slice(0, 200)); return j.value; };
let s; for (let i = 0; i < 3 && !s; i++) try { s = await w('POST', '/session', { capabilities: { alwaysMatch: { browserName: 'Safari', platformName: 'iOS', 'safari:useSimulator': true, 'safari:deviceUDID': dev.udid } } }); } catch (e) { console.log('session', e.message, e.cause || ''); await sleep(8000); }
if (!s) process.exit(1); console.log(JSON.stringify(s.capabilities)); const S = '/session/' + s.sessionId; await w('POST', S + '/timeouts', { script: 40000, pageLoad: 60000 });
const run = body => w('POST', S + '/execute/async', { script: `const done = arguments[arguments.length - 1]; (async () => { ${body} })().then(v => done({ v }), e => done({ e: String(e) }));`, args: [] }).then(r => { if (r && r.e) throw Error(r.e); return r && r.v; });
const probe = fs.readFileSync(new URL('./probe.js', import.meta.url), 'utf8'), res = [], id = dev.name.replace(/[^\w]+/g, '');
for (const lang of ls.split(',')) for (const font of fs_.split(',')) {
  const tag = `ios-${id}-${lang}-${font}`; await w('POST', S + '/url', { url: B + '/robots.txt' });
  await run(`localStorage.clear(); localStorage.setItem('pk-intro-v1','1'); localStorage.setItem('pk-help-hint','9'); localStorage.setItem('pk-lang','${lang}'); ${font === 'n' ? '' : `localStorage.setItem('pk-font','${font}');`}`);
  for (const [n, url, body, mode] of [...STATES, ...ADVISOR]) {
    try {
      if (url) { if (mode) await fetch(`${B}/__mode/${mode}`); if (n.startsWith('adv')) await run(mode === 'out' ? `localStorage.removeItem('pk-adv')` : `localStorage.setItem('pk-adv','1')`); await w('POST', S + '/url', { url: B + url }); await run(`for (let i = 0; i < 100 && document.getElementById('panel') && !performance.getEntriesByName('pk:boot-done').length; i++) await new Promise(r => setTimeout(r, 100)); await new Promise(r => setTimeout(r, 900));`); }
      await run(js(body)); const iss = await run(`${probe}; await document.fonts.ready; await new Promise(r => setTimeout(r, 350)); return window.__probe();`);
      for (const i of iss) res.push({ tag, state: n, ...i });
      const f = `${out}/${tag}-${n}`; sh(`xcrun simctl io ${dev.udid} screenshot --type=png "${f}.png" 2>/dev/null; sips -Z 1100 -s format jpeg -s formatOptions 70 "${f}.png" --out "${f}.jpg" >/dev/null; rm "${f}.png"`);
    } catch (e) { res.push({ tag, state: n, k: 'STEP FAILED', at: '', text: '', d: e.message.slice(0, 200) }); }
  }
  fs.writeFileSync(`${out}/ios-${id}.json`, JSON.stringify(res)); console.log(tag, res.length);
}
await w('DELETE', S).catch(() => {}); drv.kill(); process.exit(0);
