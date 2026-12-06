// Updates with a video or a photo: the still and what a tap costs, nothing downloaded before the tap, the right version
// for the language and the connection, playing in place, never redrawn away mid-play, and without JavaScript.
// usage: node tests/updates-media.mjs MEDIA
//   MEDIA  a build made with UPDATES_FILE=tests/fixtures/updates-media.json. Its files (in the media store's address
//          form) are served by this check from tests/fixtures/media/.
import fs from 'node:fs';
import path from 'node:path';
import { launch, base as slash } from './chrome.mjs';
const BASE = slash(process.argv[2]);
const DIR = path.join(import.meta.dirname, 'fixtures/media');
const b = await launch();
let failed = 0;
const check = (ok, what, got) => { console.log(`${ok ? 'PASS' : 'FAIL'}: ${what}${ok ? '' : `\n      got ${JSON.stringify(got)}`}`); if (!ok) failed++; };

// Wait for the page's own scripts (not just the network): on a slow phone, or a busy machine, they run later.
const ready = (p) => p.waitForFunction(() => (!document.querySelector('[data-updates]') || document.documentElement.classList.contains('updates-ready'))
  && (!document.querySelector('.hero') || document.documentElement.classList.contains('home-ready')), null, { timeout: 120000 });
async function open(url, { lang, slow = false, js = true, broken = false } = {}) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, javaScriptEnabled: js, timezoneId: 'Asia/Kolkata' });
  if (slow) await ctx.addInitScript(() => Object.defineProperty(navigator, 'connection', { value: { saveData: true, effectiveType: '3g' } }));
  const p = await ctx.newPage();
  p.videos = []; p.errors = [];
  p.on('pageerror', (e) => p.errors.push(e.message));
  await ctx.route('https://test.public.blob.vercel-storage.com/**', (route) => {
    const name = route.request().url().split('/').pop();
    if (name.endsWith('.mp4')) {
      p.videos.push(name);
      if (broken) return route.fulfill({ status: 404, body: '' });
      return route.fulfill({ body: fs.readFileSync(path.join(DIR, name.includes('360') ? 'test-light.mp4' : 'test-main.mp4')), contentType: 'video/mp4' });
    }
    route.fulfill({ body: fs.readFileSync(path.join(DIR, name === 'photo.jpg' ? 'test-photo.jpg' : 'test-still.jpg')), contentType: 'image/jpeg' });
  });
  await p.goto(BASE + url + (lang ? `${url.includes('?') ? '&' : '?'}lang=${lang}` : ''), { waitUntil: 'networkidle' });
  if (js) await ready(p);
  return p;
}
const still = (p) => p.locator('.news-log .news-still:visible').first();
// What the eye sees under the still (the "Play video, " before it is for screen readers only).
const meta = (p) => still(p).locator('.news-meta').evaluate((m) => { const c = m.cloneNode(true); c.querySelectorAll('.vh').forEach((v) => v.remove()); return c.textContent.replace(/\s+/g, ' ').trim(); });

// The home page only points to the updates: no video or photo there, nothing of them downloaded.
let p = await open('?now=2026-12-25T08:20');
check(await p.locator('[data-updates="home"] .news-media').count() === 0 && await p.locator('[data-updates="home"] .news-nudge:visible').count() === 1, 'home: a line pointing to the updates, no video', null);
check(p.videos.length === 0, 'home: nothing of the video is downloaded', p.videos);
await p.context().close();

