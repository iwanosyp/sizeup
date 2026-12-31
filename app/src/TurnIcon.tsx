// Pictures of the turns for the directions screen.
import Svg, { Circle, Path } from 'react-native-svg';
import type { Turn } from './nav/route.ts';
import { turnPath } from './nav/turnPath.ts';

export function TurnIcon({ turn, bend, size, color, back }: { turn: Turn; /** At a roundabout, the way out. */ bend?: number; size: number; color: string; /** What it is drawn on. */ back: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48">
      {turn === 'arrive' ? (
        <>
          <Path d="M24 44 C13 30 9 25 9 18 A15 15 0 0 1 39 18 C39 25 35 30 24 44 Z" fill={color} />
          <Circle cx={24} cy={18} r={6} fill={back} />
        </>
      ) : <Path d={turnPath(turn, bend)} fill="none" stroke={color} strokeWidth={turn === 'roundabout' ? 5 : 6} strokeLinecap="round" strokeLinejoin="round" />}
    </Svg>
  );
}
