// The app icon's mark (assets/icon.svg) on its own dark square, for the address screen's top
// beside the name (D24). Drawn, not a picture, so it stays sharp at any size.
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';

export function SizeupMark({ size = 44 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 1024 1024" accessibilityElementsHidden importantForAccessibility="no">
      <Rect width={1024} height={1024} rx={220} fill="#070707" />
      <G transform="translate(-102.4 -102.4) scale(1.2)">
        <Circle cx={512} cy={512} r={268} fill="none" stroke="#efefef" strokeWidth={48} />
        {/* The gap in the ring round the hydrant, then the pin with its dot, then the hydrant. */}
        <Circle cx={701.5} cy={322.5} r={114} fill="#070707" />
        <Path fill="#d1345b" d="M512 672 413 573A140 140 0 1 1 611 573Z" />
        <Circle cx={512} cy={474} r={52} fill="#efefef" />
        <Circle cx={701.5} cy={322.5} r={82} fill="#34d1bf" />
      </G>
    </Svg>
  );
}
