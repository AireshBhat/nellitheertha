// The timeline page. An event's address (#2024-10-17-guha-pravesha) opens it; opening one puts its address in the bar
// (so it can be shared) and closes the others; closing one stops its videos. "Share this event" uses the phone's share
// sheet (WhatsApp is usually there), or copies the link. Without this script every event still opens with a tap.
import { both } from '../lib/updates';
import { isSlow, playInPlace, stopVideos } from './play';

(() => {
  const all = [...document.querySelectorAll<HTMLDetailsElement>('.tl-d')];
  if (!all.length) return;
  playInPlace(isSlow());
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

  function openFromHash(scroll: boolean) {
    const target = location.hash.length > 1 ? document.getElementById(decodeURIComponent(location.hash.slice(1))) : null;
    const d = target?.querySelector<HTMLDetailsElement>(':scope > .tl-d');
    if (!d) return;
    d.open = true;
    if (scroll) requestAnimationFrame(() => target!.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'start' }));
  }

  for (const d of all) {
    d.addEventListener('toggle', () => {
      const id = d.parentElement!.id;
      if (d.open) {
        for (const other of all) if (other !== d && other.open) other.open = false; // where name="" isn't supported
        if (location.hash !== `#${id}`) history.replaceState(null, '', `#${id}`);
      } else {
        stopVideos(d);
        if (location.hash === `#${id}`) history.replaceState(null, '', location.pathname + location.search);
      }
    });
  }

  // "Later" and "Earlier" open their event and bring it into view.
  document.addEventListener('click', (event) => {
    const step = (event.target as Element).closest<HTMLAnchorElement>('a[data-step]');
    if (!step) return;
    event.preventDefault();
    history.replaceState(null, '', step.hash);
    openFromHash(true);
  });

  // Share: the phone's share sheet where there is one, otherwise copy the address.
  document.querySelectorAll<HTMLElement>('.tl-share').forEach((p) => { p.hidden = false; });
  document.addEventListener('click', async (event) => {
    const button = (event.target as Element).closest<HTMLButtonElement>('[data-share]');
    if (!button) return;
    const item = button.closest('.tl-event')!;
    const url = `${location.origin}${location.pathname}#${item.id}`;
    const title = item.querySelector('.tl-title')?.textContent?.trim() || document.title;
    const status = item.querySelector<HTMLElement>('.tl-shared')!;
    try {
      if (navigator.share) await navigator.share({ title, url });
      else { await navigator.clipboard.writeText(url); status.innerHTML = both('Link copied', 'ಲಿಂಕ್ ನಕಲಿಸಲಾಗಿದೆ'); }
    } catch { /* the share sheet was closed */ }
  });

  addEventListener('hashchange', () => openFromHash(true));
  openFromHash(true);
})();