// The updates page: the newest update is the programme video; its still, play mark and "0:35 · 3 MB".
p = await open('updates/?now=2026-12-25T08:20');
const firstStills = await p.evaluate(() => [...document.querySelector('.news-log li').querySelectorAll('.news-still')].filter((a) => a.offsetParent).map((a) => a.className));
check(firstStills.join() === 'news-still en-only', 'the newest update, the programme video, shows one still (the English one)', firstStills);
check((await meta(p)).trim() === '0:35 · 3 MB', 'the length and size under the still', await meta(p));
const name = await still(p).evaluate((a) => a.textContent.replace(/\s+/g, ' ').trim());
check(name.startsWith('Play video,'), 'a screen reader hears "Play video, 0:35 · 3 MB"', name);
check(p.videos.length === 0, 'nothing of the video is downloaded before the tap', p.videos);
// The tap: it plays in place, the English main version.
await still(p).click({ timeout: 120000 });
await p.waitForTimeout(500);
let got = await p.evaluate(() => ({ playing: !!document.querySelector('.news-log .news-media.playing'), src: document.querySelector('.news-log video')?.getAttribute('src')?.split('/').pop(), stillHidden: document.querySelector('.news-log .news-still.en-only')?.hidden }));
check(got.playing && got.src === 'dec25-en-540.mp4' && got.stillHidden, 'the tap plays the English 540p version in place of the still', got);
// A redraw while playing (the three-minute check) leaves the video alone.
await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
await p.evaluate(() => window.dispatchEvent(new Event('focus')));
check(await p.locator('.news-log video').count() === 1, 'the video keeps playing through a redraw', await p.locator('.news-log video').count());
// Close puts the still back.
await p.locator('.news-log .news-close:visible').click({ timeout: 120000 });
got = await p.evaluate(() => ({ video: !!document.querySelector('.news-log video'), still: !document.querySelector('.news-log .news-still.en-only')?.hidden }));
check(!got.video && got.still, 'Close puts the still back', got);
// Changing language mid-video stops it.
await still(p).click({ timeout: 120000 });
await p.locator('[data-language-choice="kn"]').first().click({ timeout: 120000 });
check(await p.locator('.news-log video').count() === 0, 'switching to ಕನ್ನಡ stops the video', await p.locator('.news-log video').count());
check(!p.errors.length, 'no script errors', p.errors);
await p.context().close();

// Kannada: the Kannada version plays.
p = await open('updates/?now=2026-12-25T08:20', { lang: 'kn' });
await still(p).click({ timeout: 120000 });
await p.waitForTimeout(300);
got = await p.evaluate(() => document.querySelector('.news-log video')?.getAttribute('src')?.split('/').pop());
check(got === 'dec25-kn-540.mp4', 'in ಕನ್ನಡ the Kannada version plays', got);
await p.context().close();

// Data saver: the light version, and its size is the one shown.
p = await open('updates/?now=2026-12-25T08:20', { slow: true });
check((await meta(p)).trim() === '0:35 · 1.5 MB', 'data saver: the light version\'s size is shown', await meta(p));
await still(p).click({ timeout: 120000 });
await p.waitForTimeout(300);
got = await p.evaluate(() => document.querySelector('.news-log video')?.getAttribute('src')?.split('/').pop());
check(got === 'dec25-en-360.mp4', 'data saver: the light version plays', got);
await p.context().close();

// A file that won't load: a plain message and a link to the file.
p = await open('updates/?now=2026-12-25T08:20', { broken: true });
await still(p).click({ timeout: 120000 });
await p.waitForSelector('.news-log .news-failed', { timeout: 5000 }).catch(() => {});
got = await p.evaluate(() => document.querySelector('.news-log .news-failed')?.innerText.trim());
check(/^Couldn’t play\. Try again\./.test(got || ''), 'a video that won\'t load says so, with a link to the file', got);
await p.context().close();

// The updates page: the photo is shown, the one-file video has its still; all set like the programme.
p = await open('updates/?now=2026-12-25T08:20');
got = await p.evaluate(() => [...document.querySelectorAll('.news-log li')].map((li) => `${li.dataset.id}:${li.querySelector('.news-photo img') ? 'photo' : li.querySelector('.news-still') ? 'video' : '-'}`));
check(got.join() === '20261225-0800:video,20261224-1700:photo,20261223-1000:video', 'updates page: two videos and a photo, newest first', got);
const photo = await p.evaluate(() => { const i = document.querySelector('.news-photo img'); return i.complete && i.naturalWidth; });
check(photo === 640, 'the photo loads', photo);
check(!(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)), 'updates page: nothing wider than a phone', null);
await p.context().close();

// Without JavaScript the still is a link to the file.
p = await open('updates/', { js: false });
got = await p.evaluate(() => document.querySelector('.news-still.en-only')?.getAttribute('href')?.split('/').pop());
check(got === 'dec25-en-540.mp4', 'without JavaScript the still links to the video file', got);
await p.context().close();

await b.close();
process.exit(failed ? 1 : 0);
