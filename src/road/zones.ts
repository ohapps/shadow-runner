import { stage, stageEnd, stageIndexAt } from './stages';

/**
 * Terrain zones (Phase 6). The world cycles through themed regions; each
 * changes the ground colours, roadside scenery and how much grip the tyres
 * have. Boundaries are dithered over a short band so they don't look cut.
 */

export interface Zone {
  name: string;
  ground: number;
  groundAlt: number;
  /** Bank colour beside rivers and under bridges. */
  shore: number;
  props: string[];
  medianProps: string[];
  /** 1 = normal grip; lower slides more. */
  grip: number;
}

export const ZONES: Zone[] = [
  {
    name: 'GREENWAY VALLEY',
    ground: 0x1f4a2a,
    groundAlt: 0x1a3f24,
    shore: 0xb39b6b,
    props: ['tree', 'tree', 'tree', 'bush', 'bush', 'rock'],
    medianProps: ['bush', 'bush', 'tree', 'rock'],
    grip: 1,
  },
  {
    name: 'RED MESA',
    ground: 0xb0703f,
    groundAlt: 0xa5683a,
    shore: 0xd2b27a,
    props: ['cactus', 'cactus', 'red-rock', 'red-rock', 'tumbleweed'],
    medianProps: ['cactus', 'tumbleweed', 'red-rock'],
    grip: 0.9,
  },
  {
    name: 'FROSTLINE PASS',
    ground: 0xdfe7ef,
    groundAlt: 0xd3dde8,
    shore: 0xaebdcc,
    props: ['pine', 'pine', 'pine', 'snow-rock', 'snowdrift'],
    medianProps: ['pine', 'snowdrift', 'snow-rock'],
    grip: 0.6,
  },
  {
    name: 'IRON HARBOR',
    ground: 0x5a5e64,
    groundAlt: 0x52565c,
    shore: 0x7a7e84,
    props: ['container-red', 'container-blue', 'container-green', 'crate', 'crate', 'drum', 'bollard', 'floodlight'],
    medianProps: ['bollard', 'crate', 'drum'],
    grip: 1,
  },
];

/** Width of the dithered band where one zone turns into the next. */
const BLEND = 360;

export function zoneIndexAt(w: number): number {
  return stage(stageIndexAt(w)).zone % ZONES.length;
}

export function zoneAt(w: number): Zone {
  return ZONES[zoneIndexAt(w)];
}

/**
 * Zone to draw at `w` for a strip with pseudo-random value `rand` (0..1):
 * inside the blend band before a boundary, strips increasingly pick the next zone.
 */
export function zoneForStrip(w: number, rand: number): Zone {
  // Each stage is one zone, so zones change at finish lines.
  const toNext = stageEnd(stageIndexAt(Math.max(0, w))) - w;
  if (toNext < BLEND && rand > toNext / BLEND) return zoneAt(w + BLEND);
  return zoneAt(w);
}
