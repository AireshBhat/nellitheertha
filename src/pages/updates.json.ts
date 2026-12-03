// /updates.json: the updates as built, for open pages to check for new ones (scripts/updates.ts).
import { loadUpdates } from '../lib/updates-data';

export const GET = () => new Response(JSON.stringify(loadUpdates()), { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
