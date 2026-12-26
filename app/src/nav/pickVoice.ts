// Which of the phone's voices reads out the turns. Pure.
export type Voice = { identifier: string; language: string };

/** An Australian voice on the phone, else any English one, else null for the phone's own choice. */
export function pickVoice(all: Voice[]): Voice | null {
  const here = all.filter((v) => !/network/i.test(v.identifier)), lang = (v: Voice) => v.language.replace('_', '-').toLowerCase();
  return here.find((v) => lang(v) === 'en-au') ?? here.find((v) => lang(v) === 'en-gb') ?? here.find((v) => lang(v).startsWith('en')) ?? null;
}
