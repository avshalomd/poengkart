import { test, expect, type Page } from '@playwright/test';

/* A reader who does anything, in any order: clicks whatever is on screen, types
   nonsense, goes back and forward, turns the phone, opens broken addresses. It
   looks for what no written test asks about: a script error, a page that stops
   answering, a figure that came out as NaN, a page wider than the screen.

   Each test is one seed, and a seed always makes the same choices, so a failure
   is replayed with the seed in its name:
     FUZZ_SEED=1234 FUZZ_RUNS=1 npx playwright test -c playwright.fuzz.config.ts --project=phone
   (the map's own timing differs a little between runs, so a rare one may need
   a few tries). The weekly workflow takes new seeds every week. */

const FIRST = Number(process.env.FUZZ_SEED || 1);
const RUNS = Number(process.env.FUZZ_RUNS || 4);
const STEPS = Number(process.env.FUZZ_STEPS || 60);

const NASTY = ['', ' ', '0', '-1', '60', '61', '3,7', '3.7', '9999999999', '1e9', 'NaN', 'æøå ÆØÅ', '<b>x</b>', '"\'`', '%', '%E0%A4%A', '\\', 'a'.repeat(400), '🙂', 'Oslo', 'bjerke', '٣', 'null', '__proto__'];
const PATHS = ['/', '/oslo', '/oslo/bjerke', '/akershus/asker', '/en', '/rogaland', '/more-og-romsdal', '/finnes/ikke', '/?f=Oslo&c=ST&l=all', '/?v=list', '/?v=list&r=areas&o=-chance', '/?v=list&o=dist&n=Voss'];
const KEYS = ['f', 'c', 'l', 'v', 'r', 'o', 'n'];

const rng = (seed: number) => () => {          // mulberry32
  seed = (seed + 0x6d2b79f5) | 0;
  let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
  return ((x ^ (x >>> 14)) >>> 0) / 2 ** 32;
};

/** Everything a reader could press or fill in now, numbered in page order. The
 *  middle of it must be what a finger there would hit, so a covered control
 *  does not count. A link out of the site, a file and a mail address stay out. */
