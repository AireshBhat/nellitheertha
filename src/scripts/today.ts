// The Brahmakalasha page during the festival (20 to 30 December 2026, Indian time): today's day is marked in the day
// strip and over its programme, and a visit with no #day in the address opens at today, so a devotee at the temple
// doesn't scroll past the earlier days. ?now=2026-12-25T09:00 shows any moment. Without the script the page is as built.
{
  const IST = 330 * 60000;
  const asked = new URLSearchParams(location.search).get('now');
  const nowMs = asked && !Number.isNaN(Date.parse(asked + 'Z')) ? Date.parse(asked + 'Z') - IST : Date.now();
  const clock = new Date(nowMs + IST); // read with getUTC*: the wall clock in India
  const day = clock.getUTCDate();
  const during = clock.getUTCFullYear() === 2026 && clock.getUTCMonth() === 11 && day >= 20 && day <= 30;
  const section = during ? document.getElementById(`dec-${day}`) : null;
  if (section) {
    document.documentElement.dataset.today = String(day);
    section.classList.add('is-today');
    section.querySelector<HTMLElement>('.today-mark')?.removeAttribute('hidden');
    const tile = document.querySelector<HTMLAnchorElement>(`.day-nav a[data-day="${day}"]`);
    tile?.classList.add('today');
    tile?.setAttribute('aria-current', 'date');
    // Only on a fresh visit at the top: a #day link, a reload part-way down or a back-button return keeps its place.
    if (!location.hash && scrollY < 40) section.scrollIntoView({ block: 'start', behavior: 'instant' });
  }
}
