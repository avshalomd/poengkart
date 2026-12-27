// Real Chrome in an Android emulator, over its debugging port.
import fs from 'node:fs'; import { execSync } from 'node:child_process'; import { createRequire } from 'node:module'; import { STATES, ADVISOR, js } from './states.mjs';
const { chromium } = createRequire(import.meta.url)('playwright'); const [, , id, ls, fs_, out] = process.argv, B = 'http://localhost:4300'; fs.mkdirSync(out, { recursive: true });
const sh = c => execSync(c, { encoding: 'utf8' }), sleep = ms => new Promise(r => setTimeout(r, ms));
console.log(sh('adb shell dumpsys package com.android.chrome | grep versionName | head -1'), sh('adb shell getprop ro.build.version.release'), sh('adb shell wm size'), sh('adb shell wm density'));
try { sh('adb shell pm grant com.android.chrome android.permission.POST_NOTIFICATIONS'); } catch (e) { console.log('grant', String(e).slice(0, 200)); } sh('adb reverse tcp:4300 tcp:4300'); sh(`adb shell "echo 'chrome --disable-fre --no-default-browser-check --no-first-run --disable-features=Translate,TranslateUI,NotificationPermissionVariant' > /data/local/tmp/chrome-command-line"`); sh('adb shell am set-debug-app --persistent com.android.chrome');
if (fs_ === 'os') sh('adb shell settings put system font_scale 1.3'); sh('adb shell am force-stop com.android.chrome'); sh(`adb shell am start -a android.intent.action.VIEW -d ${B}/robots.txt com.android.chrome`); await sleep(12000); sh('adb forward tcp:9222 localabstract:chrome_devtools_remote');
let b; for (let i = 0; i < 6 && !b; i++) try { b = await chromium.connectOverCDP('http://localhost:9222'); } catch (e) { console.log(e.message.split('\n')[0]); sh(`adb exec-out screencap -p > ${out}/start-${i}.png`); await sleep(6000); }
sh('adb shell input tap 590 1758'); await sleep(1500); const c = b.contexts()[0], p = c.pages().find(x => x.url().includes('robots')) || c.pages()[0]; p.setDefaultTimeout(30000);
const probe = fs.readFileSync(new URL('./probe.js', import.meta.url), 'utf8'), res = [];
for (const lang of ls.split(',')) for (const font of fs_.split(',')) {
  const tag = `android-${id}-${lang}-${font}`; await p.goto(B + '/robots.txt');
  await p.evaluate(([l, f]) => { localStorage.clear(); localStorage.setItem('pk-intro-v1', '1'); localStorage.setItem('pk-help-hint', '9'); localStorage.setItem('pk-lang', l); if (f === 'lg' || f === 'xl') localStorage.setItem('pk-font', f); }, [lang, font]);
  for (const [n, url, body, mode] of [...STATES, ...ADVISOR]) {
    try {
      if (url) { if (mode) await fetch(`${B}/__mode/${mode}`); if (n.startsWith('adv')) await p.evaluate(m => m === 'out' ? localStorage.removeItem('pk-adv') : localStorage.setItem('pk-adv', '1'), mode); await p.goto(B + url); await p.waitForFunction(() => !document.getElementById('panel') || performance.getEntriesByName('pk:boot-done').length > 0); await sleep(1000); }
      await p.evaluate(`(async () => { ${js(body)} })()`); await p.evaluate(probe); await sleep(350); for (const i of await p.evaluate(() => window.__probe())) res.push({ tag, state: n, ...i });
      sh(`adb exec-out screencap -p > /tmp/s.png && convert /tmp/s.png -resize x1100 -quality 70 ${out}/${tag}-${n}.jpg`);
    } catch (e) { res.push({ tag, state: n, k: 'STEP FAILED', at: '', text: '', d: String(e.message).split('\n')[0].slice(0, 200) }); }
  }
  fs.writeFileSync(`${out}/android-${id}.json`, JSON.stringify(res)); console.log(tag, res.length);
}
process.exit(0);
