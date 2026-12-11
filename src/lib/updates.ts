// Updates: short notices from the temple during the Brahmakalasha ("The Brahmakalashabhisheka now begins at 10:40 AM").
// The editors post them through the update bot (scripts/updates-tool.ts), which writes src/content/updates.json. This file
// checks that data and draws it, for the build (pages/updates, the Brahmakalasha page, the home page's panel) and for
// the browser (scripts/updates.ts redraws when /updates.json changes), so both always draw the same thing.
// Plain TypeScript with no Astro imports, so the bot's tool can run it in Node.
import { clockKn } from './kn-words.ts';

export interface Post {
  id: string;          // 20261225-0942, or 20261225-0942-2 for a second post in the same minute
  at: string;          // when it was published, Indian time: 2026-12-25T09:42:00+05:30
  en: string;
  kn: string;
  kn_from?: string;    // who wrote the Kannada: "editor", or the Sarvam model that translated the English
  pinned?: boolean;    // kept on the home page until unpinned
  edited?: string | null;
  media?: Media;       // one video or one photo; the words above become its caption
}
export interface Updates { posts: Post[] }
/** A file in the media store (Vercel Blob), and its size, which is shown before anyone spends data on it. */
export interface Stored { url: string; bytes: number }
/** A video in two sizes: `main` (540p) and `light` (360p, for slow connections and data saver). With an English and a
 *  Kannada version, the one matching the language switch plays. */
export interface VideoFile { lang?: 'en' | 'kn'; main: Stored; light: Stored }
export type Media =
  | { kind: 'video'; width: number; height: number; seconds: number; poster: string; files: VideoFile[] }
  | { kind: 'photo'; width: number; height: number; src: string; bytes?: number };

