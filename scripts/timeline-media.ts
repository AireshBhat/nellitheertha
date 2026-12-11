// Encodes the timeline's videos with the updates tool's pipeline (540p, 360p and a still) and uploads them to the
// media store (Vercel Blob). Prints one JSON line per video, to paste into src/content/timeline.json.
// usage: node scripts/timeline-media.ts <name>=<file>[@<still seconds>] ...
import { makeMedia } from './updates-tool.ts';

for (const arg of process.argv.slice(2)) {
  const [, name, file, at] = arg.match(/^([^=]+)=([^@]+)(?:@([\d.]+))?$/) ?? [];
  if (!name) throw new Error(`not name=file[@seconds]: ${arg}`);
  const media = await makeMedia({ video: file, stillAt: at ? Number(at) : undefined });
  console.log(JSON.stringify({ name, media }));
}
