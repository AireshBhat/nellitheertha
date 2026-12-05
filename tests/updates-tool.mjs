// The update bot's tool (scripts/updates-tool.ts) on a local copy of the file: what it writes, what it refuses,
// and its MCP server. No GitHub and no Sarvam: every update here brings its own Kannada.
// usage: node tests/updates-tool.mjs
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nelli-updates-'));
const file = path.join(tmp, 'updates.json'), mediaDir = path.join(tmp, 'media'), inbox = path.join(tmp, 'inbox');
fs.writeFileSync(file, '{\n "posts": []\n}\n');
fs.mkdirSync(inbox);
// The agent's files may come only from `inbox` (standing in for the Hermes cache).
const env = { ...process.env, UPDATES_LOCAL: file, UPDATES_MEDIA_DIR: mediaDir, UPDATES_MEDIA_FROM: inbox, NODE_NO_WARNINGS: '1', SARVAM_API_KEY: 'unused', GITHUB_TOKEN: '', BLOB_READ_WRITE_TOKEN: '' };
const clip = path.join(root, 'tests/fixtures/media/test-main.mp4'), picture = path.join(root, 'tests/fixtures/media/test-photo.jpg');
const tool = (...args) => {
  try { return JSON.parse(execFileSync('node', ['scripts/updates-tool.ts', ...args], { cwd: root, env, encoding: 'utf8' })); }
  catch (e) { return JSON.parse(e.stdout); }
};
let failed = 0;
const check = (ok, what, got) => { console.log(`${ok ? 'PASS' : 'FAIL'}: ${what}${ok ? '' : `\n      got ${JSON.stringify(got)}`}`); if (!ok) failed++; };
const posts = () => JSON.parse(fs.readFileSync(file, 'utf8')).posts;

const KN = 'ಬ್ರಹ್ಮಕಲಶಾಭಿಷೇಕ ಬೆಳಗ್ಗೆ 10:40ಕ್ಕೆ ಆರಂಭವಾಗುತ್ತದೆ.';
let r = tool('publish', 'The Brahmakalashabhisheka will now begin at 10:40 AM.', '--kn', KN);
check(r.ok && posts().length === 1 && posts()[0].kn === KN && /^\d{8}-\d{4}$/.test(posts()[0].id) && posts()[0].at.endsWith('+05:30'), 'publish writes one update, in Indian time', r);
const id = posts()[0]?.id;
r = tool('publish', 'Second in the same minute.', '--kn', 'ಅದೇ ನಿಮಿಷದಲ್ಲಿ ಎರಡನೆಯದು.');
check(r.ok && posts()[1]?.id === `${id}-2`, 'a second update in the same minute gets its own id', posts().map((p) => p.id));

for (const [args, what] of [
  [['publish', '<b>Prasada</b> at the second counter.', '--kn', 'ಪ್ರಸಾದ'], 'HTML'],
  [['publish', 'Map: http://example.com/map', '--kn', 'ನಕ್ಷೆ: http://example.com/map'], 'a link that is not https'],
  [['publish', 'Two links https://a.in and https://b.in', '--kn', 'ಎರಡು https://a.in https://b.in'], 'two links'],
  [['publish', 'x'.repeat(301), '--kn', 'ಕ'], 'English over 300 characters'],
  [['publish', 'No Kannada in the Kannada.', '--kn', 'Not Kannada'], 'Kannada with no Kannada letters'],
  [['publish', 'Link https://nellitheertha.in/visit/', '--kn', 'ಕೊಂಡಿ ಇಲ್ಲ'], 'a link missing from the Kannada'],
  [['remove', '20991231-0000'], 'an id that does not exist'],
]) {
  const before = fs.readFileSync(file, 'utf8');
  r = tool(...args);
  check(!r.ok && fs.readFileSync(file, 'utf8') === before, `refuses ${what}, and the file is unchanged`, r);
}

r = tool('edit', id, 'The Brahmakalashabhisheka will now begin at 10:45 AM.', '--kn', 'ಬ್ರಹ್ಮಕಲಶಾಭಿಷೇಕ ಬೆಳಗ್ಗೆ 10:45ಕ್ಕೆ ಆರಂಭವಾಗುತ್ತದೆ.');
check(r.ok && posts()[0].en.includes('10:45') && posts()[0].edited, 'edit corrects the words and records when', posts()[0]);
r = tool('pin', id);
check(r.ok && posts()[0].pinned === true, 'pin', posts()[0]);
for (let i = 0; i < 2; i++) tool('publish', `Standing notice ${i + 1}.`, '--kn', `ಸೂಚನೆ ${i + 1}.`, '--pin');
r = tool('publish', 'A fourth pinned notice.', '--kn', 'ನಾಲ್ಕನೆಯ ಸೂಚನೆ.', '--pin');
check(!r.ok && posts().filter((p) => p.pinned).length === 3, 'refuses a fourth pinned update', r);
r = tool('unpin', id);
check(r.ok && !('pinned' in posts()[0]), 'unpin', posts()[0]);
r = tool('list', '2');
check(r.ok && r.posts.length === 2 && r.posts[0].en === 'Standing notice 2.', 'list: the newest first', r);
r = tool('remove', id);
check(r.ok && !posts().some((p) => p.id === id), 'remove', posts().map((p) => p.id));

