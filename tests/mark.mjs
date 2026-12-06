// The header mark's drop: a drop forms at the top of the arch, falls onto the Linga, runs down it as a glint cut out of
// the stone and drips off the pitha's spout, every 3.6 s. The glint shows light on the page's dark mark and dark on the
// light mark over the home picture. With reduced motion the mark is still and plain.
// usage: node tests/mark.mjs BASE
import { readFileSync } from 'node:fs';
import { launch, base as slash } from './chrome.mjs';
const base = slash(process.argv[2]);
const b = await launch();
let fail = 0;
const check = (ok, label) => { if (!ok) fail++; console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`); };
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true };
const BEGIN = 0.8; // the first drop, this long after the page opens
const ICON = [...readFileSync(new URL('../public/favicon.svg', import.meta.url), 'utf8').matchAll(/ d="([^"]+)"/g)].map((m) => m[1]);

// Freeze the mark at a moment (seconds since the page opened) and read where the drop and the glint are, in the mark's
// own units (the viewBox is 24 by 24).
const at = (p, s) => p.evaluate(async (s) => {
  const svg = document.querySelector('.brand svg');
  svg.pauseAnimations(); svg.setCurrentTime(s);
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const pos = (sel) => { const list = svg.querySelector(sel)?.transform.animVal; const m = list?.numberOfItems ? list.getItem(0).matrix : null; return m ? { x: +m.e.toFixed(2), y: +m.f.toFixed(2) } : null; };
  return { drip: pos('.drip'), glint: pos('.glint') };
}, s);

// How light the screenshot is at the glint's centre and on the stone 1.5 units to its left (0 dark .. 1 light).
async function glintAndStone(p) {
  const { glint } = await at(p, BEGIN + 1.6);
  if (!glint) return null;
  // The mark sits 3.5 px up, off the pixel grid, so shoot a whole-pixel box around it and place the glint from the
  // mark's own position on the page.
  const r = await p.evaluate(() => { const b = document.querySelector('.brand svg').getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width }; });
  const clip = { x: Math.floor(r.x) - 2, y: Math.floor(r.y) - 2, width: Math.ceil(r.w) + 4, height: Math.ceil(r.w) + 4 };
  const shot = await p.screenshot({ clip });
  return p.evaluate(async ({ b64, x, y, r, clip }) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
    const g = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height }).getContext('2d');
    g.drawImage(img, 0, 0);
    const dpr = img.width / clip.width, unit = r.w / 24;
    const lum = (u, v) => {
      const d = g.getImageData(Math.floor((r.x - clip.x + u * unit) * dpr), Math.floor((r.y - clip.y + v * unit) * dpr), 1, 1).data;
      return (0.2126 * d[0] + 0.7152 * d[1] + 0.0722 * d[2]) / 255;
    };
    return { glint: lum(x, y), stone: lum(x - 1.5, y) };
  }, { b64: shot.toString('base64'), x: glint.x, y: glint.y, r, clip });
}
const fmt = (r) => (r ? `glint ${r.glint.toFixed(2)}, stone ${r.stone.toFixed(2)}` : 'no glint');

{
  const ctx = await b.newContext(PHONE);
  const p = await ctx.newPage();
  await p.goto(base + 'temple/', { waitUntil: 'networkidle' });
  const shape = await p.evaluate(() => {
    const svg = document.querySelector('.brand svg');
    const paths = [...svg.querySelectorAll(':scope > path')].map((x) => x.getAttribute('d'));
    const anims = [...svg.querySelectorAll('animate, animateTransform')];
    return { paths, anims: anims.length, steady: anims.every((a) => a.getAttribute('dur') === '3.6s' && a.getAttribute('begin') === '0.8s' && a.getAttribute('repeatCount') === 'indefinite'), masks: document.querySelectorAll('[id="mark-glint"]').length };
  });
  check(ICON.length === 2 && ICON.every((d) => shape.paths.includes(d)), 'same mark: the arch and the Linga on its pitha are the tab icon\'s paths');
  check(shape.anims > 0 && shape.steady, `steady drip: every track lasts 3.6 s, starts at 0.8 s and repeats (${shape.anims} tracks)`);
  check(shape.masks === 1, `one mask per page, temple page (${shape.masks})`);

  // Plays: two moments look different.
  const one = await p.locator('.brand svg').screenshot();
  await p.waitForTimeout(1200);
  const two = await p.locator('.brand svg').screenshot();
  check(!one.equals(two), 'plays: the mark changes from one moment to the next');

  const falls = await at(p, BEGIN + 0.95);
  check(falls.drip?.x === 12 && falls.drip.y > 2.6 && falls.drip.y < 7.78, `falls: the drop is between the arch and the Linga (${JSON.stringify(falls.drip)})`);
  const down = await at(p, BEGIN + 1.6);
  check(down.glint?.x === 13.15 && down.glint.y > 11.75 && down.glint.y < 18.95, `down the Linga: the glint runs down its right side (${JSON.stringify(down.glint)})`);
  const spout = await at(p, BEGIN + 2.9);
  check(spout.drip?.x === 18.75 && spout.drip.y > 19.1, `off the spout: the drop falls from the pitha's spout (${JSON.stringify(spout.drip)})`);

  const light = await glintAndStone(p);
  check(light && light.glint - light.stone >= 0.4, `page: a light glint on the dark Linga (${fmt(light)})`);
  await ctx.close();
}
{
  const ctx = await b.newContext(PHONE);
  const p = await ctx.newPage();
  await p.goto(base, { waitUntil: 'networkidle' });
  await p.waitForTimeout(400);
  const masks = await p.evaluate(() => document.querySelectorAll('[id="mark-glint"]').length);
  check(masks === 1, `one mask per page, home page (${masks})`);
  const dark = await glintAndStone(p);
  check(dark && dark.stone - dark.glint >= 0.4, `home top: a dark glint on the light Linga over the picture (${fmt(dark)})`);
  await ctx.close();
}
{
  const ctx = await b.newContext({ ...PHONE, reducedMotion: 'reduce' });
  const p = await ctx.newPage();
  await p.goto(base + 'temple/', { waitUntil: 'networkidle' });
  const shown = await p.evaluate(() => ['.drip', '.glint'].map((s) => { const el = document.querySelector('.brand svg ' + s); return el ? getComputedStyle(el).display : 'missing'; }));
  await p.waitForTimeout(1000);
  const one = await p.locator('.brand svg').screenshot();
  await p.waitForTimeout(1200);
  const two = await p.locator('.brand svg').screenshot();
  check(shown.every((d) => d === 'none') && one.equals(two), `reduced motion: still and plain (drop and glint ${shown.join(', ')}; ${one.equals(two) ? 'unchanged' : 'changed'} over 1.2 s)`);
  await ctx.close();
}
await b.close();
console.log(fail ? `FAIL: ${fail} checks` : 'PASS: a drop runs down the Linga every 3.6 s, and stays still with reduced motion');
process.exit(fail ? 1 : 0);