const mark = (page: Page) => page.evaluate(() => {
  document.querySelectorAll('[data-fuzz]').forEach(e => e.removeAttribute('data-fuzz'));
  const all = document.querySelectorAll<HTMLElement>('button,a[href],select,input,textarea,summary,[role=button],[role=option],[role=tab],[onclick],.pk-dot,.pk-cluster');
  let n = 0;
  for (const e of all) {
    const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    if (r.width < 2 || r.height < 2 || x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
    if ((e as HTMLButtonElement).disabled) continue;
    if (e instanceof HTMLAnchorElement && (e.origin !== location.origin || e.target === '_blank' || e.hasAttribute('download') || /\.\w+$/.test(e.pathname))) continue;
    const top = document.elementFromPoint(x, y);
    if (!top || !(e.contains(top) || top.contains(e))) continue;
    e.dataset.fuzz = String(n++);
  }
  return n;
});

/** What is wrong with the page as it stands, or ''. */
const wrong = (page: Page) => page.evaluate(() => {
  const text = document.body?.innerText || '';
  const typed = [...document.querySelectorAll<HTMLInputElement>('input,textarea')].map(i => i.value).join(' ');
  const bad = /\b(NaN|undefined|Infinity)\b|\[object \w+\]/.exec(text);
  if (bad && !typed.includes(bad[0])) return `«${bad[0]}» on screen: …${text.slice(Math.max(0, bad.index - 60), bad.index + 40).replace(/\s+/g, ' ')}…`;
  if (text.trim().length < 20) return 'the page is blank';
  const wide = document.documentElement.scrollWidth - innerWidth;
  if (wide > 1) return `the page is ${wide} px wider than the screen`;
  return '';
});

for (let seed = FIRST; seed < FIRST + RUNS; seed++) {
  test(`seed ${seed}`, async ({ page, baseURL }) => {
    const r = rng(seed), pick = <T>(xs: T[]): T => xs[Math.floor(r() * xs.length)];
    const log: string[] = [], errors: string[] = [];
    page.on('pageerror', e => errors.push(`script error: ${e.stack || e}`));
    page.on('crash', () => errors.push('the page crashed'));
    page.on('dialog', d => void d.dismiss().catch(() => {}));
    // the site alone: no map tiles, photos or analytics, and nothing is sent
    await page.route(u => u.origin !== new URL(baseURL!).origin || u.pathname.startsWith('/api/'), x => x.abort());

    const open = async (path: string) => { log.push(`open ${path}`); await page.goto(path, { waitUntil: 'load' }); await page.waitForTimeout(300); };
    const sizes = [page.viewportSize()!, { width: 320, height: 568 }, { width: 844, height: 390 }, { width: 768, height: 1024 }, { width: 1400, height: 900 }];

    const step = async () => {
      const k = r();
      if (k < 0.04) {
        const q = new URLSearchParams();
        for (const key of KEYS) if (r() < 0.35) q.set(key, pick([...NASTY, 'Oslo', 'ST', 'list', 'areas', 'all', '-chance']));
        return open(pick(PATHS).split('?')[0] + '?' + q);
      }
      if (k < 0.07) return open(pick(PATHS));
      if (k < 0.12) { log.push('back'); await page.goBack({ waitUntil: 'commit' }); return; }
      if (k < 0.14) { log.push('forward'); await page.goForward({ waitUntil: 'commit' }); return; }
      if (k < 0.17) { const s = pick(sizes); log.push(`size ${s.width}x${s.height}`); await page.setViewportSize(s); return; }
      if (k < 0.24) { const key = pick(['Escape', 'Tab', 'Enter', 'ArrowDown', 'ArrowUp', 'End', 'Control+k']); log.push(`key ${key}`); await page.keyboard.press(key); return; }
      const n = await mark(page);
      if (!n) return;
      const i = Math.floor(r() * n), word = pick(NASTY), nth = r();
      const el = page.locator(`[data-fuzz="${i}"]`);
      const it = await el.evaluate(e => ({ tag: e.tagName, type: (e as HTMLInputElement).type || '', name: `${e.tagName.toLowerCase()}${e.id ? '#' + e.id : ''} «${(e.getAttribute('aria-label') || e.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40)}»` }));
      if (it.tag === 'SELECT') {
        const values = await el.evaluate(e => [...(e as HTMLSelectElement).options].filter(o => !o.disabled).map(o => o.value));
        if (!values.length) return;
        const v = values[Math.floor(nth * values.length)];
        log.push(`choose ${JSON.stringify(v)} in ${it.name}`);
        await el.selectOption(v, { timeout: 2000 });
      } else if (it.tag === 'TEXTAREA' || (it.tag === 'INPUT' && !/^(checkbox|radio|button|submit|range|file)$/.test(it.type))) {
        log.push(`type ${JSON.stringify(word.slice(0, 30))} in ${it.name}`);
        await el.click({ timeout: 2000 });
        await page.keyboard.press('ControlOrMeta+a');
        await page.keyboard.insertText(word);
      } else {
        log.push(`click ${it.name}`);
        await el.click({ timeout: 2000 });
      }
    };

    await open(pick(PATHS));
    let found = '';
    for (let n = 0; n < STEPS && !found; n++) {
      // a control can move or leave between the look and the press: not a fault
      await step().catch(e => { log.push(`  (missed: ${String(e).split('\n')[0].slice(0, 90)})`); });
      await page.waitForTimeout(60);
      // back past the first page is out of the site
      if (page.url() === 'about:blank') { await open(pick(PATHS)); continue; }
      const look = () => Promise.race([wrong(page), new Promise<string>(ok => setTimeout(ok, 10_000, 'the page did not answer for 10 s'))])
        // the page was leaving while it was looked at
        .catch(() => '');
      found = errors[0] || await look();
      // a size that has just changed, a sheet still sliding: only what stays counts
      if (found && !errors.length) { await page.waitForTimeout(700); found = errors[0] || await look(); }
    }
    expect(found, `after ${log.length} steps, at ${page.url()}\n${log.slice(-15).join('\n')}\n`).toBe('');
  });
}