// A video: two versions and a still in the media store, their sizes recorded; a photo; removing deletes the files.
r = tool('publish', 'A test video.', '--kn', 'ಪರೀಕ್ಷೆಯ ವೀಡಿಯೊ.', '--video', clip);
let m = posts().at(-1)?.media;
check(r.ok && m?.kind === 'video' && m.files.length === 1 && m.seconds === 3 && m.width === 360 && m.height === 640
  && fs.existsSync(path.join(mediaDir, path.basename(m.files[0].main.url))) && fs.existsSync(path.join(mediaDir, path.basename(m.files[0].light.url)))
  && fs.existsSync(path.join(mediaDir, path.basename(m.poster))) && m.files[0].light.bytes < m.files[0].main.bytes, 'publish --video: a main and a light version and a still, with sizes', r.ok ? m : r);
const videoId = posts().at(-1)?.id, videoFiles = m ? [m.poster, m.files[0].main.url, m.files[0].light.url].map((u) => path.join(mediaDir, path.basename(u))) : [];
r = tool('publish', 'A test photo.', '--kn', 'ಪರೀಕ್ಷೆಯ ಚಿತ್ರ.', '--photo', picture);
m = posts().at(-1)?.media;
check(r.ok && m?.kind === 'photo' && m.width === 640 && fs.existsSync(path.join(mediaDir, path.basename(m.src))), 'publish --photo', r.ok ? m : r);
r = tool('publish', 'Not a video.', '--kn', 'ವೀಡಿಯೊ ಅಲ್ಲ.', '--video', path.join(root, 'package.json'));
check(!r.ok && !posts().some((p) => p.en === 'Not a video.'), 'refuses a file that is not a video or a photo', r);
r = tool('remove', videoId);
check(r.ok && videoFiles.length === 3 && videoFiles.every((f) => !fs.existsSync(f)), 'remove deletes the update\'s video files too', videoFiles.filter((f) => fs.existsSync(f)));

// The MCP servers: the read server cannot publish; the publish server can, and refuses what the tool refuses.
async function mcp(mode, calls) {
  const child = spawn('node', ['scripts/updates-mcp.ts', mode], { cwd: root, env });
  let out = '';
  child.stdout.on('data', (d) => { out += d; });
  const msgs = [{ id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '0' } } },
    { method: 'notifications/initialized' }, { id: 2, method: 'tools/list' },
    ...calls.map((c, i) => ({ id: 10 + i, method: 'tools/call', params: c }))];
  for (const m of msgs) child.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\n');
  await new Promise((res) => { const t = setInterval(() => { if (out.trim().split('\n').length >= 2 + calls.length) { clearInterval(t); res(); } }, 50); setTimeout(() => { clearInterval(t); res(); }, 8000); });
  child.kill();
  return Object.fromEntries(out.trim().split('\n').map((l) => JSON.parse(l)).map((m) => [m.id, m.result ?? m.error]));
}
let res = await mcp('read', [{ name: 'publish_update', arguments: { english: 'x', kannada: 'ಕ' } }, { name: 'list_updates', arguments: { count: 1 } }]);
check(res[2].tools.map((t) => t.name).join() === 'prepare_update,list_updates', 'read server: only prepare_update and list_updates', res[2]);
check(res[10].code === -32602, 'read server: publish_update does not exist there', res[10]);
check(JSON.parse(res[11].content[0].text).posts.length === 1, 'read server: list_updates', res[11]);
const n = posts().length;
res = await mcp('publish', [
  { name: 'publish_update', arguments: { english: 'Prasada at the second counter until 3:00 PM.', kannada: 'ಎರಡನೇ ಕೌಂಟರ್‌ನಲ್ಲಿ ಮಧ್ಯಾಹ್ನ 3:00ರವರೆಗೆ ಪ್ರಸಾದ.', kannada_from: 'sarvam-105b' } },
  { name: 'publish_update', arguments: { english: '<script>x</script>', kannada: 'ಕ' } },
]);
check(res[2].tools.map((t) => t.name).join() === 'publish_update,edit_update,remove_update,pin_update', 'publish server: its four tools', res[2]);
check(!res[10].isError && posts().length === n + 1 && posts().at(-1).kn_from === 'sarvam-105b', 'publish server: publishes, recording who wrote the Kannada', res[10]);
check(res[11].isError && posts().length === n + 1, 'publish server: refuses HTML', res[11]);
const inInbox = path.join(inbox, 'video_test.mp4');
fs.copyFileSync(clip, inInbox);
const before = posts().length;
const res2 = await mcp('publish', [
  { name: 'publish_update', arguments: { english: 'From the agent, with a video.', kannada: 'ಏಜೆಂಟ್‌ನಿಂದ ವೀಡಿಯೊ.', media_path: path.join(root, 'tests/fixtures/media/test-main.mp4') } },
  { name: 'publish_update', arguments: { english: 'From the agent, with a video.', kannada: 'ಏಜೆಂಟ್‌ನಿಂದ ವೀಡಿಯೊ.', media_path: inInbox } },
]);
check(res2[10].isError && /not in a folder files may come from/.test(res2[10].content[0].text), 'publish server: a file from outside the Hermes cache is refused', res2[10]);
check(!res2[11].isError && posts().length === before + 1 && posts().at(-1).media?.kind === 'video', 'publish server: a video from the Hermes cache is published', res2[11]);

process.exit(failed ? 1 : 0);
