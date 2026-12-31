// Colours and fonts from docs/style-guide.html (D12). Each colour has one job, the same
// by night and by day: only the background and text colours swap.
export type Mode = 'night' | 'day';
/** The member's choice in Settings: night, day, or whatever the phone is set to. */
export type Look = Mode | 'phone';

const both = {
  /** The one main action in a view, with white text. */
  azure: '#3454D1',
  /** Hydrants, with black text and a black outline. */
  turquoise: '#34D1BF',
  /** The job pin, and warning boxes. Never text. */
  magenta: '#D1345B',
  white: '#FFFFFF',
  black: '#070707',
};
export type Palette = typeof both & {
  page: string;
  ink: string;
  /** Details, sources, unverified outlines. */
  quiet: string;
  rule: string;
};
export const palettes: Record<Mode, Palette> = {
  night: { ...both, page: '#070707', ink: '#EFEFEF', quiet: '#B4B4B4', rule: '#3B3B3B' },
  day: { ...both, page: '#EFEFEF', ink: '#070707', quiet: '#4A4A4A', rule: '#BDBDBD' },
};

/** Night unless day is asked for, by the member or by the phone when they follow it. */
export function modeFor(look: Look, phone: string | null | undefined): Mode {
  return look === 'day' || (look === 'phone' && phone === 'light') ? 'day' : 'night';
}

/** Styles made once for each mode, the first time they are needed. */
export function themed<T>(make: (c: Palette) => T): (mode: Mode) => T {
  const made: Partial<Record<Mode, T>> = {};
  return (mode) => (made[mode] ??= make(palettes[mode]));
}

export const font = {
  /**
   * Headings only, 20 or larger. In the browser the first screen doesn't wait for it (it is 0.8 MB,
   * speed plan step 8, P15): Georgia until it comes.
   */
  heading: typeof document !== 'undefined' ? 'GentiumBookPlus_700Bold, Georgia, serif' : 'GentiumBookPlus_700Bold', // a page: the browser
  regular: 'AtkinsonHyperlegible_400Regular',
  bold: 'AtkinsonHyperlegible_700Bold',
};
