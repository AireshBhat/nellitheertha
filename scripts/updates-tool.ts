// The update bot's tool: the only thing that changes src/content/updates.json, and through it the site's updates.
// The agent in the editors' Telegram group calls it (through scripts/updates-mcp.ts); a person can run it too.
// It refuses what the build would refuse (src/lib/updates.ts), gets the Kannada from Sarvam AI when the editor gives
// none, and commits the one file to GitHub. Vercel then builds the site in about a minute.
//
//   node scripts/updates-tool.ts prepare "<English>" [--kn "<Kannada>"]   check it and get the Kannada; changes nothing
//   node scripts/updates-tool.ts publish "<English>" [--kn "<Kannada>"] [--kn-from "<who wrote it>"] [--pin]
//        [--video <file> | --video-en <file> --video-kn <file> | --photo <file>] [--still-at <seconds>]
//   node scripts/updates-tool.ts edit <id> "<English>" [--kn "<Kannada>"]
//   node scripts/updates-tool.ts remove <id>
//   node scripts/updates-tool.ts pin <id> | unpin <id>
//   node scripts/updates-tool.ts list [n]
//
// Settings, from the environment (or ../.env beside this repository):
//   GITHUB_TOKEN     a fine-grained token for this one repository, with Contents: read and write
//   UPDATES_REPO     owner/name (default AireshBhat/nellitheertha); UPDATES_BRANCH (default main)
//   UPDATES_LOCAL    a file path: read and write that file instead of GitHub (for trying things out)
//   SARVAM_API_KEY   for the Kannada
//   BLOB_READ_WRITE_TOKEN   the site's Vercel Blob store, for an update's video or photo (ffmpeg and ffprobe must be
//                    installed). With UPDATES_LOCAL, media go to UPDATES_MEDIA_DIR instead (default public/assets/updates).
//   UPDATES_MEDIA_FROM  folders a file from the agent may come from (default ~/.hermes/cache): an agent's path anywhere
//                    else is refused, so a message in the group can never make the tool publish another file.
// Every answer is one line of JSON: {"ok": true, ...} or {"ok": false, "error": "..."}.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { checkUpdates, englishProblems, mediaProblems, textProblems, type Media, type Post, type Stored, type Updates, type VideoFile } from '../src/lib/updates.ts';
import { clockKn } from '../src/lib/kn-words.ts';
import { GLOSSARY } from './sarvam.ts';

