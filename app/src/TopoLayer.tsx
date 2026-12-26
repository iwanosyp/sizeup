// Topo on a map (D36). Its layers are always there, hidden when it is off: put on later they
// would go over the route and the hydrants. Hidden, nothing is read from the file.
import { Layer } from '@maplibre/maplibre-react-native';
import type { ComponentProps } from 'react';
import { TOPO, topoLayers } from './topo.ts';
import { useLook } from './ui.tsx';

/** style: the map's own, which has no topo when the pack is too old for it. Put it before every other layer. */
export function TopoLayer({ on, style }: { on: boolean; style: object }) {
  const { mode } = useLook();
  if (!(style as { sources?: Record<string, unknown> }).sources?.[TOPO]) return null;
  return topoLayers(mode).map((l) => (
    <Layer key={l.id} {...({ ...l, layout: { ...('layout' in l ? l.layout : {}), visibility: on ? 'visible' : 'none' } } as unknown as ComponentProps<typeof Layer>)} />
  ));
}
