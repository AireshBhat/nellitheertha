// Updates on an open page. The page is built with the updates as they were (src/lib/updates.ts draws them); this
// script redraws them for the moment the page is read (the home page shows only today's), and checks /updates.json
// every three minutes while the page is in view, so a phone left open at the temple shows a new update without a
// reload. A new update's drop ripples once. ?now=2026-12-25T09:00 shows any moment, in Indian time.
import { forHome, homeHtml, isFresh, logHtml, newestFirst, pageHtml, type Post } from '../lib/updates';

(() => {
  const boxes = [...document.querySelectorAll<HTMLElement>('[data-updates]')];
  const node = document.getElementById('updates-data');
  if (!boxes.length || !node) return;
  const IST = 330 * 60000, EVERY = 3 * 60000;
  const asked = new URLSearchParams(location.search).get('now');
  const fixed = asked && !Number.isNaN(Date.parse(asked + 'Z')) ? Date.parse(asked + 'Z') - IST : null;
  const now = () => fixed ?? Date.now();
  let posts: Post[] = JSON.parse(node.textContent || '{"posts":[]}').posts;
  const shown = new Set<string>();

  function draw() {
    const t = now();
    // An update ripples the first time this page shows it, if it is under 30 minutes old.
    const fresh = (p: Post) => !shown.has(p.id) && isFresh(p, t);
    for (const box of boxes) {
      const list = box.querySelector<HTMLElement>('[data-updates-list]');
      if (!list) continue;
      const kind = box.dataset.updates;
      const upTo = fixed ?? Infinity; // only a ?now= preview leaves out later updates
      const chosen = kind === 'home' ? forHome(posts, t, upTo) : kind === 'recent' ? newestFirst(posts, upTo).slice(0, 3) : newestFirst(posts, upTo);
      const draw = (f: (p: Post) => boolean) => (kind === 'home' ? homeHtml(chosen, t, f) : kind === 'recent' ? logHtml(chosen, true, f) : pageHtml(chosen, f));
      const plain = draw(() => false);
      if (plain !== list.dataset.drawn || chosen.some(fresh)) { list.innerHTML = draw(fresh); list.dataset.drawn = plain; }
      if (kind !== 'all') box.hidden = !chosen.length;
      // New updates are read out to screen readers, but not the first drawing as the page opens.
      if (kind !== 'all' && !list.hasAttribute('aria-live')) requestAnimationFrame(() => list.setAttribute('aria-live', 'polite'));
      chosen.forEach((p) => shown.add(p.id));
    }
  }
  draw();
  document.documentElement.classList.add('updates-ready');

  let last = Date.now();
  async function check() {
    last = Date.now();
    try {
      const response = await fetch('/updates.json', { cache: 'no-cache' });
      if (!response.ok) return;
      const latest: Post[] = (await response.json()).posts;
      if (JSON.stringify(latest) !== JSON.stringify(posts)) posts = latest;
    } catch { /* no signal at the temple: try again next time */ }
    draw(); // also moves the home page on, when an update turns a day old
  }
  setInterval(() => { if (document.visibilityState === 'visible') check(); }, EVERY);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && Date.now() - last > 60000) check(); });
})();