const root = path.resolve(import.meta.dirname, '..');
const envFile = path.join(root, '..', '.env');
const fromEnvFile = (name: string) => (fs.existsSync(envFile) ? fs.readFileSync(envFile, 'utf8').match(new RegExp(`^${name}=(.+)$`, 'm'))?.[1]?.trim().replace(/^["']|["']$/g, '') : undefined);
const setting = (name: string, fallback?: string) => process.env[name] || fromEnvFile(name) || fallback;

const FILE = 'src/content/updates.json';
const PER_HOUR = 20; // new updates in any hour; more than this is a runaway, not a festival
const IST = 330 * 60000;

// ---------- where the file lives: GitHub, or a local file for trying things out ----------
interface Store { read(): Promise<{ data: Updates; sha?: string }>; write(data: Updates, message: string, sha?: string): Promise<void> }
const serialise = (data: Updates) => JSON.stringify(data, null, 1) + '\n';

function localStore(file: string): Store {
  return {
    async read() { return { data: JSON.parse(fs.readFileSync(file, 'utf8')) }; },
    async write(data) { fs.writeFileSync(file, serialise(data)); },
  };
}

class Conflict extends Error {}
function githubStore(): Store {
  const token = setting('GITHUB_TOKEN'), repo = setting('UPDATES_REPO', 'AireshBhat/nellitheertha'), branch = setting('UPDATES_BRANCH', 'main');
  if (!token) throw new Error('GITHUB_TOKEN is not set');
  const api = `https://api.github.com/repos/${repo}/contents/${FILE}`;
  const headers = { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'nellitheertha-updates' };
  return {
    async read() {
      const r = await fetch(`${api}?ref=${encodeURIComponent(branch!)}`, { headers });
      if (!r.ok) throw new Error(`GitHub: could not read ${FILE} (${r.status})`);
      const j = await r.json();
      return { data: JSON.parse(Buffer.from(j.content, 'base64').toString('utf8')), sha: j.sha };
    },
    async write(data, message, sha) {
      const r = await fetch(api, { method: 'PUT', headers, body: JSON.stringify({ message, sha, branch, content: Buffer.from(serialise(data)).toString('base64') }) });
      if (r.status === 409 || r.status === 422) throw new Conflict(`GitHub: ${r.status}`);
      if (!r.ok) throw new Error(`GitHub: could not write ${FILE} (${r.status} ${(await r.text()).slice(0, 200)})`);
    },
  };
}
const store = (): Store => (setting('UPDATES_LOCAL') ? localStore(path.resolve(setting('UPDATES_LOCAL')!)) : githubStore());

/** Read, change, check, write; if someone else wrote in between, read again and redo the change. */
async function change(fn: (data: Updates) => string): Promise<string> {
  const s = store();
  for (let attempt = 0; ; attempt++) {
    const { data, sha } = await s.read();
    const message = fn(data);
    checkUpdates(data); // the build's own check: what it would refuse is never written
    try { await s.write(data, message, sha); return message; }
    catch (e) { if (!(e instanceof Conflict) || attempt >= 3) throw e; }
  }
}

// ---------- Kannada, from Sarvam AI ----------
const SYSTEM = `You translate short notices from Sri Somanatheshwara Guhalaya, Sri Kshetra Nellitheertha (a cave temple near Mangaluru), posted on its website during the Brahmakalasha festival, into Kannada for devotees.
Rules:
- Translate faithfully and completely. Add nothing and drop nothing. Plain, standard written Kannada, as in the temple's printed invitation (patrike).
- Keep every number, time and date exactly, with the same digits (0-9). Keep web addresses and phone numbers exactly as written.
- People's names and place names are written in Kannada letters, as they are pronounced.
- Use these forms:
${GLOSSARY}`;
const digits = (s: string) => (s.match(/\d+/g) ?? []).sort().join(' ');
const links = (s: string) => (s.match(/https?:\/\/\S+/g) ?? []).join(' ');
function translationProblems(en: string, kn: string): string[] {
  const out = textProblems(en, kn);
  if (digits(en) !== digits(kn)) out.push(`the numbers changed: "${digits(en)}" became "${digits(kn)}"`);
  if (links(en) !== links(kn)) out.push('the link changed');
  return out;
}
async function sarvam(url: string, body: object) {
  const key = setting('SARVAM_API_KEY');
  if (!key) throw new Error('SARVAM_API_KEY is not set');
  const r = await fetch(url, { method: 'POST', headers: { 'api-subscription-key': key, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`Sarvam: ${r.status} ${(await r.text()).slice(0, 200)}`);
  return r.json();
}
// Times as the patrike writes them, "ಬೆಳಗ್ಗೆ 10:40" for 10:40 AM: put in before translating (the model keeps them as given),
// and put right afterwards if an "AM" or "PM" is left.
const TIME = /\b(\d{1,2}):(\d{2}) ?([AaPp])\.? ?[Mm]\.?/g;
const asPatrike = (s: string) => s.replace(TIME, (_m, h, mm, ap) => clockKn((Number(h) % 12) * 60 + Number(mm) + (/p/i.test(ap) ? 720 : 0)).join(' '))
  .replace(/(\d) (ಕ್ಕೆ|ರವರೆಗೆ|ರಿಂದ)/g, '$1$2'); // "10:40ಕ್ಕೆ", as the site writes "10:20ಕ್ಕೆ"
/** The Kannada for an English notice. A translation that changes a number, a time or the link is never used. */
export async function toKannada(enIn: string): Promise<{ kn: string; from: string }> {
  const tried: string[] = [], en = asPatrike(enIn);
  try {
    const j = await sarvam('https://api.sarvam.ai/v1/chat/completions', {
      model: 'sarvam-105b', temperature: 0.2, max_tokens: 2048, reasoning_effort: null, response_format: { type: 'json_object' },
      messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: `Translate the "en" text into Kannada. Reply with JSON: {"kn": "..."}\n${JSON.stringify({ en })}` }],
    });
    const kn = asPatrike(String(JSON.parse(j.choices[0].message.content ?? '{}').kn ?? '').trim());
    const problems = translationProblems(en, kn);
    if (!problems.length) return { kn, from: 'sarvam-105b' };
    tried.push(`sarvam-105b: ${problems.join('; ')}`);
  } catch (e) { tried.push(`sarvam-105b: ${(e as Error).message}`); }
  try {
    const j = await sarvam('https://api.sarvam.ai/translate', { input: en, source_language_code: 'en-IN', target_language_code: 'kn-IN', model: 'sarvam-translate:v1', mode: 'formal', numerals_format: 'international' });
    const kn = asPatrike(String(j.translated_text ?? '').trim());
    const problems = translationProblems(en, kn);
    if (!problems.length) return { kn, from: 'sarvam-translate:v1' };
    tried.push(`sarvam-translate:v1: ${problems.join('; ')}`);
  } catch (e) { tried.push(`sarvam-translate:v1: ${(e as Error).message}`); }
  throw new Error(`no safe Kannada for this (${tried.join(' | ')}); write the Kannada yourself with --kn`);
}

// ---------- an update's video or photo ----------
// A video becomes two versions, 540p (main) and 360p (light, for slow connections and data saver), and a still from about a
// third of the way in; a photo is resized to 1600 px at most. All go to the media store, and the update records their
// addresses and sizes (src/lib/updates.ts checks them).
const run = promisify(execFile);
const ffmpeg = (args: string[]) => run('ffmpeg', ['-v', 'error', '-y', ...args], { maxBuffer: 1 << 24 });
async function probe(file: string) {
  const { stdout } = await run('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,width,height:format=duration', '-of', 'json', file]);
  const j = JSON.parse(stdout), v = (j.streams ?? []).find((x: { codec_type: string }) => x.codec_type === 'video');
  if (!v) throw new Error(`${path.basename(file)} is not a video or a photo`);
  return { width: Number(v.width), height: Number(v.height), seconds: Number(j.format?.duration) || 0 };
}
// Scale so the shorter side is at most `side` pixels, never up.
const shorter = (side: number) => `scale='if(gt(iw,ih),-2,min(${side},iw))':'if(gt(iw,ih),min(${side},ih),-2)'`;
const isPhoto = (file: string) => /\.(jpe?g|png|webp|heic|heif)$/i.test(file);

/** A file the agent names must be inside the folders it may come from (UPDATES_MEDIA_FROM). */
function allowed(file: string) {
  const roots = (setting('UPDATES_MEDIA_FROM') || path.join(os.homedir(), '.hermes', 'cache')).split(',').map((r) => fs.realpathSync(r.trim()));
  const real = fs.realpathSync(file);
  if (!roots.some((r) => real === r || real.startsWith(r + path.sep))) throw new Error(`${file} is not in a folder files may come from`);
  return real;
}

interface MediaStore { put(name: string, file: string, type: string): Promise<Stored>; del(urls: string[]): Promise<void> }
async function mediaStore(): Promise<MediaStore> {
  if (setting('UPDATES_LOCAL')) {
    const dir = path.resolve(setting('UPDATES_MEDIA_DIR', path.join(root, 'public/assets/updates'))!);
    return {
      async put(name, file) { fs.mkdirSync(dir, { recursive: true }); fs.copyFileSync(file, path.join(dir, name)); return { url: `/assets/updates/${name}`, bytes: fs.statSync(file).size }; },
      async del(urls) { for (const u of urls) if (u.startsWith('/assets/updates/')) fs.rmSync(path.join(dir, path.basename(u)), { force: true }); },
    };
  }
  const token = setting('BLOB_READ_WRITE_TOKEN');
  if (!token) throw new Error('BLOB_READ_WRITE_TOKEN is not set: the media store is needed for a video or a photo');
  const blob = await import('@vercel/blob');
  return {
    async put(name, file, type) {
      const r = await blob.put(`updates/${name}`, fs.readFileSync(file), { access: 'public', addRandomSuffix: true, contentType: type, token });
      return { url: r.url, bytes: fs.statSync(file).size };
    },
    async del(urls) { const ours = urls.filter((u) => /\.public\.blob\.vercel-storage\.com\//.test(u)); if (ours.length) await blob.del(ours, { token }); },
  };
}
const mediaUrls = (m?: Media) => (!m ? [] : m.kind === 'photo' ? [m.src] : [m.poster, ...m.files.flatMap((f) => [f.main.url, f.light.url])]);

export interface MediaIn { video?: string; videoEn?: string; videoKn?: string; photo?: string; stillAt?: number }
/** Encode and upload an update's video or photo. `fromAgent`: the paths came from the agent, so they must be allowed. */
export async function makeMedia(input: MediaIn, fromAgent = false): Promise<Media | undefined> {
  const pick = (f?: string) => (f ? (fromAgent ? allowed(f) : path.resolve(f)) : undefined);
  const photo = pick(input.photo), single = pick(input.video), en = pick(input.videoEn), kn = pick(input.videoKn);
  if (!photo && !single && !en && !kn) return undefined;
  if ((en || kn) && !(en && kn)) throw new Error('a video in two languages needs both --video-en and --video-kn');
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'nelli-media-')), store = await mediaStore();
  const stamp = new Date(Date.now() + IST).toISOString().slice(0, 16).replace(/\D/g, '') + '-' + Math.random().toString(36).slice(2, 6), done: Stored[] = [];
  const up = async (name: string, file: string, type: string) => { const s = await store.put(`${stamp}-${name}`, file, type); done.push(s); return s; };
  try {
    if (photo || (single && isPhoto(single))) {
      const src = (photo || single)!, out = path.join(work, 'photo.jpg');
      await ffmpeg(['-i', src, '-vf', `scale='if(gt(iw,ih),min(1600,iw),-2)':'if(gt(iw,ih),-2,min(1600,ih))'`, '-frames:v', '1', '-q:v', '4', out]);
      const { width, height } = await probe(out);
      const stored = await up('photo.jpg', out, 'image/jpeg');
      return { kind: 'photo', width, height, src: stored.url, bytes: stored.bytes };
    }
    const sources: [VideoFile['lang'] | undefined, string][] = en && kn ? [['en', en], ['kn', kn]] : [[undefined, single!]];
    const files: VideoFile[] = [];
    let shape = { width: 0, height: 0, seconds: 0 }, poster = '';
    for (const [lang, src] of sources) {
      const tag = lang ? `-${lang}` : '';
      const main = path.join(work, `main${tag}.mp4`), light = path.join(work, `light${tag}.mp4`);
      const common = ['-c:v', 'libx264', '-preset', 'medium', '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-ac', '2', '-movflags', '+faststart', '-t', '180'];
      await ffmpeg(['-i', src, '-vf', shorter(540), '-crf', '28', '-b:a', '96k', ...common, main]);
      await ffmpeg(['-i', src, '-vf', shorter(360), '-crf', '30', '-b:a', '64k', ...common, light]);
      const info = await probe(main);
      if (info.seconds < 1) throw new Error(`${path.basename(src)} is too short to be a video`);
      if (!poster) {
        shape = info;
        const still = path.join(work, 'still.jpg');
        await ffmpeg(['-ss', String(input.stillAt ?? Math.min(info.seconds * 0.35, 20)), '-i', main, '-frames:v', '1', '-q:v', '4', still]);
        poster = (await up('still.jpg', still, 'image/jpeg')).url;
      }
      files.push({ ...(lang ? { lang } : {}), main: await up(`540${tag}.mp4`, main, 'video/mp4'), light: await up(`360${tag}.mp4`, light, 'video/mp4') });
    }
    const media: Media = { kind: 'video', width: shape.width, height: shape.height, seconds: Math.round(shape.seconds * 10) / 10, poster, files };
    const problems = mediaProblems(media);
    if (problems.length) throw new Error(problems.join('; '));
    return media;
  } catch (e) {
    await store.del(done.map((d) => d.url)).catch(() => {});
    throw e;
  } finally { fs.rmSync(work, { recursive: true, force: true }); }
}

// ---------- the commands ----------
const clean = (s: string) => s.replace(/\r/g, '').replace(/[ \t]+/g, ' ').replace(/\n{2,}/g, '\n').trim();
const nowAt = () => new Date(Date.now() + IST).toISOString().slice(0, 19) + '+05:30';
const short = (s: string) => (s.length > 60 ? s.slice(0, 57) + '...' : s);
const find = (data: Updates, id: string) => { const p = data.posts.find((x) => x.id === id); if (!p) throw new Error(`no update with id ${id}; "list" shows them`); return p; };

/** Check an update and get its Kannada. Changes nothing. */
export async function prepare(enIn: string, knIn?: string, knFrom = 'editor') {
  const en = clean(enIn);
  const first = englishProblems(en);
  if (first.length) throw new Error(first.join('; '));
  const { kn, from } = knIn ? { kn: clean(knIn), from: knFrom } : await toKannada(en);
  const problems = textProblems(en, kn);
  if (problems.length) throw new Error(problems.join('; '));
  return { en, kn, kn_from: from };
}

export async function publish(enIn: string, knIn?: string, pinned = false, knFrom?: string, mediaIn: MediaIn = {}, fromAgent = false) {
  const draft = await prepare(enIn, knIn, knFrom);
  const media = await makeMedia(mediaIn, fromAgent); // uploaded first; taken down again if the update can't be written
  let post!: Post;
  const write = () => change((data) => {
    const at = nowAt(), hourAgo = Date.parse(at) - 3600000;
    if (data.posts.filter((p) => Date.parse(p.at) > hourAgo).length >= PER_HOUR) throw new Error(`${PER_HOUR} updates in the last hour already; wait a little`);
    const base = at.slice(0, 10).replace(/-/g, '') + '-' + at.slice(11, 16).replace(':', '');
    let id = base;
    for (let n = 2; data.posts.some((p) => p.id === id); n++) id = `${base}-${n}`;
    post = { id, at, en: draft.en, kn: draft.kn, kn_from: draft.kn_from, ...(pinned ? { pinned: true } : {}), ...(media ? { media } : {}) };
    data.posts.push(post);
    return `Update: ${short(draft.en)}`;
  });
  let message: string;
  try { message = await write(); }
  catch (e) { if (media) await (await mediaStore()).del(mediaUrls(media)).catch(() => {}); throw e; }
  return { post, message };
}

export async function edit(id: string, enIn: string, knIn?: string, knFrom?: string) {
  const draft = await prepare(enIn, knIn, knFrom);
  const message = await change((data) => {
    const p = find(data, id);
    Object.assign(p, { en: draft.en, kn: draft.kn, kn_from: draft.kn_from, edited: nowAt() });
    return `Update ${id} corrected: ${short(draft.en)}`;
  });
  return { id, ...draft, message };
}

export async function remove(id: string) {
  let gone: Media | undefined;
  const message = await change((data) => {
    const p = find(data, id);
    gone = p.media;
    data.posts.splice(data.posts.indexOf(p), 1);
    return `Update ${id} removed`;
  });
  // Its video or photo is deleted too, once the update is gone from the site's file.
  if (gone) await (await mediaStore()).del(mediaUrls(gone)).catch(() => {});
  return { id, message };
}

export async function pin(id: string, pinned: boolean) {
  const message = await change((data) => {
    const p = find(data, id);
    if (pinned) p.pinned = true; else delete p.pinned;
    return `Update ${id} ${pinned ? 'pinned' : 'unpinned'}`;
  });
  return { id, pinned, message };
}

export async function list(n = 10) {
  const { data } = await store().read();
  const posts = checkUpdates(data).posts.slice(-n).reverse();
  return { posts: posts.map((p) => ({ id: p.id, at: p.at, en: p.en, kn: p.kn, ...(p.pinned ? { pinned: true } : {}) })) };
}

// Where the update will show: the live site, or the Vercel preview of another branch (a rehearsal).
const branch = setting('UPDATES_BRANCH', 'main')!;
export const LIVE = setting('UPDATES_LOCAL') ? `the local file ${setting('UPDATES_LOCAL')}`
  : branch === 'main' ? 'https://nellitheertha.in/updates/'
  : `https://nellitheertha-git-${branch.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-aireshbhats-projects.vercel.app/updates/`;

// ---------- the command line ----------
async function main(argv: string[]) {
  const [command, ...rest] = argv;
  const flag = (name: string) => { const i = rest.indexOf(name); if (i < 0) return undefined; const v = rest[i + 1]; rest.splice(i, 2); return v; };
  const has = (name: string) => { const i = rest.indexOf(name); if (i < 0) return false; rest.splice(i, 1); return true; };
  const kn = flag('--kn'), knFrom = flag('--kn-from'), pinned = has('--pin');
  const stillAt = flag('--still-at');
  const media: MediaIn = { video: flag('--video'), videoEn: flag('--video-en'), videoKn: flag('--video-kn'), photo: flag('--photo'), stillAt: stillAt ? Number(stillAt) : undefined };
  switch (command) {
    case 'prepare': return prepare(rest.join(' '), kn);
    case 'publish': return { ...(await publish(rest.join(' '), kn, pinned, knFrom, media)), live: LIVE };
    case 'edit': return { ...(await edit(rest[0], rest.slice(1).join(' '), kn, knFrom)), live: LIVE };
    case 'remove': return remove(rest[0]);
    case 'pin': case 'unpin': return pin(rest[0], command === 'pin');
    case 'list': return list(Number(rest[0]) || 10);
    default: throw new Error('commands: prepare, publish, edit, remove, pin, unpin, list (see the top of scripts/updates-tool.ts)');
  }
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then(
    (out) => console.log(JSON.stringify({ ok: true, ...out })),
    (e) => { console.log(JSON.stringify({ ok: false, error: (e as Error).message })); process.exitCode = 1; },
  );
}
