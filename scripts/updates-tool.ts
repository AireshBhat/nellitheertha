// The update bot's tool: the only thing that changes src/content/updates.json, and through it the site's updates.
// The agent in the editors' Telegram group calls it (through scripts/updates-mcp.ts); a person can run it too.
// It refuses what the build would refuse (src/lib/updates.ts), gets the Kannada from Sarvam AI when the editor gives
// none, and commits the one file to GitHub. Vercel then builds the site in about a minute.
//
//   node scripts/updates-tool.ts prepare "<English>" [--kn "<Kannada>"]   check it and get the Kannada; changes nothing
//   node scripts/updates-tool.ts publish "<English>" [--kn "<Kannada>"] [--kn-from "<who wrote it>"] [--pin]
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
// Every answer is one line of JSON: {"ok": true, ...} or {"ok": false, "error": "..."}.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkUpdates, englishProblems, textProblems, type Post, type Updates } from '../src/lib/updates.ts';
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

export async function publish(enIn: string, knIn?: string, pinned = false, knFrom?: string) {
  const draft = await prepare(enIn, knIn, knFrom);
  let post!: Post;
  const message = await change((data) => {
    const at = nowAt(), hourAgo = Date.parse(at) - 3600000;
    if (data.posts.filter((p) => Date.parse(p.at) > hourAgo).length >= PER_HOUR) throw new Error(`${PER_HOUR} updates in the last hour already; wait a little`);
    const base = at.slice(0, 10).replace(/-/g, '') + '-' + at.slice(11, 16).replace(':', '');
    let id = base;
    for (let n = 2; data.posts.some((p) => p.id === id); n++) id = `${base}-${n}`;
    post = { id, at, en: draft.en, kn: draft.kn, kn_from: draft.kn_from, ...(pinned ? { pinned: true } : {}) };
    data.posts.push(post);
    return `Update: ${short(draft.en)}`;
  });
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
  const message = await change((data) => {
    const p = find(data, id);
    data.posts.splice(data.posts.indexOf(p), 1);
    return `Update ${id} removed`;
  });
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
  switch (command) {
    case 'prepare': return prepare(rest.join(' '), kn);
    case 'publish': return { ...(await publish(rest.join(' '), kn, pinned, knFrom)), live: LIVE };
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
