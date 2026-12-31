// The icon for something on the way (D95): the same sign as on the map.
import { Image } from 'react-native';
import { Tile } from './MapIcons.tsx';
import type { BlockKind } from './messages.ts';
import { ROAD_IMAGES } from './RoadMarksLayer.tsx';
import { RowIcon } from './RowIcons.tsx';

export function BlockIcon({ kind, size }: { kind: BlockKind; size: number }) {
  if (kind === 'fire') return size >= 26 ? <Tile g="fire" /> : <RowIcon name="flame" size={size} />;
  if (kind === 'hotspot') return <RowIcon name="flame" size={size} />;
  return <Image source={ROAD_IMAGES[`road-${kind}`]} style={{ width: size, height: size }} accessibilityIgnoresInvertColors />;
}
