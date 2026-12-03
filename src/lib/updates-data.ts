// The updates file, read and checked when the site builds. UPDATES_FILE points the build at another file, as the checks
// in tests/ do (as PROGRAMME_FILE does for the programme).
import fs from 'node:fs';
import { checkUpdates } from './updates';

export const loadUpdates = () => checkUpdates(JSON.parse(fs.readFileSync(process.env.UPDATES_FILE ?? 'src/content/updates.json', 'utf8')));
