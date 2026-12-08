// Updates on the pages: the home page's panel at several moments, the Brahmakalasha page, the updates page, both
// languages, without JavaScript, and a new update arriving on a page that is already open.
// usage: node tests/updates.mjs SAMPLE [EMPTY]
//   SAMPLE  a build made with UPDATES_FILE=tests/fixtures/updates-sample.json (four invented updates, 23 to 25 Dec)
//   EMPTY   a build made with UPDATES_FILE=tests/fixtures/updates-empty.json (no updates), optional
import { launch, base as slash } from './chrome.mjs';
const [SAMPLE, EMPTY] = process.argv.slice(2).map((b) => b && slash(b));
const b = await launch();
let failed = 0;
const check = (ok, what, got) => { console.log(`${ok ? 'PASS' : 'FAIL'}: ${what}${ok ? '' : `\n      got ${JSON.stringify(got)}`}`); if (!ok) failed++; };

// Wait for the page's own scripts (not just the network): on a slow phone, or a busy machine, they run later.
const ready = (p) => p.waitForFunction(() => (!document.querySelector('[data-updates]') || document.documentElement.classList.contains('updates-ready'))
  && (!document.querySelector('.hero') || document.documentElement.classList.contains('home-ready')), null, { timeout: 120000 });
async function page(url, { width = 390, js = true, lang } = {}) {
  const ctx = await b.newContext({ viewport: { width, height: 844 }, isMobile: width < 700, hasTouch: width < 700, javaScriptEnabled: js, timezoneId: 'Asia/Kolkata' });
  const p = await ctx.newPage();
  p.errors = [];
  p.on('pageerror', (e) => p.errors.push(e.message));
  await p.goto(url + (lang ? `${url.includes('?') ? '&' : '?'}lang=${lang}` : ''), { waitUntil: 'networkidle' });
  if (js) await ready(p);
  return p;
}
// The home page's line: which update it points to, whether its drop ripples, and its words as shown (innerText leaves out
// the hidden language and the arrow). The update itself is never shown on the home page.
const home = (p, kind = 'home') => p.evaluate((kind) => {
  const box = document.querySelector(`[data-updates="${kind}"]`);
  if (!box || box.hidden || !box.offsetParent) return null;
  const a = box.querySelector('.news-nudge');
  return a && { id: a.dataset.id, fresh: a.classList.contains('fresh'), label: a.innerText.trim(), href: a.getAttribute('href'), lines: box.querySelectorAll('.news-nudge').length, media: box.querySelectorAll('.news-media').length };
}, kind);
const log = (p, sel) => p.evaluate((sel) => {
  const box = document.querySelector(sel);
  if (!box || box.hidden) return null;
  return [...box.querySelectorAll('.news-log li')].map((li) => li.dataset.id);
}, sel);

