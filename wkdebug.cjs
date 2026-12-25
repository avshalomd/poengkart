const { webkit, devices } = require('@playwright/test');
(async () => {
  const b = await webkit.launch(), c = await b.newContext({ ...devices['iPhone 14'], defaultBrowserType: undefined, viewport: { width: 320, height: 568 }, locale: 'nb-NO' });
  const p = await c.newPage(); await p.addInitScript(() => localStorage.setItem('pk-font', 'lg'));
  await p.goto('http://localhost:4173/'); await p.waitForTimeout(4000);
  console.log(await p.evaluate(() => {
    const P = document.getElementById('panel'), o = [], sw = () => P.scrollWidth - P.clientWidth;
    const pr = P.getBoundingClientRect(); o.push(`panel ${pr.left} ${pr.right} sw ${P.scrollWidth} cw ${P.clientWidth} over ${sw()}`);
    for (const e of P.querySelectorAll('*')) { const r = e.getBoundingClientRect(), d = e.style.display; e.style.setProperty('display', 'none', 'important'); const s = sw(); e.style.display = d;
      if (s < 1 || r.right > pr.right - 16) o.push(`${s < 1 ? 'FIX ' : ''}${e.tagName}#${e.id}.${e.getAttribute('class')} ${r.left.toFixed(2)} ${r.right.toFixed(2)}`); }
    const st = document.head.appendChild(document.createElement('style'));
    P.scrollLeft = 50; o.push('scrolls to ' + P.scrollLeft); P.scrollLeft = 0;
    for (const css of ['#panel{border:1px solid transparent!important}', '#panel{overflow-x:hidden!important}', '#panel>*{display:none!important}', '#panel>*,#panel::after{display:none!important}', '#panel{overflow:visible!important}']) { st.textContent = css; P.scrollLeft = 50; o.push(`${sw()} left ${P.scrollLeft} ${css}`); P.scrollLeft = 0; }
    return o.join('\n');
  }));
  await b.close(); process.exit(0);
})();
