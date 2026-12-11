// The timeline: what has happened at Nellitheertha, newest first, each event with the evidence that shows it (the
// temple's own footage, photographs, documents, and where the claim comes from). The events are in
// src/content/timeline.json, edited by hand for now; this file checks them, so a bad entry stops the build.
// Videos are in the media store (Vercel Blob), made by scripts/timeline-media.ts with the updates tool's pipeline.
import { mediaProblems, type Media } from './updates.ts';

export type Evidence =
  | { kind: 'video'; caption: string; media: Media }
  | { kind: 'photo'; src: string; alt: string; caption: string; width: number; height: number }
  | { kind: 'link'; href: string; label: string };
export type Age = 'living' | 'recorded' | 'legend';
export interface TimelineEvent {
  id: string; age: Age; year: string; when: string; title: string; text: string;
  evidence: Evidence[]; source: string; coming?: boolean;
}
export interface Gap { gap: string }
export type Entry = TimelineEvent | Gap;
export const isGap = (e: Entry): e is Gap => 'gap' in e;

export const AGES: { id: Age; title: string; about: string }[] = [
  { id: 'living', title: 'Living memory', about: 'From 2023, with the temple’s own footage and photographs.' },
  { id: 'recorded', title: 'Recorded', about: 'What the records and the place itself tell.' },
  { id: 'legend', title: 'Legend', about: 'As it has been told.' },
];

const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
/** Every problem with the timeline, or none. */
export function timelineProblems(entries: Entry[]): string[] {
  const out: string[] = [], seen = new Set<string>();
  let lastAge = 0;
  for (const e of entries) {
    if (isGap(e)) { if (!e.gap?.trim()) out.push('a gap needs its words'); continue; }
    const at = `event ${e.id || '(no id)'}`;
    if (!ID.test(e.id ?? '')) out.push(`${at}: the id must be lowercase words joined by hyphens`);
    if (seen.has(e.id)) out.push(`${at}: the id is used twice`);
    seen.add(e.id);
    const age = AGES.findIndex((a) => a.id === e.age);
    if (age < 0) out.push(`${at}: age must be living, recorded or legend`);
    if (age < lastAge) out.push(`${at}: the events must run newest first, living, then recorded, then legend`);
    lastAge = Math.max(lastAge, age);
    for (const k of ['when', 'title', 'text', 'source'] as const) if (!e[k]?.trim()) out.push(`${at}: ${k} is empty`);
    for (const x of e.evidence ?? []) {
      if (x.kind === 'video') out.push(...mediaProblems(x.media).map((p) => `${at}: ${p}`));
      else if (x.kind === 'photo') { if (!x.src?.startsWith('/assets/') || !x.alt || !x.width || !x.height) out.push(`${at}: a photo needs a /assets/ file, alt text and its size`); }
      else if (x.kind === 'link') { if (!/^\/[^/]/.test(x.href ?? '') || !x.label) out.push(`${at}: a link must be to a page of this site, with a label`); }
      else out.push(`${at}: evidence must be a video, a photo or a link`);
      if (x.kind !== 'link' && !x.caption?.trim()) out.push(`${at}: every video and photo needs a caption`);
    }
  }
  return out;
}

/** "3 videos · 5 photos · 2 records": what an event has to show, for its closed line. */
export function proofLine(e: TimelineEvent): string {
  const n = (kind: Evidence['kind']) => e.evidence.filter((x) => x.kind === kind).length;
  const parts: string[] = [];
  const add = (count: number, one: string, many: string) => { if (count) parts.push(`${count} ${count === 1 ? one : many}`); };
  add(n('video'), 'video', 'videos');
  add(n('photo'), 'photo', 'photos');
  return parts.join(' · ');
}