if (SAMPLE) {
  // The day itself: one line pointing to the newest update (under 30 minutes old, so its drop ripples), linking to them all.
  let p = await page(`${SAMPLE}?now=2026-12-25T10:05`);
  let got = await home(p);
  check(got?.id === '20261225-0942' && got.lines === 1 && got.media === 0 && got.href === '/updates/', '25 Dec 10:05: one line, pointing to the newest update, linking to /updates/', got);
  check(got?.fresh === true, '25 Dec 10:05: its drop ripples (23 minutes old)', got);
  check(got?.label === 'New update · 9:42 AM', 'the line reads "New update · 9:42 AM"', got?.label);
  // A delay is noticed before the time it changes: the line comes before now and next in the panel.
  const before = await p.evaluate(() => !!(document.querySelector('.news').compareDocumentPosition(document.querySelector('.now-next')) & Node.DOCUMENT_POSITION_FOLLOWING));
  check(before, 'the line sits above now and next', before);
  check(!p.errors.length, 'no script errors', p.errors);
  await p.context().close();

  p = await page(`${SAMPLE}?now=2026-12-25T10:05`, { lang: 'kn' });
  got = await home(p);
  check(got?.label === 'ಹೊಸ ಪ್ರಕಟಣೆ · ಬೆಳಗ್ಗೆ 9:42', 'in Kannada: "ಹೊಸ ಪ್ರಕಟಣೆ · ಬೆಳಗ್ಗೆ 9:42"', got?.label);
  await p.context().close();

  // Next day: the delay is over a day old; the line points to the pinned notice, with its date, no longer "new".
  p = await page(`${SAMPLE}?now=2026-12-26T12:00`);
  got = await home(p);
  check(got?.id === '20261224-1830' && got.label === 'Update · 24 December, 6:30 PM' && !got.fresh, '26 Dec noon: the pinned notice, "Update · 24 December, 6:30 PM"', got);
  await p.context().close();

  // Before any update: nothing; and a ?now= before an update never shows it.
  p = await page(`${SAMPLE}?now=2026-12-10T10:00`);
  check((await home(p)) === null, '10 Dec: no updates block', await home(p));
  await p.context().close();
  p = await page(`${SAMPLE}?now=2026-12-25T07:00`);
  got = await home(p);
  check(got?.id === '20261224-1830' && got.label === 'New update · 24 December, 6:30 PM', '25 Dec 7:00: the 7:15 and 9:42 updates are not out yet', got);
  await p.context().close();

  // The Brahmakalasha page: the same one line as the home page, no updates themselves, above the programme.
  p = await page(`${SAMPLE}brahmakalasha/?now=2026-12-25T10:05`);
  got = await home(p, 'recent');
  check(got?.id === '20261225-0942' && got.label === 'New update · 9:42 AM' && got.href === '/updates/' && got.lines === 1 && got.media === 0, 'Brahmakalasha page: one line to the updates, none shown', got);
  const above = await p.evaluate(() => Boolean(document.querySelector('[data-updates="recent"]').compareDocumentPosition(document.getElementById('programme')) & Node.DOCUMENT_POSITION_FOLLOWING));
  check(above, 'Brahmakalasha page: the line sits above the programme', above);
  await p.context().close();
  // Days later, with nothing new or pinned that day, the line still leads to the updates.
  p = await page(`${SAMPLE}brahmakalasha/?now=2026-12-29T10:00`);
  got = await home(p, 'recent');
  check(got?.id === '20261224-1830' && got.label === 'Update · 24 December, 6:30 PM', '29 Dec: the Brahmakalasha line still leads to the updates (the pinned notice), not "new"', got);
  await p.context().close();

  // The updates page: by day, newest first; the link in an update is a link.
  p = await page(`${SAMPLE}updates/?now=2026-12-25T10:05`);
  got = await p.evaluate(() => [...document.querySelectorAll('.news-day')].map((s) => `${s.querySelector('h2').innerText}: ${[...s.querySelectorAll('li')].map((li) => li.dataset.id).join(' ')}`));
  check(got.join(' | ') === 'Friday 25 December: 20261225-0942 20261225-0715 | Thursday 24 December: 20261224-1830 | Wednesday 23 December: 20261223-1100', 'updates page: every update, by day', got);
  const link = await p.evaluate(() => [...document.querySelectorAll('.news-log .en-only a')].map((a) => `${a.getAttribute('href')} ${a.textContent}`));
  check(link.join() === 'https://nellitheertha.in/visit/ nellitheertha.in/visit/', 'a link in an update is a link', link);
  const wide = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  check(!wide, 'updates page: nothing wider than a phone', wide);
  await p.context().close();

  // Without JavaScript the built updates still read (the build left out updates in its own future: none on home).
  p = await page(`${SAMPLE}updates/`, { js: false });
  got = await p.evaluate(() => document.querySelectorAll('.news-log li').length);
  check(got === 4, 'without JavaScript: the updates page lists all four', got);
  await p.context().close();

  // The clock that stamped an update can be a little ahead of the phone reading it: the update still shows.
  {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, timezoneId: 'Asia/Kolkata' });
    const q = await ctx.newPage();
    await q.clock.install({ time: new Date('2026-12-25T04:11:40Z') }); // 9:41:40 AM in India, 20 seconds before the 9:42 update
    await q.goto(SAMPLE, { waitUntil: 'networkidle' });
    await ready(q);
    got = await home(q);
    check(got?.id === '20261225-0942' && got?.fresh, 'an update stamped 20 seconds ahead of the phone\'s clock still shows, and ripples', got);
    await ctx.close();
  }

  // A page left open: a new update published meanwhile appears within three minutes, and ripples.
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, timezoneId: 'Asia/Kolkata' });
  p = await ctx.newPage();
  await p.clock.install({ time: new Date('2026-12-25T04:40:00Z') }); // 10:10 AM in India
  const sample = await (await fetch(`${SAMPLE}updates.json`)).json();
  const extra = { id: '20261225-1008', at: '2026-12-25T10:08:00+05:30', en: 'The Brahmakalashabhisheka has begun.', kn: 'ಬ್ರಹ್ಮಕಲಶಾಭಿಷೇಕ ಆರಂಭವಾಗಿದೆ.', kn_from: 'editor' };
  let served = sample;
  await p.route('**/updates.json', (r) => r.fulfill({ json: served }));
  await p.goto(SAMPLE, { waitUntil: 'networkidle' });
  await ready(p);
  served = { posts: [...sample.posts, extra] };
  await p.clock.runFor(3 * 60000 + 1000);
  await p.waitForTimeout(300);
  got = await home(p);
  check(got?.id === '20261225-1008' && got?.fresh && got.label === 'New update · 10:08 AM', 'an open page\'s line moves to a new update within three minutes, rippling', got);
  await ctx.close();
}

if (EMPTY) {
  let p = await page(`${EMPTY}?now=2026-12-25T10:05`);
  check((await home(p)) === null, 'no updates: no block on the home page', await home(p));
  await p.context().close();
  p = await page(`${EMPTY}brahmakalasha/`);
  check((await home(p, 'recent')) === null, 'no updates: no line on the Brahmakalasha page', null);
  await p.context().close();
  p = await page(`${EMPTY}updates/`, { lang: 'kn' });
  const none = await p.evaluate(() => document.querySelector('.news-none')?.innerText.trim());
  check(none === 'ಇನ್ನೂ ಯಾವುದೇ ಪ್ರಕಟಣೆಗಳಿಲ್ಲ.', 'no updates: the updates page says so, in Kannada too', none);
  await p.context().close();
}

await b.close();
process.exit(failed ? 1 : 0);