export const LIMITS = { enMin: 3, enMax: 300, knMax: 700, pinned: 3 };
const ID = /^\d{8}-\d{4}(-\d+)?$/;
const AT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?\+05:30$/;
const URL_RE = /https?:\/\/[^\s<>"']+/g;
const KANNADA = /[ಀ-೿]/;

const linkProblems = (name: string, s: string) => {
  const out: string[] = [], links = s.match(URL_RE) ?? [];
  if (/[<>]/.test(s)) out.push(`the ${name} has < or >: plain text only`);
  if (links.length > 1) out.push(`the ${name} has ${links.length} links; one at most`);
  if (links.some((l) => !l.startsWith('https://'))) out.push(`the ${name} has a link that is not https://`);
  return out;
};
/** The problems with an update's English on its own, or none. */
export function englishProblems(en: string): string[] {
  const e = en.trim(), out: string[] = [];
  if (e.length < LIMITS.enMin) out.push('the English is empty or too short');
  if (e.length > LIMITS.enMax) out.push(`the English is ${e.length} characters; keep it to ${LIMITS.enMax}`);
  return [...out, ...linkProblems('English', e)];
}
/** The problems with one post's text, or none. Shared with the bot's tool, so it refuses what the build would. */
export function textProblems(en: string, kn: string): string[] {
  const k = kn.trim(), out = englishProblems(en);
  if (!KANNADA.test(k)) out.push('the Kannada has no Kannada letters');
  if (k.length > LIMITS.knMax) out.push(`the Kannada is ${k.length} characters; keep it to ${LIMITS.knMax}`);
  out.push(...linkProblems('Kannada', k));
  if ((en.trim().match(URL_RE) ?? []).join() !== (k.match(URL_RE) ?? []).join()) out.push('the English and the Kannada must have the same link');
  return out;
}

// Media come only from the site's own media store (Vercel Blob) or from the site itself: never an address an editor or a
// model typed in.
const MEDIA_URL = /^(https:\/\/[a-z0-9]+\.public\.blob\.vercel-storage\.com\/|\/assets\/updates\/)[A-Za-z0-9._\/-]+$/;
const stored = (u: unknown) => typeof u === 'string' && MEDIA_URL.test(u);
const whole = (n: unknown) => Number.isInteger(n) && (n as number) > 0;
/** The problems with an update's video or photo, or none. */
export function mediaProblems(m: unknown): string[] {
  const x = m as Record<string, any>, out: string[] = [];
  if (!x || typeof x !== 'object') return ['media must be a video or a photo'];
  if (!whole(x.width) || !whole(x.height)) out.push('media width and height must be whole numbers');
  if (x.kind === 'photo') {
    if (!stored(x.src)) out.push('the photo must be a file in the media store');
  } else if (x.kind === 'video') {
    if (!stored(x.poster)) out.push('the video\'s still must be a file in the media store');
    if (typeof x.seconds !== 'number' || x.seconds <= 0 || x.seconds > 180) out.push('a video must be 3 minutes or shorter');
    const files = x.files;
    if (!Array.isArray(files) || files.length < 1 || files.length > 2) out.push('a video has one file, or one in English and one in Kannada');
    else {
      for (const f of files) if (!stored(f?.main?.url) || !stored(f?.light?.url) || !whole(f?.main?.bytes) || !whole(f?.light?.bytes)) out.push('each video needs a main and a light version in the media store, with their sizes');
      if (files.length === 2 && files.map((f: VideoFile) => f?.lang).sort().join() !== 'en,kn') out.push('two video files must be one English and one Kannada');
    }
  } else out.push('media must be a video or a photo');
  return out;
}

/** The updates file, checked. A bad file throws, naming the post and the problem, so the build stops. */
export function checkUpdates(data: unknown): Updates {
  const posts = (data as Updates)?.posts;
  if (!Array.isArray(posts)) throw new Error('updates: the file must be { "posts": [...] }');
  const ids = new Set<string>();
  for (const [i, p] of posts.entries()) {
    const where = `updates: post ${i + 1}${p?.id ? ` (${p.id})` : ''}`;
    if (typeof p?.id !== 'string' || !ID.test(p.id)) throw new Error(`${where}: id must look like 20261225-0942`);
    if (ids.has(p.id)) throw new Error(`${where}: the id is used twice`);
    ids.add(p.id);
    if (typeof p.at !== 'string' || !AT.test(p.at) || Number.isNaN(Date.parse(p.at))) throw new Error(`${where}: at must be a time like 2026-12-25T09:42:00+05:30`);
    if (typeof p.en !== 'string' || typeof p.kn !== 'string') throw new Error(`${where}: en and kn must both be text`);
    const problems = textProblems(p.en, p.kn);
    if (problems.length) throw new Error(`${where}: ${problems.join('; ')}`);
    if (p.pinned !== undefined && typeof p.pinned !== 'boolean') throw new Error(`${where}: pinned must be true or false`);
    if (p.media !== undefined) { const m = mediaProblems(p.media); if (m.length) throw new Error(`${where}: ${m.join('; ')}`); }
  }
  const pinned = posts.filter((p) => p.pinned).length;
  if (pinned > LIMITS.pinned) throw new Error(`updates: ${pinned} posts are pinned; ${LIMITS.pinned} at most`);
  return { posts: [...posts].sort((a, b) => Date.parse(a.at) - Date.parse(b.at)) };
}

// ---------- time, always the wall clock in India ----------
const IST = 330 * 60000, HOUR = 3600000;
const wall = (at: string) => new Date(Date.parse(at) + IST); // read with getUTC*
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MONTHS_KN = ['ಜನವರಿ', 'ಫೆಬ್ರವರಿ', 'ಮಾರ್ಚ್', 'ಏಪ್ರಿಲ್', 'ಮೇ', 'ಜೂನ್', 'ಜುಲೈ', 'ಆಗಸ್ಟ್', 'ಸೆಪ್ಟೆಂಬರ್', 'ಅಕ್ಟೋಬರ್', 'ನವೆಂಬರ್', 'ಡಿಸೆಂಬರ್'];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const WEEKDAYS_KN = ['ಭಾನುವಾರ', 'ಸೋಮವಾರ', 'ಮಂಗಳವಾರ', 'ಬುಧವಾರ', 'ಗುರುವಾರ', 'ಶುಕ್ರವಾರ', 'ಶನಿವಾರ'];

/** The day in India, 2026-12-25, for grouping. */
export const dayOf = (at: string) => wall(at).toISOString().slice(0, 10);
const minuteOf = (at: string) => { const d = wall(at); return d.getUTCHours() * 60 + d.getUTCMinutes(); };
/** "9:42 AM" and "ಬೆಳಗ್ಗೆ 9:42", as the programme writes times. */
export function timeEn(at: string): string {
  const m = minuteOf(at), h = Math.floor(m / 60);
  return `${(h % 12) || 12}:${String(m % 60).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}
export const timeKn = (at: string) => clockKn(minuteOf(at)).join(' ');
/** "Friday 25 December" and "ಡಿಸೆಂಬರ್ 25, ಶುಕ್ರವಾರ", as the programme's days are written. */
export function dateEn(at: string): string { const d = wall(at); return `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`; }
export function dateKn(at: string): string { const d = wall(at); return `${MONTHS_KN[d.getUTCMonth()]} ${d.getUTCDate()}, ${WEEKDAYS_KN[d.getUTCDay()]}`; }

// ---------- which updates show where ----------
/** Newest first. `upTo` leaves out updates from after a moment: only for a ?now= preview of an earlier moment. In normal
 *  use it stays Infinity, because the clock that stamped an update (the bot's machine) and the clock reading it (a
 *  phone, the build) can be a little apart, and a new update must not hide for those seconds. */
export const newestFirst = (posts: Post[], upTo = Infinity) => posts.filter((p) => Date.parse(p.at) <= upTo).sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
/** The home page's panel: the newest update if it is under 24 hours old, and the newest pinned one. Two at most. */
export function forHome(posts: Post[], now: number, upTo = Infinity): Post[] {
  const list = newestFirst(posts, upTo);
  const fresh = list.find((p) => now - Date.parse(p.at) < 24 * HOUR);
  const pinned = list.find((p) => p.pinned && p !== fresh);
  return [fresh, pinned].filter((p): p is Post => Boolean(p));
}
/** The Brahmakalasha page's line: the home page's choice, or else the newest update, so the way to them is always there. */
export function forFestival(posts: Post[], now: number, upTo = Infinity): Post[] {
  const home = forHome(posts, now, upTo);
  return home.length ? home : newestFirst(posts, upTo).slice(0, 1);
}
/** Under 30 minutes old (or stamped by a clock a little ahead): its drop ripples once when it first appears. */
export const isFresh = (p: Post, now: number) => Math.abs(now - Date.parse(p.at)) < HOUR / 2;

// ---------- drawing ----------
export const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** Plain text with its one link made a link, shown without https:// so it reads and wraps on a phone. */
export function textHtml(s: string): string {
  let out = '', at = 0;
  for (const m of s.trim().matchAll(URL_RE)) {
    const url = m[0].replace(/[.,;:!?)]+$/, '');
    out += esc(s.trim().slice(at, m.index)) + `<a href="${esc(url)}" rel="noopener">${esc(url.replace(/^https:\/\//, ''))}</a>`;
    at = m.index! + url.length;
  }
  return (out + esc(s.trim().slice(at))).replace(/\n+/g, '<br>');
}
/** English and Kannada side by side; the language switch shows one (styles: .en-only, .kn-only). */
export const both = (en: string, kn: string) => `<span class="en-only">${en}</span><span class="kn-only" lang="kn">${kn}</span>`;

export const WORDS = {
  update: ['Update', 'ಪ್ರಕಟಣೆ'],
  new: ['New update', 'ಹೊಸ ಪ್ರಕಟಣೆ'],
  updates: ['Updates', 'ಪ್ರಕಟಣೆಗಳು'],
  all: ['All updates', 'ಎಲ್ಲಾ ಪ್ರಕಟಣೆಗಳು'],
  none: ['No updates yet.', 'ಇನ್ನೂ ಯಾವುದೇ ಪ್ರಕಟಣೆಗಳಿಲ್ಲ.'],
} as const;
const PLAY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8.5 5.8v12.4L18.4 12z"/></svg>';
export const MEDIA_WORDS = { play: ['Play video', 'ವೀಡಿಯೊ ನೋಡಿ'], photo: ['Open the photo', 'ಚಿತ್ರ ತೆರೆಯಿರಿ'], close: ['Close', 'ಮುಚ್ಚಿ'], failed: ['Couldn’t play. Try again.', 'ವೀಡಿಯೊ ತೆರೆಯಲಾಗಲಿಲ್ಲ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.'], file: ['Open the file', 'ಫೈಲ್ ತೆರೆಯಿರಿ'] } as const;
/** "3.1 MB", "12 MB": what a tap will cost. */
export const megabytes = (bytes: number) => { const m = bytes / 1048576; return `${m < 10 ? m.toFixed(1).replace(/\.0$/, '') : Math.round(m)} MB`; };
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
/** An update's video or photo. A video is its still, a play mark and "0:35 · 3 MB": nothing more is downloaded until it
 *  is tapped (scripts/updates.ts then plays it in place). Without JavaScript the still is a link to the file. `slow`
 *  (data saver, or a 2G or 3G connection) shows the light version's size, which is the one that will play. */
export function mediaHtml(m: Media | undefined, slow = false): string {
  if (!m) return '';
  if (m.kind === 'photo') {
    // The caption above says what is in it; the link's name says what a tap does.
    return `<figure class="news-media news-photo"><a href="${esc(m.src)}"><span class="vh">${both(MEDIA_WORDS.photo[0], MEDIA_WORDS.photo[1])}</span><img src="${esc(m.src)}" alt="" width="${m.width}" height="${m.height}" loading="lazy" decoding="async"></a></figure>`;
  }
  const still = (f: VideoFile, label: string, cls: string, lang = '') => {
    const meta = `${clock(m.seconds)} · ${megabytes((slow ? f.light : f.main).bytes)}`;
    return `<a class="news-still${cls}"${lang} href="${esc(f.main.url)}" data-play data-main="${esc(f.main.url)}" data-light="${esc(f.light.url)}">`
      + `<span class="news-frame"><img src="${esc(m.poster)}" alt="" width="${m.width}" height="${m.height}" loading="lazy" decoding="async"><span class="news-play">${PLAY}</span></span>`
      + `<span class="news-meta">${label}<span data-no-kn>${meta}</span></span></a>`;
  };
  const hidden = (s: string) => `<span class="vh">${s}, </span>`;
  const byLang = (l: 'en' | 'kn') => m.files.find((f) => f.lang === l);
  const en = byLang('en'), kn = byLang('kn');
  const inner = en && kn
    ? still(en, hidden(MEDIA_WORDS.play[0]), ' en-only') + still(kn, hidden(MEDIA_WORDS.play[1]), ' kn-only', ' lang="kn"')
    : still(m.files[0], both(hidden(MEDIA_WORDS.play[0]), hidden(MEDIA_WORDS.play[1])), '');
  // --ar for the shape, --r (width over height) so a playing video is never taller than the screen.
  return `<figure class="news-media news-video" style="--ar:${m.width}/${m.height};--r:${(m.width / m.height).toFixed(4)}">${inner}</figure>`;
}

const DROP = '<svg viewBox="0 0 18 24" aria-hidden="true"><path d="M9 1C9 1 2 11 2 16a7 7 0 0 0 14 0C16 11 9 1 9 1Z"/></svg>';

/** The home page's panel: one quiet line, the water drop and "New update · 2:48 PM", linking to the updates page.
 *  It only says there is an update; the update itself is on /updates/. The date is added when it is not from today. */
export function nudgeHtml(posts: Post[], now?: number, fresh: (p: Post) => boolean = () => false): string {
  const p = posts[0];
  if (!p) return '';
  const today = now === undefined ? null : dayOf(new Date(now).toISOString());
  const sameDay = dayOf(p.at) === today, recent = now !== undefined && now - Date.parse(p.at) < 24 * HOUR;
  const [word, wordKn] = recent ? WORDS.new : WORDS.update;
  const en = `${word} · ${sameDay ? '' : `${dateEn(p.at).split(' ').slice(1).join(' ')}, `}${timeEn(p.at)}`;
  const kn = `${wordKn} · ${sameDay ? '' : `${dateKn(p.at).split(',')[0]}, `}${timeKn(p.at)}`;
  return `<a class="more news-nudge${fresh(p) ? ' fresh' : ''}" href="/updates/" data-id="${esc(p.id)}"><span class="news-drop">${DROP}</span>`
    + `<time datetime="${esc(p.at)}">${both(esc(en), esc(kn))}</time></a>`;
}

/** A list of updates set like the programme: the time in the left column (and the day under it, when `dates`). */
export function logHtml(posts: Post[], dates: boolean, fresh: (p: Post) => boolean = () => false, slow = false): string {
  const items = posts.map((p) => `<li class="${fresh(p) ? 'fresh' : ''}" data-id="${esc(p.id)}"><span class="t"><time datetime="${esc(p.at)}">${both(esc(timeEn(p.at)), esc(timeKn(p.at)))}</time>`
    + (dates ? `<small>${both(esc(dateEn(p.at)), esc(dateKn(p.at)))}</small>` : '')
    + `</span><div class="x">${both(textHtml(p.en), textHtml(p.kn))}${mediaHtml(p.media, slow)}</div></li>`).join('');
  return `<ol class="prog news-log">${items}</ol>`;
}

/** The updates page: every update, grouped by day, newest first. */
export function pageHtml(posts: Post[], fresh: (p: Post) => boolean = () => false, slow = false): string {
  if (!posts.length) return `<p class="news-none">${both(WORDS.none[0], WORDS.none[1])}</p>`;
  const days = new Map<string, Post[]>();
  for (const p of posts) days.set(dayOf(p.at), [...(days.get(dayOf(p.at)) ?? []), p]);
  return [...days].map(([day, list]) => `<section class="day news-day" id="day-${day}" aria-labelledby="day-${day}-title">`
    + `<h2 id="day-${day}-title">${both(esc(dateEn(list[0].at)), esc(dateKn(list[0].at)))}</h2>${logHtml(list, false, fresh, slow)}</section>`).join('');
}
