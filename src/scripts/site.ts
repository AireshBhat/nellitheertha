// Sri Kshetra Nellitheertha: shared by every page. The language switch, the header's menu and Contribute dialog, and the way back to the top.
(() => {
  const body = document.body;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const storage = {
    get(key) { try { return localStorage.getItem(key); } catch { return null; } },
    set(key, value) { try { localStorage.setItem(key, value); } catch {} }
  };

  // Language. Text with a Kannada version (data-kn) switches.
  function setLanguage(language, remember = true) {
    body.dataset.language = language;
    document.querySelectorAll('[data-language-choice]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.languageChoice === language)));
    document.querySelectorAll('[data-en][data-kn]').forEach((el) => {
      el.textContent = language === 'kn' ? el.dataset.kn : el.dataset.en;
      el.lang = language === 'kn' ? 'kn' : 'en';
    });
    if (remember) storage.set('nelli-language', language);
  }
  document.querySelectorAll('[data-language-choice]').forEach((b) => b.addEventListener('click', () => setLanguage(b.dataset.languageChoice)));
  const asked = new URLSearchParams(location.search).get('lang');
  const device = (navigator.language || '').toLowerCase().startsWith('kn') ? 'kn' : 'en';
  setLanguage(['en', 'kn'].includes(asked) ? asked : storage.get('nelli-language') || device, false);

  // Header: the phone menu (under 700px) and the Contribute dialog. Without the script the links simply go to the page's Contribute section.
  const head = document.querySelector('.site-header');
  const menuBtn = head && head.querySelector('.menu-btn');
  const setMenu = (open) => { if (!menuBtn) return; head.classList.toggle('menu-open', open); menuBtn.setAttribute('aria-expanded', String(open)); };
  if (menuBtn) {
    menuBtn.addEventListener('click', () => setMenu(menuBtn.getAttribute('aria-expanded') !== 'true'));
    head.querySelector('.main-nav').addEventListener('click', (e) => { if (e.target.closest('a')) setMenu(false); });
    addEventListener('keydown', (e) => { if (e.key === 'Escape' && head.classList.contains('menu-open')) { setMenu(false); menuBtn.focus(); } });
    matchMedia('(min-width: 700px)').addEventListener('change', (e) => { if (e.matches) setMenu(false); });
  }
  const dialog = document.querySelector('.contribute-dialog');
  if (dialog && dialog.showModal) {
    document.querySelectorAll('[data-contribute]').forEach((a) => {
      a.setAttribute('aria-haspopup', 'dialog');
      a.addEventListener('click', (e) => { e.preventDefault(); setMenu(false); dialog.showModal(); });
    });
    dialog.querySelector('.cd-close').addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); }); // the backdrop is the dialog itself; its content fills a child
    dialog.querySelector('.cd-bank').addEventListener('click', () => dialog.close());
    const copy = dialog.querySelector('.copy-id');
    copy.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(copy.dataset.copy); }
      catch { const r = document.createRange(); r.selectNodeContents(copy.previousElementSibling); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); return; }
      copy.classList.add('done'); setTimeout(() => copy.classList.remove('done'), 1800);
    });
  }

  // Back to the top: appears after a screen of scrolling, nudges upward three times when it appears
  // and again at the end of the page, then rests (moving things should stop within five seconds).
  const up = document.querySelector('.to-top');
  if (!up) return;
  let shown = false, atEnd = false, queued = false;
  const nudge = () => {
    if (reduce) return;
    up.classList.remove('nudge');
    void up.offsetWidth; // restart the animation
    up.classList.add('nudge');
  };
  up.addEventListener('animationend', () => up.classList.remove('nudge'));
  function update() {
    queued = false;
    const show = scrollY > innerHeight * 1.1;
    if (show !== shown) { shown = show; up.classList.toggle('show', show); if (show) nudge(); }
    const end = scrollY + innerHeight > document.documentElement.scrollHeight - 160;
    if (end && !atEnd && shown) nudge();
    atEnd = end;
  }
  addEventListener('scroll', () => { if (!queued) { queued = true; requestAnimationFrame(update); } }, { passive: true });
  update();
})();
