// Which copy of the water data a point was read from, for its source line (F42).
import { useEffect, useState } from 'react';
import { districts } from './basemap.ts';
import type { Point } from './location.ts';
import { holderFor, label } from './packs.ts';
import { installed } from './packStore.ts';

export async function waterFrom(p: Point): Promise<string | null> {
  const h = holderFor(await installed(), districts, p);
  return h ? `From the ${label(h.district)} map, built ${h.built}` : null;
}

export function useWaterFrom(p: Point | null): string | null {
  const [from, setFrom] = useState<{ at: string; said: string | null } | null>(null);
  const at = p ? `${p.lat},${p.lon}` : '';
  useEffect(() => {
    if (!p) return;
    let live = true;
    waterFrom(p).then((said) => { if (live) setFrom({ at, said }); }, () => {});
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at]);
  return from?.at === at ? from.said : null;
}
