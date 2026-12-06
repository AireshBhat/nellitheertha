// Updates on an open page. The page is built with the updates as they were (src/lib/updates.ts draws them); this
// script redraws them for the moment the page is read (the home page's line points only to today's), and checks /updates.json
// every three minutes while the page is in view, so a phone left open at the temple shows a new update without a
// reload. A new update's drop ripples once. ?now=2026-12-25T09:00 shows any moment, in Indian time.
// An update's video plays where it is, when its still is tapped: never before, so no data is spent unasked.
import { MEDIA_WORDS, both, forHome, isFresh, logHtml, newestFirst, nudgeHtml, pageHtml, type Post } from '../lib/updates';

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
  // Data saver, or a 2G or 3G connection: the light version plays, and its size is the one shown.
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  const slow = Boolean(connection?.saveData || /(^|-)2g|3g/.test(connection?.effectiveType || ''));

  function draw() {
    const t = now();
    // An update ripples the first time this page shows it, if it is under 30 minutes old.
    const fresh = (p: Post) => !shown.has(p.id) && isFresh(p, t);
    for (const box of boxes) {
      const list = box.querySelector<HTMLElement>('[data-updates-list]');
      if (!list || list.querySelector('.news-media.playing')) continue; // never redraw over a video someone is watching
      const kind = box.dataset.updates;
      const upTo = fixed ?? Infinity; // only a ?now= preview leaves out later updates
      const chosen = kind === 'home' ? forHome(posts, t, upTo) : kind === 'recent' ? newestFirst(posts, upTo).slice(0, 3) : newestFirst(posts, upTo);
      const draw = (f: (p: Post) => boolean) => (kind === 'home' ? nudgeHtml(chosen, t, f) : kind === 'recent' ? logHtml(chosen, true, f, slow) : pageHtml(chosen, f, slow));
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

  // ---------- a video plays in place ----------
  // The tap on the still is the permission: the video replaces it at the column's width, with sound and the phone's own
  // controls, and "Close" (or the end) puts the still back.
  function close(figure: Element, focus = true) {
    figure.querySelector('.news-player')?.remove();
    figure.classList.remove('playing');
    const still = figure.querySelector<HTMLElement>('.news-still[hidden]');
    if (still) { still.hidden = false; if (focus) still.focus(); }
  }
  document.addEventListener('click', (event) => {
    const still = (event.target as Element).closest<HTMLAnchorElement>('[data-play]');
    if (!still) return;
    event.preventDefault();
    const figure = still.closest('.news-media')!;
    const video = document.createElement('video');
    Object.assign(video, { controls: true, playsInline: true, preload: 'auto', poster: still.querySelector('img')?.src || '' });
    video.setAttribute('playsinline', '');
    video.src = (slow ? still.dataset.light : still.dataset.main) || still.href;
    const img = still.querySelector('img');
    if (img) { video.setAttribute('width', img.getAttribute('width') || ''); video.setAttribute('height', img.getAttribute('height') || ''); }
    const player = document.createElement('div');
    player.className = 'news-player';
    const shut = document.createElement('button');
    shut.type = 'button'; shut.className = 'news-close';
    shut.innerHTML = both(MEDIA_WORDS.close[0], MEDIA_WORDS.close[1]);
    shut.addEventListener('click', () => { video.pause(); close(figure); });
    player.append(video, shut);
    video.addEventListener('ended', () => close(figure, false));
    video.addEventListener('error', () => {
      const note = document.createElement('p');
      note.className = 'news-failed';
      note.innerHTML = `${both(MEDIA_WORDS.failed[0], MEDIA_WORDS.failed[1])} <a href="${still.href}">${both(MEDIA_WORDS.file[0], MEDIA_WORDS.file[1])}</a>`;
      video.replaceWith(note);
    }, { once: true });
    still.hidden = true;
    figure.classList.add('playing');
    figure.append(player);
    video.play().catch(() => { /* the phone's own play button is there */ });
  });
  // Changing language mid-video stops it: the other language may have its own version.
  document.querySelectorAll('[data-language-choice]').forEach((b) => b.addEventListener('click', () => {
    document.querySelectorAll('.news-media.playing').forEach((f) => { f.querySelector('video')?.pause(); close(f, false); });
  }));
})();
