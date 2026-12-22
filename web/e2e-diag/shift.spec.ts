import { test } from '@playwright/test';
for (let i = 0; i < 8; i++) test(`timeline ${i}`, async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('pk-intro-v1', '1'); localStorage.setItem('pk-help-hint', '9');
    const log: string[] = (window as any).__log = [];
    const h = (id: string) => document.getElementById(id)?.getBoundingClientRect().height.toFixed(2);
    const say = (w: string) => { if (document.getElementById('legend')) log.push(`${performance.now().toFixed(1)} ${w} panel=${h('panel')} legend=${h('legend')} lift=${document.documentElement.style.getPropertyValue('--ctrl-lift')} fonts=${document.fonts.status}/${[...document.fonts].map(f => f.status[0]).join('')} early=${!!(window as any).pkEarly}`); };
    (window as any).__say = say;
    new MutationObserver(m => { if (m.some(x => x.attributeName === 'style')) say('PLACE'); }).observe(document.documentElement, { attributes: true });
    let last = ''; const t0 = performance.now();
    (function f() { const s = `${h('panel')} ${h('legend')}`; if (s !== last) { last = s; say('RAF-CHANGE'); }
      if (performance.now() - t0 < 6000) requestAnimationFrame(f); })();
    setInterval(() => { const s = `${h('panel')} ${h('legend')}`; if (s !== last) { last = s; say('TIMER-CHANGE'); } }, 5);
    const RO = window.ResizeObserver;
    addEventListener('DOMContentLoaded', () => { say('DCL'); });
    const p = setInterval(() => { const l = document.getElementById('legend'); if (l) { clearInterval(p); new RO(() => say('MY-RO')).observe(l); } }, 1);
    document.fonts.addEventListener('loadingdone', () => say('FONTS-DONE'));
  });
  let go = () => {}; const gate = new Promise<void>(r => { go = r; });
  await page.route(/\/assets\/.*\.js$/, async r => { await gate; await r.continue(); });
  await page.goto('/', { waitUntil: 'commit' });
  await page.locator('.pk-pane .pk-cluster').first().waitFor();
  await page.waitForTimeout(700);
  await page.evaluate(() => (window as any).__say('BEFORE-APP'));
  go();
  await page.waitForFunction(() => performance.getEntriesByName('pk:boot-done').length > 0);
  await page.waitForTimeout(500);
  console.log(`TL ${test.info().project.name} ${i}\n` + (await page.evaluate(() => { (window as any).__say('END'); return (window as any).__log; })).join('\n'));
});
