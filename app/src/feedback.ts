// Test group feedback (roadmap N7): a few taps after a job, shared by the member
// through any app they choose. It carries their answers and the app version only:
// no point, address, page text or time of the job.

/** Shown only in test builds, for the test group. */
export const TEST_BUILD = true;
/** Set with app.json's by scripts/whats-new.mjs at each release, never by hand. */
export const VERSION = '0.13.0';

export type Question = { key: string; ask: string; options: string[] };

export const QUESTIONS: Question[] = [
  { key: 'point', ask: 'Was the point on the job?', options: ['Yes', 'Had to move the pin', 'Wrong place', 'No point'] },
  { key: 'go', ask: "Did you use Sizeup's directions?", options: ['Yes', 'Part of the way', 'Another app', 'No'] },
  { key: 'water', ask: 'The nearest hydrant', options: ['Right', 'Not there or not working', 'A nearer one was missing', "Didn't look"] },
  { key: 'card', ask: 'Wind, water and roads on the card', options: ['Helped', "Didn't help", 'Wrong', "Didn't look"] },
  { key: 'speed', ask: 'Did Sizeup slow you down?', options: ['No', 'A little', 'Yes'] },
];

export type Answers = Record<string, string>;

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

export function feedbackText(a: Answers, comment: string): string {
  const lines = [`Sizeup feedback (test group), version ${VERSION}`];
  for (const q of QUESTIONS) lines.push(`${q.ask} ${a[q.key] ?? 'not answered'}`);
  const c = scrub(comment);
  if (c) lines.push(`Comment: ${c}`);
  return lines.join('\n');
}
