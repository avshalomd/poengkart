import { test } from '@playwright/test';
import { boot, openSchool } from '../e2e/helpers';
for (let i = 0; i < 5; i++) test(`focus ${i}`, async ({ page }) => {
  await page.addInitScript(() => { const l: string[] = (window as any).__f = []; const n = (e: any) => e ? `${e.tagName}#${e.id}.${e.className} ${e.textContent?.slice(0, 20)}` : 'null';
    addEventListener('focusin', e => l.push(`${performance.now().toFixed(0)} in ${n(e.target)}`), true); addEventListener('focusout', e => l.push(`${performance.now().toFixed(0)} out ${n(e.target)}`), true);
    const f = HTMLElement.prototype.focus; HTMLElement.prototype.focus = function (o) { const cs = getComputedStyle(this), s = document.getElementById('side'); f.call(this, o); l.push(`${performance.now().toFixed(0)} call ${n(this)} vis=${cs.visibility} disp=${cs.display} side=${s && getComputedStyle(s).visibility}/${s?.className} active=${n(document.activeElement)}`); }; });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await boot(page);
  await page.click('#view-list');
  await page.locator('#listview tbody tr .sc a').first().focus();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(1500);
  console.log(`FO ${test.info().project.name} ${i}\n` + (await page.evaluate(() => [...(window as any).__f, 'END active=' + document.activeElement?.outerHTML.slice(0, 90)])).join('\n'));
});
for (let i = 0; i < 5; i++) test(`feedback ${i}`, async ({ page }) => {
  const log: string[] = [];
  page.on('console', m => log.push('console ' + m.text())); page.on('pageerror', e => log.push('err ' + e));
  page.on('request', r => { if (r.url().includes('/api/')) log.push(`req ${r.method()} ${r.url()} body=${(r.postData() || 'null').slice(0, 80)}`); });
  page.on('requestfailed', r => log.push('failed ' + r.url() + r.failure()?.errorText));
  await boot(page); await openSchool(page, 'Akershus', 'Asker');
  await page.route('**/api/feedback', async r => { log.push('routed ' + (r.request().postData() || 'null').slice(0, 60)); await r.fulfill({ json: { ok: true } }); });
  await page.locator('#s-photo button.close.bug').click();
  await page.locator('#contact').waitFor();
  await page.fill('#c-msg', 'Testmelding fra e2e');
  log.push('value ' + await page.inputValue('#c-msg'));
  await page.click('#c-send');
  await page.waitForTimeout(1500);
  console.log(`FB ${test.info().project.name} ${i}\n` + log.join('\n') + '\n' + (await page.locator('#contact-body').innerText()).slice(0, 700));
});
