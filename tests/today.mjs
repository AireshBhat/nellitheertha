import { launch } from './chrome.mjs';
const OUT = process.env.OUT || '/tmp/';
const B = (process.argv[2] || 'http://localhost:4329/').replace(/\/?$/, '/');
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const b = await launch(); let fail = 0;
const check = (ok, l) => { if (!ok) fail++; console.log((ok ? 'PASS ' : 'FAIL ') + l); };
for (const [dev, opts] of [['phone', PHONE], ['desktop', { viewport: { width: 1440, height: 900 } }]]) {
  const ctx = await b.newContext(opts);
  for (const [t, d, lang] of [['2026-12-25T10:40', 25], ['2026-12-20T07:00', 20], ['2026-12-30T21:00', 30], ['2026-12-19T12:00', null], ['2026-12-31T09:00', null], ['2026-12-25T10:40', 25, 'kn']]) {
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.goto(B + 'brahmakalasha/?now=' + t + (lang ? '&lang=' + lang : ''), { waitUntil: 'networkidle' }); await p.waitForTimeout(500);
    const s = await p.evaluate(() => {
      const sec = document.querySelector('.day.is-today'); const head = document.querySelector('.site-header').getBoundingClientRect().bottom;
      return { id: sec?.id ?? null, top: sec ? Math.round(sec.getBoundingClientRect().top - head) : null, y: scrollY,
        mark: sec?.querySelector('.today-mark')?.innerText ?? null, tile: document.querySelector('.day-nav a[aria-current="date"]')?.dataset.day ?? null };
    });
    const label = `${dev} ${t}${lang ? ' kn' : ''}`;
    if (d) {
      check(s.id === `dec-${d}` && s.tile === String(d), `${label}: today is ${d} December (section ${s.id}, tile ${s.tile})`);
      check(s.top !== null && s.top >= 0 && s.top <= 20, `${label}: opens at today, just under the header (${s.top}px)`);
      check(s.mark === (lang ? 'ಇಂದು' : 'TODAY'), `${label}: the mark reads "${s.mark}"`);
      if (dev === 'phone' && !lang) await p.screenshot({ path: OUT + `today-${t.slice(8, 10)}-phone.png` });
      if (lang) await p.screenshot({ path: OUT + `today-kn-${dev}.png` });
    } else check(s.id === null && s.y === 0 && s.tile === null, `${label}: outside the festival nothing is marked and the page opens at the top`);
    check(errs.length === 0, `${label}: no script errors ${errs.join(';')}`);
    await p.close();
  }
  const p = await ctx.newPage();
  await p.goto(B + 'brahmakalasha/?now=2026-12-25T10:40#dec-22', { waitUntil: 'networkidle' }); await p.waitForTimeout(400);
  const top22 = await p.evaluate(() => Math.round(document.getElementById('dec-22').getBoundingClientRect().top));
  check(top22 < 120, `${dev}: a #dec-22 link still lands on 22 December (${top22}px)`);
  await p.goto(B + 'brahmakalasha/?now=2026-12-25T10:40', { waitUntil: 'networkidle' });
  await p.evaluate(() => scrollTo(0, 300)); await p.reload({ waitUntil: 'networkidle' }); await p.waitForTimeout(400);
  const y = await p.evaluate(() => scrollY);
  check(y < 1000, `${dev}: a reload part-way down keeps its place (scrollY ${y})`);
  await ctx.close();
}
await b.close(); console.log(fail ? `${fail} FAILED` : 'all passed'); process.exit(fail ? 1 : 0);
