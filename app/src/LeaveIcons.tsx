// Small line icons for what leaves the phone (F14), on a 24 by 24 grid, drawn in the text colour.
import Svg, { Path } from 'react-native-svg';
import type { LeaveIcon } from './safety.ts';
import { useLook } from './ui.tsx';

const D: Record<LeaveIcon, string> = {
  info: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M12 10.5V16.5 M12 7.4v.1',
  bell: 'M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15z M10 20.5h4',
  route: 'M6 19.5a1.8 1.8 0 1 0 0-3.6 1.8 1.8 0 0 0 0 3.6z M18 8.1a1.8 1.8 0 1 0 0-3.6 1.8 1.8 0 0 0 0 3.6z M7.8 17.7h7.2a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h7.2',
  type: 'M3 6h18v12H3z M6.5 9.5h1 M10 9.5h1 M13.5 9.5h1 M17 9.5h1 M6.5 13h1 M17 13h1 M10 14.5h4',
  here: 'M12 21s-6.5-6.2-6.5-11a6.5 6.5 0 0 1 13 0c0 4.8-6.5 11-6.5 11z M12 7.6a2.4 2.4 0 1 0 0 4.8 2.4 2.4 0 0 0 0-4.8z',
  search: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13z M15.3 15.3 20.5 20.5',
  link: 'M10 14l4-4 M8.5 11.5l-2 2a3.2 3.2 0 0 0 4.5 4.5l2-2 M15.5 12.5l2-2a3.2 3.2 0 0 0-4.5-4.5l-2 2',
  weather: 'M7 18h10a4 4 0 0 0 .4-8 5.5 5.5 0 0 0-10.6 1.4A3.3 3.3 0 0 0 7 18z',
  download: 'M12 4v11 M7.5 10.5 12 15l4.5-4.5 M5 19.5h14',
  fire: 'M12.4 3c.6 3.4 5.6 5.3 5.6 11a6 6 0 0 1-12 0c0-2.7 1.5-4.6 2.8-6.2.2 1.9 1 3.1 2.2 3.4-.5-3.4.2-5.8 1.4-8.2z',
  satellite: 'M9 9l6 6 M10.5 7.5l3-3 3 3-3 3z M7.5 10.5l-3 3 3 3 3-3z M16 16a3 3 0 0 0 3-3 M17 20a6 6 0 0 0 3-3',
  share: 'M17 4.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z M7 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z M17 14.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z M9.2 10.8l5.6-3 M9.2 13.2l5.6 3',
  flag: 'M6 21V4 M6 4.5h11l-2.5 4 2.5 4H6',
  gear: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z M12 3v2.5 M12 18.5V21 M3 12h2.5 M18.5 12H21 M5.6 5.6l1.8 1.8 M16.6 16.6l1.8 1.8 M5.6 18.4l1.8-1.8 M16.6 7.4l1.8-1.8',
  browser: 'M3.5 5h17v14h-17z M3.5 9h17 M6.5 7h.1 M9 7h.1',
};

export function LeaveIconView({ name, size = 26 }: { name: LeaveIcon; size?: number }) {
  const { c } = useLook();
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessible={false}>
      <Path d={D[name]} fill="none" stroke={c.ink} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}
