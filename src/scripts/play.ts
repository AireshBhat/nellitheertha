// A video plays where it is, when its still is tapped: never before, so no data is spent unasked. Used by the updates
// (scripts/updates.ts) and the timeline (scripts/timeline.ts); the stills are drawn by mediaHtml in src/lib/updates.ts.
// The tap on the still is the permission: the video replaces it at the column's width, with sound and the phone's own
// controls, and "Close" (or the end) puts the still back.
import { MEDIA_WORDS, both } from '../lib/updates';

/** Data saver, or a 2G or 3G connection: the light version plays, and its size is the one shown. */
export function isSlow() {
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  return Boolean(connection?.saveData || /(^|-)2g|3g/.test(connection?.effectiveType || ''));
}

function close(figure: Element, focus = true) {
  figure.querySelector('video')?.pause();
  figure.querySelector('.news-player')?.remove();
  figure.classList.remove('playing');
  const still = figure.querySelector<HTMLElement>('.news-still[hidden]');
  if (still) { still.hidden = false; if (focus) still.focus(); }
}

/** Stop and close every playing video inside `root`. */
export function stopVideos(root: ParentNode = document) {
  root.querySelectorAll('.news-media.playing').forEach((f) => close(f, false));
}

let bound = false;
/** Listen (once) for taps on video stills anywhere on the page. */
export function playInPlace(slow: boolean) {
  if (bound) return;
  bound = true;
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
    shut.addEventListener('click', () => close(figure));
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
  document.querySelectorAll('[data-language-choice]').forEach((b) => b.addEventListener('click', () => stopVideos()));
}
