// node uiqa/run.mjs <engine> <views,…> [langs] [fonts] [outdir]; engine: chromium|firefox|webkit|msedge|chrome
import { createRequire } from 'node:module'; import fs from 'node:fs'; import { STATES, ADVISOR, js } from './states.mjs';
let pw; try { pw = createRequire(import.meta.url)('playwright'); } catch { pw = createRequire('/opt/node22/lib/node_modules/')('playwright'); }
const [, , engine, vs, ls = 'no,en', fs_ = 'n,xl', out = '/tmp/uiqa'] = process.argv, PORT = process.env.PORT || 4300, B = `http://localhost:${PORT}`;
const phone = (w, h, x = {}) => ({ viewport: { width: w, height: h }, hasTouch: true, isMobile: engine !== 'firefox', deviceScaleFactor: 2, ...x });
export const VIEWS = { p320: phone(320, 568), p360: phone(360, 640), p375: phone(375, 667), p390: phone(390, 664), p402: phone(402, 715), p412: phone(412, 780), p430: phone(430, 760), land667: phone(667, 331), land844: phone(844, 340), t600: phone(600, 960), t768: phone(768, 1024), t820: phone(820, 1180), t1024: phone(1024, 768), d1024: { viewport: { width: 1024, height: 700 } }, d1280: { viewport: { width: 1280, height: 640 } }, d1440: { viewport: { width: 1440, height: 810 } }, d1920: { viewport: { width: 1920, height: 960 } }, d2560: { viewport: { width: 2560, height: 1300 } } };
const probe = fs.readFileSync(new URL('./probe.js', import.meta.url), 'utf8'); fs.mkdirSync(out, { recursive: true });
const chan = engine === 'msedge' || engine === 'chrome'; const b = await pw[chan ? 'chromium' : engine].launch({ ...(chan ? { channel: engine } : {}), ...(engine === 'firefox' || engine === 'webkit' ? {} : { ignoreDefaultArgs: ['--hide-scrollbars'] }) });
const res = [], net = !!process.env.NET;
for (const v of vs.split(',')) for (const lang of ls.split(',')) for (const font of fs_.split(',')) {
  const dark = process.env.DARK ? true : (v.length + font.length) % 2 === 0;
  const c = await b.newContext({ ...VIEWS[v], locale: lang === 'no' ? 'nb-NO' : 'en-GB', colorScheme: dark ? 'dark' : 'light', reducedMotion: 'reduce' });
  if (!net) await c.route(/^https?:\/\/(?!localhost)/, r => r.abort());
  await c.addInitScript(([l, f]) => { localStorage.setItem('pk-intro-v1', '1'); localStorage.setItem('pk-help-hint', '9'); if (!localStorage.getItem('pk-lang')) localStorage.setItem('pk-lang', l); if (f !== 'n') localStorage.setItem('pk-font', f); }, [lang, font]);
  const p = await c.newPage(); p.setDefaultTimeout(20000); const errs = []; p.on('pageerror', e => errs.push(String(e).slice(0, 200)));
  const tag = `${engine}-${v}-${lang}-${font}${dark ? '-dark' : ''}`;
  const list = [...STATES, ...ADVISOR].filter(s => !process.env.ONLY || new RegExp(process.env.ONLY).test(s[0]));
  for (const [n, url, body, mode] of list) {
    try {
      if (url) { if (mode) await fetch(`${B}/__mode/${mode}`); if (n.startsWith('adv')) await p.evaluate(m => m === 'out' ? localStorage.removeItem('pk-adv') : localStorage.setItem('pk-adv', '1'), mode).catch(() => {}); await p.goto(B + url); await p.waitForFunction(() => !document.getElementById('panel') || performance.getEntriesByName('pk:boot-done').length > 0); await p.waitForTimeout(net ? 1500 : 250); }
      await p.evaluate(`(async () => { ${js(body)} })()`); await p.evaluate(probe);
      const iss = await p.evaluate(() => document.fonts.ready.then(() => window.__probe()));
      for (const i of iss) res.push({ tag, state: n, ...i });
      if (process.env.SHOTS === '1' || (process.env.SHOTS === 'bad' && iss.length)) await p.screenshot({ path: `${out}/${tag}-${n}.jpg`, type: 'jpeg', quality: 70, scale: 'css' });
    } catch (e) { res.push({ tag, state: n, k: 'STEP FAILED', at: '', text: '', d: String(e.message).split('\n')[0].slice(0, 160) }); }
    for (const e of errs.splice(0)) res.push({ tag, state: n, k: 'script error', at: '', text: e, d: 0 });
  }
  await c.close();
}
await b.close(); fs.writeFileSync(`${out}/${engine}-${vs.replaceAll(',', '_')}.json`, JSON.stringify(res)); console.log(engine, vs, res.length, 'issues');
