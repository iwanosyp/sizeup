// The open deployment's marks on a job's map and on Drop a pin (F39), so a job on a deployment
// still shows Staging, the fire front and the rest. Read only: they are changed on the deployment map.
// With a view and size, crowded tags lose their words and share a tag, as on the deployment map.
import { Marker } from '@maplibre/maplibre-react-native';
import { useMemo } from 'react';
import type { Mark } from './deployment.ts';
import type { Size, View } from './mapView.ts';
import { MarkTag } from './MarkTag.tsx';
import { crowd } from './marks.ts';

export function DeploymentMarks({ marks, now, view, size, chosen = null, onPress }: { marks: Mark[]; now: number; view?: View; size?: Size; chosen?: string | null; onPress?: (m: Mark) => void }) {
  const tags = useMemo(() => (view && size ? new globalThis.Map(crowd(marks, view, size, now).map((t) => [t.id, t])) : null), [marks, view, size, now]);
  if (!marks.length) return null;
  return (
    <>
      {[...marks].sort((a, b) => a.at - b.at).filter((m) => !tags?.get(m.id)?.held).map((m, i) => {
        const held = (tags?.get(m.id)?.under ?? []).flatMap((id) => marks.find((x) => x.id === id) ?? []);
        return (
          <Marker key={m.id} id={`dep-mark-${m.id}`} lngLat={[m.point.lon, m.point.lat]} anchor="bottom" style={{ zIndex: 10 + i }}>
            <MarkTag m={m} now={now} words={tags ? tags.get(m.id)?.words ?? false : true} held={held} chosen={chosen === m.id} onPress={() => onPress?.(m)} />
          </Marker>
        );
      })}
    </>
  );
}
