// The update bot's tool (scripts/updates-tool.ts) as an MCP server, for the agent in the editors' Telegram group.
// It runs as two servers so the agent's settings can treat them differently:
//   node scripts/updates-mcp.ts read      prepare_update, list_updates: they change nothing
//   node scripts/updates-mcp.ts publish   publish_update, edit_update, remove_update, pin_update: they change the site.
//                                         Set this one to ask a person before every call; the request shows the exact
//                                         English and Kannada, so what is approved is what goes live.
// MCP over stdio: one JSON-RPC message per line. Nothing but messages is written to stdout.
import { createInterface } from 'node:readline';
import { LIVE, edit, list, pin, prepare, publish, remove } from './updates-tool.ts';

const mode = process.argv[2];
if (mode !== 'read' && mode !== 'publish') { console.error('usage: node scripts/updates-mcp.ts read|publish'); process.exit(2); }

const text = { type: 'string' } as const;
// Who wrote the Kannada, as prepare_update reported it (kn_from), for the Kannada reader who checks the machine's work.
const from = { type: 'string', enum: ['editor', 'sarvam-105b', 'sarvam-translate:v1'], description: 'kn_from, as prepare_update returned it' };
interface Tool { description: string; properties: Record<string, object>; required: string[]; run(a: Record<string, unknown>): Promise<object> }
const TOOLS: Record<string, Tool> = mode === 'read' ? {
  prepare_update: {
    description: 'Check a short update for the Nellitheertha website and get its Kannada. Changes nothing. Show the editor the English and the Kannada it returns, exactly, before publishing. Give "kannada" only if the editor wrote the Kannada themselves.',
    properties: { english: { ...text, description: 'The update in plain English, one to three short sentences, at most 300 characters. No HTML.' }, kannada: { ...text, description: 'Only if the editor wrote it.' } },
    required: ['english'],
    run: (a) => prepare(String(a.english), a.kannada ? String(a.kannada) : undefined),
  },
  list_updates: {
    description: 'The newest updates on the website, newest first, with their ids (needed to edit, remove, pin or unpin one).',
    properties: { count: { type: 'integer', minimum: 1, maximum: 50 } },
    required: [],
    run: (a) => list(Number(a.count) || 10),
  },
} : {
  publish_update: {
    description: 'Publish an update on nellitheertha.in (live in about a minute). Pass exactly the English and Kannada that prepare_update returned and the editor saw.',
    properties: {
      english: text, kannada: text, kannada_from: from,
      pin: { type: 'boolean', description: 'Keep it on the home page until unpinned (standing notices such as parking).' },
      media_path: { ...text, description: 'The video or photo the editor attached, as the saved path Telegram gave you (in the Hermes cache). The English and Kannada are then its caption: what is in it, with every date and time.' },
      still_at: { type: 'number', description: 'Optional: the second of the video to show as its still (default: a third of the way in).' },
    },
    required: ['english', 'kannada'],
    run: async (a) => ({
      ...(await publish(String(a.english), String(a.kannada), a.pin === true, a.kannada_from ? String(a.kannada_from) : undefined,
        { video: a.media_path ? String(a.media_path) : undefined, stillAt: typeof a.still_at === 'number' ? a.still_at : undefined }, true)),
      live: LIVE,
    }),
  },
  edit_update: {
    description: 'Correct the words of an update already published. Run prepare_update on the new English first and pass its English and Kannada.',
    properties: { id: text, english: text, kannada: text, kannada_from: from },
    required: ['id', 'english', 'kannada'],
    run: async (a) => ({ ...(await edit(String(a.id), String(a.english), String(a.kannada), a.kannada_from ? String(a.kannada_from) : undefined)), live: LIVE }),
  },
  remove_update: {
    description: 'Take an update off the website.',
    properties: { id: text },
    required: ['id'],
    run: (a) => remove(String(a.id)),
  },
  pin_update: {
    description: 'Keep an update on the home page (pinned: true) or let it go (pinned: false). Three at most are pinned.',
    properties: { id: text, pinned: { type: 'boolean' } },
    required: ['id', 'pinned'],
    run: (a) => pin(String(a.id), a.pinned === true),
  },
};

const VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];
const send = (msg: object) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...msg }) + '\n');

async function handle(m: { id?: number | string; method?: string; params?: Record<string, unknown> }) {
  const reply = (result: object) => m.id !== undefined && send({ id: m.id, result });
  const fail = (code: number, message: string) => m.id !== undefined && send({ id: m.id, error: { code, message } });
  switch (m.method) {
    case 'initialize': {
      const asked = String(m.params?.protocolVersion ?? '');
      return reply({ protocolVersion: VERSIONS.includes(asked) ? asked : VERSIONS[0], capabilities: { tools: {} }, serverInfo: { name: `nellitheertha-updates-${mode}`, version: '1.0.0' } });
    }
    case 'ping': return reply({});
    case 'tools/list':
      return reply({ tools: Object.entries(TOOLS).map(([name, t]) => ({ name, description: t.description, inputSchema: { type: 'object', properties: t.properties, required: t.required, additionalProperties: false } })) });
    case 'tools/call': {
      const tool = TOOLS[String(m.params?.name)];
      if (!tool) return fail(-32602, `no tool ${m.params?.name}`);
      const args = (m.params?.arguments ?? {}) as Record<string, unknown>;
      const missing = tool.required.filter((k) => args[k] === undefined || args[k] === '');
      if (missing.length) return reply({ content: [{ type: 'text', text: JSON.stringify({ ok: false, error: `missing: ${missing.join(', ')}` }) }], isError: true });
      try { return reply({ content: [{ type: 'text', text: JSON.stringify({ ok: true, ...(await tool.run(args)) }) }] }); }
      catch (e) { return reply({ content: [{ type: 'text', text: JSON.stringify({ ok: false, error: (e as Error).message }) }], isError: true }); }
    }
    default:
      if (m.method?.startsWith('notifications/')) return; // initialized, cancelled: nothing to answer
      return fail(-32601, `method not found: ${m.method}`);
  }
}

createInterface({ input: process.stdin }).on('line', (line) => {
  if (!line.trim()) return;
  let m;
  try { m = JSON.parse(line); } catch { return send({ id: null, error: { code: -32700, message: 'parse error' } }); }
  handle(m).catch((e) => console.error(e));
});
