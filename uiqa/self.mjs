// Real phones' browsers without a driver: the page asks this process what to do next.
// node uiqa/self.mjs ios "iPhone 17 Pro" no,en n,xl out   |   node uiqa/self.mjs android pixel7 no,en n,xl out
import fs from 'node:fs'; import { execSync } from 'node:child_process'; import { STATES, ADVISOR, js } from './states.mjs';
const [, , sys, want, ls, fs_, out] = process.argv, B = 'http://localhost:4300'; fs.mkdirSync(out, { recursive: true });
process.argv[2] = '4300'; process.env.SELF = '1'; const { ask, waitNew, variant } = await import('./server.mjs');
const sh = c => execSync(c, { encoding: 'utf8', timeout: 240000 }), sleep = ms => new Promise(r => setTimeout(r, ms)); let snap, open, id;
if (sys === 'ios') {
  const J = JSON.parse(sh('xcrun simctl list devices available -j')).devices, pool = Object.entries(J).filter(([k]) => /iOS/.test(k)).sort((a, b) => b[0].localeCompare(a[0], undefined, { numeric: true })).flatMap(([k, d]) => d.map(x => ({ ...x, os: k.split('.').pop() })));
  let dev; if (want === 'iPhone SE') { const rt = JSON.parse(sh('xcrun simctl list runtimes -j')).runtimes.filter(r => r.platform === 'iOS' && r.isAvailable).pop(); dev = { name: want, os: rt.name, udid: sh(`xcrun simctl create 'iPhone SE' 'iPhone SE (3rd generation)' ${rt.identifier}`).trim() }; }
  dev ||= pool.find(d => d.name === want) || pool.find(d => d.name.startsWith(want)); console.log('using', dev.os, dev.name);
  try { sh(`xcrun simctl boot ${dev.udid}`); } catch {} sh(`xcrun simctl bootstatus ${dev.udid} -b > /dev/null`); id = dev.name.replace(/[^\w]+/g, '');
  open = u => sh(`xcrun simctl openurl ${dev.udid} '${u}'`); snap = f => sh(`xcrun simctl io ${dev.udid} screenshot --type=png "${f}.png" 2>/dev/null; sips -Z 1100 -s format jpeg -s formatOptions 70 "${f}.png" --out "${f}.jpg" >/dev/null; rm "${f}.png"`);
} else {
  id = want; console.log(sh('adb shell dumpsys package com.android.chrome | grep versionName | head -1'), 'Android', sh('adb shell getprop ro.build.version.release'), sh('adb shell wm size'));
  sh('adb reverse tcp:4300 tcp:4300'); sh(`adb shell "echo 'chrome --disable-fre --no-default-browser-check --no-first-run' > /data/local/tmp/chrome-command-line"`); sh('adb shell am set-debug-app --persistent com.android.chrome');
  open = u => sh(`adb shell am start -a android.intent.action.VIEW -d '${u}' com.android.chrome`); snap = f => sh(`adb exec-out screencap -p > /tmp/s.png && convert /tmp/s.png -resize x1100 -quality 70 "${f}.jpg"`);
}
let up = false; for (let i = 0; i < 6 && !up; i++) { const w = waitNew(); try { open(B + '/__blank'); } catch (e) { console.log(String(e).slice(0, 300)); } up = await Promise.race([w.then(() => true), sleep(40000).then(() => false)]); snap(`${out}/start-${i}`); console.log('open', i, up); }
if (!up) process.exit(1);
const go = async u => { const w = waitNew(); ask(`location.href = ${JSON.stringify(u)}`).catch(() => {}); if (!await Promise.race([w.then(() => 1), sleep(process.env.ONLY ? 90000 : 45000)])) throw Error('page did not come'); };
// does Safari live through the map page, and if not, is it the map engine? Today's site (main) and the new one
const works = {}; if (!process.env.ONLY) for (const [d, dist] of [['main', '../dist-main'], ['new', '../web/dist']]) for (const v of ['plain', 'nogl', 'hang']) {
  if (sys !== 'ios') break; variant(dist, v); let r;
  try { const w = waitNew(); open(B + '/__blank?' + d + v); await Promise.race([w, sleep(30000)]); await ask(`localStorage.clear(); localStorage.setItem('pk-intro-v1','1')`, 15000); await go('/'); await sleep(9000); r = 'alive ' + JSON.stringify(await ask(`return [document.body.className, !!document.querySelector('.maplibregl-canvas'), performance.getEntriesByName('pk:boot-done').length, performance.getEntriesByType('navigation')[0].type]`, 12000)); } catch (e) { r = 'DEAD ' + e.message; }
  snap(`${out}/try-${d}-${v}`); console.log(new Date().toISOString(), 'try', d, v, r); works[d + v] = r.startsWith('alive');
}
if (process.env.ONLY) works.newhang = 1;
if (sys === 'ios') { const v = ['plain', 'hang', 'nogl'].find(v => works['new' + v]); console.log('going on with', v); if (!v) process.exit(1); variant('../web/dist', v); const w = waitNew(); open(B + '/__blank?go'); await Promise.race([w, sleep(30000)]); }
let bad = 0;
// a cold simulator needs several tries at the first page
for (let i = 0; process.env.ONLY && i < 8; i++) { try { const w = waitNew(); open(B + '/?warm' + i); if (!await Promise.race([w.then(() => 1), sleep(60000)])) throw Error('page did not come'); await sleep(5000); console.log('warm', i, await ask('return document.body.className + performance.getEntriesByName("pk:boot-done").length', 30000)); if (i > 0) break; } catch (e) { console.log('warm', i, String(e.message).slice(0, 80)); snap(`${out}/warm-${i}`); } }
const probe = fs.readFileSync(new URL('./probe.js', import.meta.url), 'utf8'), res = []; console.log(JSON.stringify(await ask('return { ua: navigator.userAgent, w: innerWidth, h: innerHeight, dpr: devicePixelRatio }')));
for (const lang of ls.split(',')) for (const font of fs_.split(',')) {
  const tag = `${sys}-${id}-${lang}-${font}`; await go('/__blank?' + tag);
  await ask(`localStorage.clear(); localStorage.setItem('pk-intro-v1','1'); localStorage.setItem('pk-help-hint','9'); localStorage.setItem('pk-lang','${lang}'); ${font === 'n' ? '' : `localStorage.setItem('pk-font','${font}');`}`);
  const S = `tap($('#searchov-btn')); await z(900);`, H = `type('#ov-q', 'berg'); await z(600);`, C = `closeSearchOv(); await z(500);`;
  const LIST = process.env.ONLY ? [['map', '/', ``], ['m-search', null, S], ['m-hits', null, H], ['m-closed', null, C], ['list', null, `setView('list'); await z(700);`], ['l-search', null, S], ['l-hits', null, H], ['l-closed', null, C],
    ['near', null, `const b = all('#listview button').find(b => /Nær/.test(b.textContent)); tap(b); await z(900);`], ['adv-hello', '/radgiver', `await z(900);`, 'in'], ['adv-search', null, S], ['adv-hits', null, H], ['adv-closed', null, C]] : [...STATES, ...ADVISOR];
  for (const [n, url, body, mode] of LIST) {
    try {
      if (url) { if (mode) await fetch(`${B}/__mode/${mode}`); if (n.startsWith('adv')) await ask(mode === 'out' ? `localStorage.removeItem('pk-adv')` : `localStorage.setItem('pk-adv','1')`); await go(url); await ask(`for (let i = 0; i < 100 && document.getElementById('panel') && !performance.getEntriesByName('pk:boot-done').length; i++) await new Promise(r => setTimeout(r, 100)); await new Promise(r => setTimeout(r, 900));`); }
      await ask(js(body)); for (const i of await ask(`${probe}; await document.fonts.ready; await new Promise(r => setTimeout(r, 350)); return window.__probe();`)) res.push({ tag, state: n, ...i });
      snap(`${out}/${tag}-${n}`); bad = 0;
    } catch (e) { res.push({ tag, state: n, k: 'STEP FAILED', at: '', text: '', d: String(e.message).slice(0, 200) }); console.log(tag, n, e.message); snap(`${out}/${tag}-${n}-FAILED`); if (++bad > 3) { fs.writeFileSync(`${out}/${sys}-${id}.json`, JSON.stringify(res)); process.exit(1); } }
  }
  fs.writeFileSync(`${out}/${sys}-${id}.json`, JSON.stringify(res)); console.log(new Date().toISOString(), tag, res.length);
}
process.exit(0);
