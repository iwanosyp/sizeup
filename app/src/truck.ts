// The member's truck, for keeping off bridges too light and structures too low for it
// (docs/truck-routing.md, D18). Pure.

export type TruckKind = 'light' | 'medium' | 'heavy' | 'pumper';
/** Laden weight in tonnes and height in metres, as the member set them. */
export type Truck = { kind: TruckKind; tonnes: number; metres: number };

/** Typical figures, for the member to check against the compliance plate. Estimates. */
export const TRUCKS: Record<TruckKind, { name: string; tonnes: number; metres: number }> = {
  light: { name: 'Light tanker', tonnes: 8, metres: 3.0 },
  medium: { name: 'Medium tanker', tonnes: 11, metres: 3.2 },
  heavy: { name: 'Heavy tanker', tonnes: 15, metres: 3.4 },
  pumper: { name: 'Pumper', tonnes: 16, metres: 3.3 },
};
export const KINDS = Object.keys(TRUCKS) as TruckKind[];
export const typical = (kind: TruckKind): Truck => ({ kind, tonnes: TRUCKS[kind].tonnes, metres: TRUCKS[kind].metres });

/** A height limit this close above the truck is still too low to go under. */
export const SPARE_M = 0.2;

/** Why the truck can't use a limit, or null when it can (or no truck is set). */
export function tooMuch(t: Truck | null | undefined, load: number | null, height: number | null): string | null {
  if (!t) return null;
  if (load && load < t.tonnes) return `Too heavy for it (truck ${t.tonnes} t)`;
  if (height && height < t.metres + SPARE_M) return `Too low for it (truck ${t.metres} m)`;
  return null;
}

/** A setting read from storage, or typed in: only sensible numbers, else null. */
export function checkTruck(x: unknown): Truck | null {
  const t = x as Truck | null;
  if (!t || !(t.kind in TRUCKS)) return null;
  const ok = (n: unknown, lo: number, hi: number) => typeof n === 'number' && n >= lo && n <= hi;
  return { kind: t.kind, tonnes: ok(t.tonnes, 1, 60) ? t.tonnes : TRUCKS[t.kind].tonnes, metres: ok(t.metres, 1.5, 5) ? t.metres : TRUCKS[t.kind].metres };
}
