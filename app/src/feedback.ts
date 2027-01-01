// Test group feedback (roadmap N7, B21, D124): opens after a job is finished in test builds,
// fills in an email to support@sizeup.au, and only includes a job summary if the member ticks
// the box and reviews the exact lines first. Pager text is never included (G5).

/** Shown only in test builds, for the test group. */
export const TEST_BUILD = true;
/** Set with app.json's by scripts/whats-new.mjs at each release, never by hand. */
export const VERSION = '0.14.0';
export const FEEDBACK_EMAIL = 'support@sizeup.au';

export type Question = { key: string; ask: string; options: string[] };

export const QUESTIONS: Question[] = [
  { key: 'point', ask: 'Was the pin in the right spot?', options: ['Yes', 'Had to move the pin', 'Wrong spot', 'No pin'] },
  { key: 'go', ask: "Did you use Sizeup's directions?", options: ['Yes', 'Part of the way', 'Another app', 'No'] },
  { key: 'route', ask: 'How were the directions and timing?', options: ['Good', 'Odd route', 'Timing was off', "Didn't use"] },
  { key: 'water', ask: 'The nearest hydrant', options: ['Right', 'Not there or not working', 'A nearer one was missing', "Didn't look"] },
  { key: 'card', ask: 'Wind, water and roads on the Job page', options: ['Helped', "Didn't help", 'Something was wrong', "Didn't look"] },
  { key: 'speed', ask: 'Did Sizeup slow you down?', options: ['No', 'A little', 'Yes'] },
];

export type Answers = Record<string, string>;

/** Coarse summary of the finished job, only added if the member ticks the box. Never holds pager text or exact coordinates. */
export type JobSummary = {
  way: string;
  area?: string;
  fromArea?: string;
  routeMetres?: number;
  routeSeconds?: number;
  hydrants?: number;
  openSeconds?: number;
};

/** Strip anything that looks like it came from a page or a location, in case it was typed in. */
export function scrub(comment: string): string {
  return comment
    .replace(/-?\d{1,3}\.\d{3,}/g, '[number]')          // coordinates
    .replace(/\b(?:\+?61|0)[2-478](?:[ -]?\d){8}\b/g, '[phone]') // Australian phone numbers
    .replace(/\b[A-Z]{1,2}\d{6,}\b/gi, '[number]')      // job and event numbers
    .replace(/\b\d+[A-Z]?\s+[A-Z][a-z]+\s+(?:St|Rd|Ave?|Dr|Ct|Ln|Hwy|Pde|Cres|Pl|Street|Road|Avenue|Drive|Court|Lane|Highway|Parade|Crescent|Place)\b/gi, '[address]')
    .trim()
    .slice(0, 600);
}

const kmOrM = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m / 10) * 10} m`);
const mins = (s: number) => (s < 60 ? 'under 1 min' : `${Math.round(s / 60)} min`);

/** Exact lines added when the member ticks "Include route and job summary". */
export function summaryLines(s: JobSummary): string[] {
  const out = [`How it opened: ${s.way}`];
  if (s.area) out.push(`Area: ${s.area}${s.fromArea ? ` (from ${s.fromArea})` : ''}`);
  else if (s.fromArea) out.push(`Started near: ${s.fromArea}`);
  if (s.routeMetres != null && s.routeSeconds != null) out.push(`Route: ${kmOrM(s.routeMetres)}, about ${mins(s.routeSeconds)}`);
  if (s.hydrants != null) out.push(`Hydrants found: ${s.hydrants}`);
  if (s.openSeconds != null) out.push(`Job open: ${mins(s.openSeconds)}`);
  return out;
}

export function feedbackText(a: Answers, comment: string, summary?: JobSummary | null): string {
  const lines = [`Sizeup feedback (test group), version ${VERSION}`];
  for (const q of QUESTIONS) lines.push(`${q.ask} ${a[q.key] ?? 'not answered'}`);
  const c = scrub(comment);
  if (c) lines.push(`Comment: ${c}`);
  if (summary) {
    lines.push('', 'Job summary (optional):', ...summaryLines(summary));
  }
  return lines.join('\n');
}

export function feedbackMailUrl(body: string): string {
  return `mailto:${FEEDBACK_EMAIL}?subject=${encodeURIComponent(`Sizeup feedback (${VERSION})`)}&body=${encodeURIComponent(body)}`;
}
