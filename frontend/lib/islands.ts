import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { outlines, familiarityColors, landmasses, regions, type Landmass, type Point, type Region } from './world.ts';
import { coastDistance, isInOutline, landScale, orientation } from './terrain.ts';

// Close-up "diorama" islands that a region opens into. Pure data and geometry so it can be tested without a renderer.
// Island space: Point [x, y] sits at (x, height, y); water level is y = 0.

export type PropKind = 'house' | 'stall' | 'garden' | 'mailbox' | 'dock' | 'boat' | 'bench' | 'lighthouse' | 'windmill' | 'stairs' | 'flag' | 'observatory' | 'workshop' | 'tent' | 'archive' | 'beacon';
export interface Tier { outline: Point[]; top: number; grass: string }
export interface Prop { kind: PropKind; at: Point; rotation: number; scale?: number; href?: string; length?: number; to?: Point }
export interface Tree { at: Point; kind: 'round' | 'pine'; size: number; tone: number }
export interface Rock { at: Point; size: number; y: number }
/** Time of day, light and palette: what gives each island its feeling. */
export interface Mood {
  concept: string;
  sky: [string, string, string]; fog: string; fogRange: [number, number]; ink: string;
  key: { color: string; intensity: number; position: [number, number, number] };
  hemisphere: [string, string, number];
  water: string; shallow: string; foam: string; rocks: string[];
  round: string[]; pine: string[]; trunk: string;
  roof: string; plaster: string; glow: string;
}
export interface IslandDesign {
  id: string; mood: Mood; tiers: Tier[]; beach: Point[] | null;
  props: Prop[]; trees: Tree[]; rocks: Rock[]; stones: Point[];
}

export const sand = '#F1DCC8';

const moods: Record<string, Mood> = {
  // Sunday golden hour, dinner on the stove.
  living: {
    concept: 'Golden hour, dinner on the stove.',
    sky: ['#7E9CC0', '#EBB9A2', '#F6CBA2'], fog: '#F6CBA2', fogRange: [10, 21], ink: '#1E2421',
    key: { color: '#FFD29D', intensity: 3.1, position: [-9, 4.2, 4] }, hemisphere: ['#9CC4E4', '#8F6B4E', 1.05],
    water: '#7DB5AC', shallow: '#A9D3C2', foam: '#FFF4E4', rocks: ['#BBA894', '#AD9A86', '#C7B6A2'],
    round: ['#9CB65A', '#88A84E', '#B1C66F'], pine: ['#4E7F5E', '#5A8A66', '#46735A'], trunk: '#8A5E45',
    roof: '#D96B43', plaster: '#EADCC4', glow: '#FFB85C',
  },
  // Blue-hour dusk: the climb finally pays off.
  growth: {
    concept: 'Blue hour, the climb pays off.',
    sky: ['#1C2A4C', '#4B5A84', '#C98B80'], fog: '#C98B80', fogRange: [10, 21], ink: '#F3EBE2',
    key: { color: '#B7CBE8', intensity: 1.9, position: [7, 5, -5] }, hemisphere: ['#6A86B5', '#2B3548', 1.25],
    water: '#3D6A82', shallow: '#5C8C9C', foam: '#DCE8F0', rocks: ['#8D949E', '#7F8792', '#9AA0A8'],
    round: ['#6F8F63', '#62825A', '#7C9B6C'], pine: ['#2F5D50', '#376856', '#28524A'], trunk: '#6B4E3E',
    roof: '#E06A4B', plaster: '#E9E2D8', glow: '#FFBE55',
  },
  // A clear night: the dome is open and the stars are out.
  research: {
    concept: 'Clear night, the dome open to the stars.',
    sky: ['#0E1630', '#1F3157', '#3F5680'], fog: '#3F5680', fogRange: [10, 21], ink: '#EEF1F7',
    key: { color: '#B9C9F0', intensity: 1.6, position: [-6, 6, -4] }, hemisphere: ['#5C77A8', '#1E2638', 1.2],
    water: '#2E4E6E', shallow: '#4C7391', foam: '#D8E4F2', rocks: ['#8A93A3', '#7C8596', '#99A1AE'],
    round: ['#5E7F68', '#557560', '#6A8C72'], pine: ['#2E5249', '#365C51', '#284840'], trunk: '#5E4637',
    roof: '#7A8FB8', plaster: '#E6E2DA', glow: '#FFD27D',
  },
  // Bright morning, the workshop door already open.
  workbench: {
    concept: 'Bright morning, the workshop door open.',
    sky: ['#7FA9D1', '#CFE0EA', '#F3E7D3'], fog: '#F3E7D3', fogRange: [10, 21], ink: '#20262A',
    key: { color: '#FFF0D6', intensity: 2.9, position: [-8, 6, 5] }, hemisphere: ['#B4D2EC', '#8C7560', 1.1],
    water: '#79B4C2', shallow: '#A8D6D6', foam: '#FFFFFF', rocks: ['#B7AFA4', '#A59D92', '#C4BCB1'],
    round: ['#8DB35A', '#7AA34E', '#A2C26A'], pine: ['#4E7F5E', '#5A8A66', '#46735A'], trunk: '#8A5E45',
    roof: '#4F7A8C', plaster: '#EFE6D8', glow: '#FFC870',
  },
  // Late afternoon on the long way round; the campfire is laid for evening.
  hobby: {
    concept: 'Late afternoon, a campfire laid for evening.',
    sky: ['#5E95C0', '#B9D6D2', '#EFE0BC'], fog: '#EFE0BC', fogRange: [10, 21], ink: '#1F2622',
    key: { color: '#FFDDB0', intensity: 2.7, position: [8, 4, 5] }, hemisphere: ['#A6CDE0', '#7E6A52', 1.05],
    water: '#5FA6A6', shallow: '#93CFC0', foam: '#FFF8EA', rocks: ['#B2A28E', '#A0907C', '#C2B39F'],
    round: ['#93B35A', '#82A44F', '#A8C46C'], pine: ['#3F6E52', '#4A7A5C', '#365F48'], trunk: '#7A5440',
    roof: '#E07A4F', plaster: '#EADCC4', glow: '#FFB45A',
  },
  // A quiet overcast afternoon, a good day for reading.
  archive: {
    concept: 'Quiet overcast afternoon, a good day to read.',
    sky: ['#8A8CA6', '#C7C2CE', '#E6DFDC'], fog: '#E6DFDC', fogRange: [10, 21], ink: '#24242C',
    key: { color: '#F2ECE6', intensity: 1.9, position: [-6, 7, 6] }, hemisphere: ['#C9CCDD', '#7F7A78', 1.35],
    water: '#8AA6AE', shallow: '#B4CACB', foam: '#F4F2EE', rocks: ['#B9B3AC', '#A9A39C', '#C8C2BB'],
    round: ['#93A883', '#86997A', '#A2B592'], pine: ['#5A7564', '#64806E', '#4F6A5A'], trunk: '#76604F',
    roof: '#8E6F86', plaster: '#EEE8DF', glow: '#FFD9A0',
  },
  // Polar twilight under a green aurora.
  exploration: {
    concept: 'Polar twilight under a green aurora.',
    sky: ['#0F1E36', '#245466', '#9ACBC4'], fog: '#9ACBC4', fogRange: [10, 21], ink: '#14262C',
    key: { color: '#D6ECF2', intensity: 1.8, position: [-5, 5, -6] }, hemisphere: ['#8FC3D6', '#2B4152', 1.3],
    water: '#2F5F72', shallow: '#5E95A0', foam: '#F2FAFC', rocks: ['#DCE7E5', '#EAF1EF', '#C9D6D6'],
    round: ['#6F8F63', '#62825A', '#7C9B6C'], pine: ['#2F5D50', '#376856', '#28524A'], trunk: '#6B4E3E',
    roof: '#9DB8C0', plaster: '#FBF5F2', glow: '#FFD27D',
  },
  // First light: ideas still half asleep.
  spark: {
    concept: 'First light, ideas still half asleep.',
    sky: ['#3A3563', '#B27A9C', '#F3C4A6'], fog: '#F3C4A6', fogRange: [10, 21], ink: '#2A2030',
    key: { color: '#FFD3B5', intensity: 2.4, position: [7, 3, 6] }, hemisphere: ['#C9A6C8', '#6B5466', 1.1],
    water: '#7E8FB0', shallow: '#B3B4CC', foam: '#FFF1EA', rocks: ['#B9A4A6', '#A89396', '#C7B4B5'],
    round: ['#A3B56A', '#93A85E', '#B6C47C'], pine: ['#5A7A64', '#668670', '#4E6C58'], trunk: '#7A5A4C',
    roof: '#E0857A', plaster: '#F1E4DA', glow: '#FFC07A',
  },
};

export function random(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Counter-clockwise copy (positive signed area), so caps face up and cliffs face out. */
export function counterClockwise(points: Point[]): Point[] {
  const area = points.reduce((sum, [x, y], i) => { const [nx, ny] = points[(i + 1) % points.length]; return sum + x * ny - nx * y; }, 0);
  return area >= 0 ? points : [...points].reverse();
}

/** Chaikin corner cutting: rounds authored outlines into soft coasts. */
export function smooth(points: Point[], iterations = 2): Point[] {
  let current = points;
  for (let n = 0; n < iterations; n++) current = current.flatMap((p, i) => {
    const q = current[(i + 1) % current.length];
    return [[p[0] * .75 + q[0] * .25, p[1] * .75 + q[1] * .25], [p[0] * .25 + q[0] * .75, p[1] * .25 + q[1] * .75]] as Point[];
  });
  return current;
}

export function place(points: Point[], scale: number | [number, number], [ox, oy]: Point = [0, 0], rotation = 0): Point[] {
  const [sx, sy] = typeof scale === 'number' ? [scale, scale] : scale;
  const c = Math.cos(rotation), s = Math.sin(rotation);
  return points.map(([x, y]) => [(x * c - y * s) * sx + ox, (x * s + y * c) * sy + oy]);
}

/** Small radial wobble so stacked tiers never look like scaled copies. */
export function wobble(points: Point[], amount: number, rand: () => number): Point[] {
  const cx = points.reduce((s, p) => s + p[0], 0) / points.length, cy = points.reduce((s, p) => s + p[1], 0) / points.length;
  return points.map(([x, y]) => { const k = 1 + (rand() - .5) * amount; return [cx + (x - cx) * k, cy + (y - cy) * k]; });
}

export function heightAt(design: IslandDesign, point: Point) {
  let height = design.beach && isInOutline(point, design.beach) ? .06 : 0;
  for (const tier of design.tiers) if (isInOutline(point, tier.outline)) height = Math.max(height, tier.top);
  return height;
}

/** The tier a point stands on, or -1 for beach/water. */
export function tierAt(design: IslandDesign, point: Point) {
  let found = -1;
  design.tiers.forEach((tier, i) => { if (isInOutline(point, tier.outline) && (found < 0 || tier.top > design.tiers[found].top)) found = i; });
  return found;
}

function scatter(outline: Point[], count: number, spacing: number, margin: number, rand: () => number, taken: { at: Point; r: number }[]): Point[] {
  const xs = outline.map(p => p[0]), ys = outline.map(p => p[1]);
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const found: Point[] = [];
  for (let attempt = 0; attempt < count * 60 && found.length < count; attempt++) {
    const p: Point = [minX + rand() * (maxX - minX), minY + rand() * (maxY - minY)];
    if (!isInOutline(p, outline) || coastDistance(p, outline) < margin) continue;
    if (taken.some(t => Math.hypot(t.at[0] - p[0], t.at[1] - p[1]) < t.r)) continue;
    if (found.some(q => Math.hypot(q[0] - p[0], q[1] - p[1]) < spacing)) continue;
    found.push(p);
  }
  return found;
}

/** Keeps a point away from the foot of every cliff that rises next to it. */
function clearOfCliffs(tiers: Tier[], p: Point, gap: number) {
  return tiers.every(t => isInOutline(p, t.outline) || coastDistance(p, t.outline) > gap);
}

// Outward unit normal at vertex i of a counter-clockwise outline.
function outward(outline: Point[], i: number): Point {
  const a = outline[(i + outline.length - 1) % outline.length], b = outline[(i + 1) % outline.length];
  const nx = b[1] - a[1], ny = a[0] - b[0], len = Math.hypot(nx, ny) || 1;
  return [nx / len, ny / len];
}
const nearest = (outline: Point[], anchor: Point) => outline.reduce((best, p, k) => Math.hypot(p[0] - anchor[0], p[1] - anchor[1]) < Math.hypot(outline[best][0] - anchor[0], outline[best][1] - anchor[1]) ? k : best, 0);
/** Rotation about Y that turns a prop's local +Z towards (dx, dy) in island space. */
export const facing = ([dx, dy]: Point) => Math.atan2(dx, dy);

/**
 * A flight of stairs from `lower` up across the edge of `upper`, at the edge point nearest `anchor`
 * whose foot still stands well inside the lower tier.
 */
export function stairsAcross(lower: Point[], upper: Point[], anchor: Point, run = .6): Prop {
  const candidates = upper.map((edge, i) => {
    const out = outward(upper, i);
    const at: Point = [edge[0] + out[0] * run, edge[1] + out[1] * run];
    return { at, to: [edge[0] - out[0] * .18, edge[1] - out[1] * .18] as Point, out, score: Math.hypot(edge[0] - anchor[0], edge[1] - anchor[1]) };
  }).filter(c => isInOutline(c.at, lower) && coastDistance(c.at, lower) > .15 && !isInOutline(c.at, upper));
  if (!candidates.length) throw new Error('No room for stairs between these tiers');
  const best = candidates.reduce((x, y) => y.score < x.score ? y : x);
  return { kind: 'stairs', at: best.at, to: best.to, rotation: facing([-best.out[0], -best.out[1]]) };
}

/** A dock reaching out to sea from the coast point nearest `anchor`. */
export function dockAt(coast: Point[], anchor: Point, length: number): Prop {
  const i = nearest(coast, anchor), out = outward(coast, i), edge = coast[i];
  return { kind: 'dock', at: [edge[0] - out[0] * .25, edge[1] - out[1] * .25], rotation: facing(out), length };
}

function coastRocks(outline: Point[], count: number, rand: () => number, spread = .25): Rock[] {
  return Array.from({ length: count }, (_, i) => {
    const base = outline[Math.floor((i + rand() * .8) / count * outline.length) % outline.length];
    const next = outline[(outline.indexOf(base) + 1) % outline.length];
    const nx = next[1] - base[1], ny = base[0] - next[0], len = Math.hypot(nx, ny) || 1;
    const out = (rand() * .9 - .15) * spread;
    return { at: [base[0] + nx / len * out, base[1] + ny / len * out] as Point, size: .12 + rand() * .26, y: -.05 + rand() * .08 };
  });
}

function living(): IslandDesign {
  const rand = random(7);
  const base = counterClockwise(wobble(smooth(place(outlines.bean, [3.5, 3.0], [0, 0], .2), 3), .05, rand));
  const tiers: Tier[] = [
    { outline: base, top: .32, grass: '#A8BE63' },
    { outline: counterClockwise(smooth(place(outlines.bean, [1.25, .95], [-1.55, -.95], 1.1), 3)), top: .62, grass: '#97B259' },
  ];
  const beach = counterClockwise(smooth(place(outlines.bean, [3.95, 3.45], [.12, .05], .2), 3));
  const props: Prop[] = [
    { kind: 'house', at: [.15, -.35], rotation: .5, href: '/console/eat/my-recipes', scale: 1.25 },
    { kind: 'garden', at: [1.5, .55], rotation: .35 },
    { kind: 'stall', at: [1.05, 1.35], rotation: -.4, href: '/console/eat/daily' },
    { kind: 'mailbox', at: [-1.2, 1.55], rotation: .3, href: '/morning-brief', scale: 1.6 },
    dockAt(beach, [-2.2, 2.4], 1.6),
    { kind: 'boat', at: [-3.25, 3.0], rotation: 2.3 },
    { kind: 'bench', at: [-1.6, -1.05], rotation: -.6 },
  ];
  const taken = props.map(p => ({ at: p.at, r: p.kind === 'house' ? 1 : p.kind === 'garden' || p.kind === 'stall' ? .75 : .5 }));
  const stones: Point[] = Array.from({ length: 9 }, (_, i) => {
    const t = i / 8;
    return [-1.35 + (1.2) * t + Math.sin(t * Math.PI) * .45, 1.75 - 1.95 * t] as Point;
  });
  stones.forEach(at => taken.push({ at, r: .28 }));
  const design: IslandDesign = { id: 'living', mood: moods.living, tiers, beach, props, stones, trees: [], rocks: [] };
  const groves = [
    ...scatter(tiers[1].outline, 6, .42, .18, rand, taken),
    ...scatter(base, 26, .4, .28, rand, taken).filter(p => clearOfCliffs(tiers, p, .25)),
  ];
  design.trees = groves.map(at => ({ at, kind: rand() < .82 ? 'round' : 'pine', size: .75 + rand() * .55, tone: Math.floor(rand() * 3) }));
  design.rocks = coastRocks(beach, 14, rand, .3);
  return design;
}

function growth(): IslandDesign {
  const rand = random(19);
  const leaf = smooth(outlines.leaf, 2);
  // Terraces climb towards the leaf's lower end: each one smaller, higher and greener.
  const steps: [number, number, Point, string][] = [
    [2.6, .3, [0, 0], '#8A9A78'],
    [1.95, .85, [.15, -.85], '#7E9A6A'],
    [1.35, 1.45, [.25, -1.6], '#749A64'],
    [.78, 2.1, [.3, -2.2], '#6A975C'],
  ];
  const tiers: Tier[] = steps.map(([scale, top, offset, grass], i) => ({
    outline: counterClockwise(wobble(place(leaf, [scale * 1.9, scale], offset), i ? .06 : .04, rand)), top, grass,
  }));
  const coast = tiers[0].outline;
  const props: Prop[] = [
    { kind: 'lighthouse', at: [.32, -2.3], rotation: 0, href: '/console/practice', scale: 1.2 },
    { kind: 'windmill', at: [-1.05, -.75], rotation: .5, href: '/console/study' },
    ...tiers.slice(1).map((tier, i) => stairsAcross(tiers[i].outline, tier.outline, [[1.8, .9], [1.5, -.5], [1.1, -1.6]][i] as Point, .55)),
    dockAt(coast, [1.4, 2.4], 1.3),
    { kind: 'flag', at: [-.9, 1.2], rotation: 0 },
  ];
  const taken = props.flatMap(p => p.to ? [{ at: p.at, r: .4 }, { at: p.to, r: .35 }] : [{ at: p.at, r: p.kind === 'dock' ? .4 : p.kind === 'flag' ? .3 : .75 }]);
  const trees: Tree[] = [];
  tiers.forEach((tier, i) => {
    const upper = tiers[i + 1]?.outline;
    const spots = scatter(tier.outline, [16, 11, 7, 2][i], .36, .16, rand, taken)
      .filter(p => !upper || (!isInOutline(p, upper) && coastDistance(p, upper) > .22));
    spots.forEach(at => trees.push({ at, kind: rand() < .75 ? 'pine' : 'round', size: .7 + rand() * .45 + i * .06, tone: Math.min(2, Math.floor(i * .8 + rand())) }));
  });
  const rocks = [...coastRocks(coast, 18, rand, .35), ...coastRocks(tiers[1].outline, 6, rand, .05).map(r => ({ ...r, size: r.size * .7, y: tiers[0].top - .04 }))];
  return { id: 'growth', mood: moods.growth, tiers, beach: null, props, stones: [], trees, rocks };
}


// ---- The globe: every landmass is an island built from the same parts. ----

const landmarkProps: Record<string, PropKind> = { observatory: 'observatory', workshop: 'workshop', home: 'house', lighthouse: 'lighthouse', camp: 'tent', archive: 'archive', beacon: 'beacon', mailbox: 'mailbox' };
const hash = (text: string) => [...text].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261);

/** The inland point farthest from the coast (sampled), and how far that is. */
function heart(outline: Point[]): { at: Point; clearance: number } {
  const xs = outline.map(p => p[0]), ys = outline.map(p => p[1]);
  let best = { at: [0, 0] as Point, clearance: 0 };
  for (let i = 1; i < 24; i++) for (let j = 1; j < 24; j++) {
    const p: Point = [Math.min(...xs) + (Math.max(...xs) - Math.min(...xs)) * i / 24, Math.min(...ys) + (Math.max(...ys) - Math.min(...ys)) * j / 24];
    if (!isInOutline(p, outline)) continue;
    const clearance = coastDistance(p, outline);
    if (clearance > best.clearance) best = { at: p, clearance };
  }
  return best;
}

/**
 * A landmass grown from its authored coastline: stacked terraces with stairs, trees, and on a region's main island its landmark,
 * a dock and a few cottages. The region's pages are its landmark first, then its cottages.
 */
function grown(piece: Landmass, region: Region): IslandDesign {
  const rand = random(hash(piece.id) >>> 0);
  const ice = region.terrainBias === 'ice';
  const base = counterClockwise(wobble(smooth(place(outlines[piece.shapeType], 3.2), 2), .03, rand));
  // Familiarity still orders the greens; every level leans a little towards meadow so unexplored land does not read as sand.
  const grass = new THREE.Color(ice ? '#F4F1EC' : familiarityColors[piece.familiarity]).lerp(new THREE.Color(ice ? '#F4F1EC' : '#A6CF6E'), .45);
  const levels = piece.main ? (ice || region.terrainBias === 'plain' ? 1 : 2) : !ice && piece.surfaceShare > .004 ? 1 : 0;
  const tiers: Tier[] = [{ outline: base, top: ice ? .16 : .26, grass: `#${grass.getHexString()}` }];
  for (let i = 0; i < levels; i++) {
    const { at, clearance } = heart(tiers[i].outline);
    const r = clearance * .62;
    const ring: Point[] = Array.from({ length: 9 }, (_, k) => [Math.cos(k / 9 * Math.PI * 2) * r * 1.15, Math.sin(k / 9 * Math.PI * 2) * r * .9]);
    tiers.push({ outline: counterClockwise(wobble(smooth(place(ring, 1, at, rand() * Math.PI), 2), .06, rand)), top: ice ? .5 : [.62, 1][i], grass: `#${grass.clone().multiplyScalar(.93 - i * .05).getHexString()}` });
  }
  const top = tiers[tiers.length - 1];
  const props: Prop[] = [];
  const taken: { at: Point; r: number }[] = [];
  const pages = piece.main ? region.destinations.map(d => d.href) : [];
  if (piece.main && landmarkProps[region.landmark]) {
    const at = heart(top.outline).at;
    props.push({ kind: landmarkProps[region.landmark], at, rotation: rand() * Math.PI * 2, scale: 1.3, href: pages.shift() });
    taken.push({ at, r: 1 });
    if (!ice) {
      // A dock on the far side from the landmark, and stairs from it up the terraces.
      const dock = dockAt(base, [-at[0] * 4 - .1, -at[1] * 4 - 2], 1.2);
      props.push(dock);
      taken.push({ at: dock.at, r: .55 });
      tiers.slice(1).forEach((tier, i) => {
        try {
          const stairs = stairsAcross(tiers[i].outline, tier.outline, dock.at, .5);
          props.push(stairs);
          taken.push({ at: stairs.at, r: .4 }, { at: stairs.to!, r: .35 });
        } catch { /* no room on this terrace: it simply has no stairs */ }
      });
    }
  }
  const onBase = (p: Point) => tierAt({ tiers } as IslandDesign, p) === 0 && clearOfCliffs(tiers, p, .4);
  if (piece.main && !ice) {
    for (const at of scatter(base, Math.min(4, region.buildingCount - 1), .8, .35, rand, taken).filter(onBase)) {
      props.push({ kind: 'house', at, rotation: rand() * Math.PI * 2, scale: .8, href: pages.shift() });
      taken.push({ at, r: .7 });
    }
    // Small signs of life: a bench to sit on and a flag on the shore.
    for (const [kind, r] of [['bench', .45], ['flag', .3]] as const) {
      const [at] = scatter(base, 1, 1, .3, rand, taken).filter(onBase);
      if (at) { props.push({ kind, at, rotation: rand() * Math.PI * 2 }); taken.push({ at, r }); }
    }
  }
  const trees: Tree[] = [];
  if (!ice) {
    const count = Math.round(piece.main ? 14 + region.treeCount * 1.6 : 1 + region.treeCount * .3);
    tiers.forEach((tier, i) => {
      const upper = tiers[i + 1]?.outline;
      scatter(tier.outline, Math.ceil(count / (i + 1.5)), .45, .2, rand, taken)
        .filter(p => !upper || (!isInOutline(p, upper) && coastDistance(p, upper) > .25))
        .forEach(at => trees.push({ at, kind: rand() < (region.terrainBias === 'hills' || region.terrainBias === 'ridge' ? .7 : .25) ? 'pine' : 'round', size: .75 + rand() * .5, tone: Math.floor(rand() * 3) }));
    });
  }
  const rocks = coastRocks(base, piece.main ? 12 : 5, rand, .3);
  // Ice has no trees: broken blocks of ice lie about instead.
  if (ice) tiers.forEach((tier, i) => scatter(tier.outline, piece.main ? [9, 4][i] : 2, .5, .25, rand, taken)
    .filter(p => !tiers[i + 1] || coastDistance(p, tiers[i + 1].outline) > .3 && !isInOutline(p, tiers[i + 1].outline))
    .forEach(at => rocks.push({ at, size: .14 + rand() * .3, y: tier.top - .02 })));
  return { id: piece.main ? region.id : piece.id, mood: moods[region.id], tiers, beach: null, props: props.map(p => p.href ? p : (({ href, ...rest }) => rest)(p)), stones: [], trees, rocks };
}

// Living and Growth are authored by hand; every other region's close-up is its main island grown from the globe.
const authored: Record<string, () => IslandDesign> = { living, growth };
const mainPiece = (regionId: string) => landmasses.find(p => p.regionId === regionId && p.main)!;
/** A building whose page this build leaves out stays as scenery: no label, no link. */
const linked = (region: Region, design: IslandDesign): IslandDesign => ({ ...design, props: design.props.map(prop => {
  if (!prop.href || region.destinations.some(destination => destination.href === prop.href)) return prop;
  const { href, ...scenery } = prop;
  return scenery;
}) });
export const islandDesigns: Record<string, () => IslandDesign> = Object.fromEntries(regions.map(region => [region.id, () => linked(region, authored[region.id]?.() ?? grown(mainPiece(region.id), region))]));

/** The island a landmass shows on the globe: a region's main island is its close-up itself. */
// Built once per landmass: the globe's islands and its sea both read them.
const built = new Map<string, IslandDesign>();
export function landDesign(piece: Landmass, region: Region): IslandDesign {
  if (!built.has(piece.id)) built.set(piece.id, piece.main ? islandDesigns[region.id]() : grown(piece, region));
  return built.get(piece.id)!;
}

/** The outermost coastline of a design. */
export const coastOf = (design: IslandDesign) => design.beach ?? design.tiers[0].outline;

export const globeRadius = 2.5;
/** Islands take a little less span than the continents they replace (satellites less still), so their terraces and buildings keep close-up proportions without crowding. */
const footprint = { main: .85, satellite: .6 };
// On the globe the terraces stand at half their close-up height (buildings and trees keep their size), so islands hug the
// sphere instead of towering over its rim.
export const globeRelief = .5;

/**
 * How a design sits on the globe. Island space is laid over the sphere (gnomonic, like the continents were) and scaled by `unit`,
 * so heights keep the close-up's proportions. `bend` maps a point of island space to the island's own frame (root at the centre,
 * Y along the centre normal, one unit = `unit` world units) following the curve of the sphere; `tilt` turns a rigid prop upright there.
 */
export function globeFrame(piece: Landmass, design: IslandDesign) {
  const R = globeRadius;
  const old = Math.max(...outlines[piece.shapeType].map(p => Math.hypot(...p))) * landScale(piece) * R;
  const reach = Math.max(...coastOf(design).map(p => Math.hypot(...p)));
  // Capped so a tall island (Growth's lighthouse) never towers over the planet.
  const k = Math.min(.45 / R, Math.max(.16, old * (piece.main ? footprint.main : footprint.satellite)) / R / reach);
  const unit = k * R;
  const relief = globeRelief;
  const bend = (x: number, h: number, z: number): [number, number, number] => {
    const L = Math.sqrt(1 + k * k * (x * x + z * z)), r = (R + h * relief * unit) / L;
    return [x * k * r / unit, (r - R) / unit, z * k * r / unit];
  };
  const tilt = (x: number, z: number) => new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(x * k, 1, z * k).normalize());
  return { unit, relief, bend, tilt };
}
export type Ground = Pick<ReturnType<typeof globeFrame>, 'bend' | 'tilt' | 'relief'>;

/** Splits triangles until no edge is longer than `max`, so a bent surface follows the sphere. */
function subdivide(triangle: THREE.Vector3[], max: number, out: THREE.Vector3[][] = [], depth = 0): THREE.Vector3[][] {
  const edges = [0, 1, 2].map(i => triangle[i].distanceTo(triangle[(i + 1) % 3]));
  const longest = edges.indexOf(Math.max(...edges));
  if (edges[longest] <= max || depth > 12) { out.push(triangle); return out; }
  const a = triangle[longest], b = triangle[(longest + 1) % 3], c = triangle[(longest + 2) % 3], m = a.clone().lerp(b, .5);
  subdivide([a, m, c], max, out, depth + 1);
  subdivide([m, b, c], max, out, depth + 1);
  return out;
}
const bendAll = (geometry: THREE.BufferGeometry, ground: Ground) => {
  const position = geometry.getAttribute('position');
  for (let i = 0; i < position.count; i++) position.setXYZ(i, ...ground.bend(position.getX(i), position.getY(i), position.getZ(i)));
  geometry.computeVertexNormals();
  return geometry;
};
export const hasIsland = (regionId: string) => regionId in islandDesigns;
export const islandMood = (regionId: string): Mood | null => moods[regionId] ?? null;

/**
 * A tier as a solid: grass cap on top, faceted rock cliff down to below the water.
 * Non-indexed so every face keeps its own colour; the upper band of the cliff stays grass, like a turf lip.
 */
export function tierGeometry(tier: Tier, seed: number, rockColors: string[], floor = -.6, ground?: Ground) {
  const rand = random(seed);
  const outline = tier.outline;
  const positions: number[] = [], colors: number[] = [];
  const grass = new THREE.Color(tier.grass);
  const tint = (color: THREE.Color, amount = .07) => color.clone().multiplyScalar(1 - amount / 2 + rand() * amount);
  const push = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, color: THREE.Color) => {
    for (const p of [a, b, c]) { positions.push(p.x, p.y, p.z); colors.push(color.r, color.g, color.b); }
  };
  // Cap. Triangulated in 2D; (x, y) -> (x, top, y) mirrors handedness, so swap the winding to face up.
  for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(outline.map(p => new THREE.Vector2(...p)), [])) {
    const v = [a, c, b].map(i => new THREE.Vector3(outline[i][0], tier.top, outline[i][1]));
    if (ground) { const color = tint(grass, .05); for (const t of subdivide(v, .5)) push(t[0], t[1], t[2], color); }
    else push(v[0], v[1], v[2], tint(grass, .05));
  }
  // Cliff rings: turf lip, two rock bands that bulge and recede, flared foot under water.
  const cx = outline.reduce((s, p) => s + p[0], 0) / outline.length, cy = outline.reduce((s, p) => s + p[1], 0) / outline.length;
  const span = tier.top - floor;
  const levels = [[0, 1], [.07, 1.0], [.42, 1.035], [.75, .985], [1, 1.07]] as const;
  const rings = levels.map(([drop, flare], level) => outline.map(([x, y]) => {
    const k = level === 0 ? 1 : flare + (rand() - .5) * .05;
    return new THREE.Vector3(cx + (x - cx) * k, tier.top - drop * span + (level && level < 4 ? (rand() - .5) * .06 : 0), cy + (y - cy) * k);
  }));
  for (let level = 0; level < rings.length - 1; level++) {
    const top = rings[level], bottom = rings[level + 1];
    for (let i = 0; i < outline.length; i++) {
      const j = (i + 1) % outline.length;
      const color = level === 0 ? grass.clone().multiplyScalar(.9) : new THREE.Color(rockColors[Math.floor(rand() * rockColors.length)]).multiplyScalar(level === 1 ? 1.02 : .95 + rand() * .08);
      push(top[i], top[j], bottom[i], color);
      push(top[j], bottom[j], bottom[i], level === 0 ? color : tint(color, .05));
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return ground ? bendAll(geometry, ground) : geometry;
}

/** Flat filled outline (beach, shallow water), facing up; bent over the globe when given a ground. */
export function flatGeometry(outline: Point[], y: number, ground?: Ground) {
  const positions: number[] = [];
  for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(outline.map(p => new THREE.Vector2(...p)), [])) {
    const v = [a, c, b].map(i => new THREE.Vector3(outline[i][0], y, outline[i][1]));
    for (const t of ground ? subdivide(v, .5) : [v]) for (const p of t) positions.push(p.x, p.y, p.z);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return ground ? bendAll(geometry, ground) : geometry;
}

/**
 * Merges every still mesh under `root` into one mesh per look (material settings), so a globe island costs a handful of
 * draw calls instead of hundreds; the per-object work of drawing ~1400 meshes made the garbage collector pause mid-dive.
 * Subtrees marked `userData.live` (anything animated) and textured meshes stay as they are. Returns the undo.
 */
export function bake(root: THREE.Object3D): () => void {
  root.updateWorldMatrix(true, true);
  const inverse = root.matrixWorld.clone().invert();
  const looks = new Map<string, { material: THREE.Material; parts: THREE.BufferGeometry[] }>();
  const folded: THREE.Mesh[] = [];
  const visit = (object: THREE.Object3D) => {
    if (object.userData.live) return;
    object.children.forEach(visit);
    if (!(object instanceof THREE.Mesh) || object.children.length || Array.isArray(object.material) || !object.visible) return;
    const m = object.material as THREE.MeshStandardMaterial;
    if (m.map || m.alphaMap) return;
    const key = [m.type, m.color?.getHex(), m.emissive?.getHex(), m.emissiveIntensity, m.roughness, m.metalness, m.vertexColors, m.flatShading,
      m.transparent, m.opacity, m.side, m.toneMapped, m.depthWrite, m.blending, m.fog].join('|');
    const source = object.geometry as THREE.BufferGeometry;
    if (!source.getAttribute('position') || (m.vertexColors && !source.getAttribute('color'))) return;
    const flat = source.index ? source.toNonIndexed() : source.clone();
    const part = new THREE.BufferGeometry();
    part.setAttribute('position', flat.getAttribute('position'));
    if (!flat.getAttribute('normal')) flat.computeVertexNormals();
    part.setAttribute('normal', flat.getAttribute('normal'));
    if (m.vertexColors) part.setAttribute('color', flat.getAttribute('color'));
    flat.dispose();
    part.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inverse, object.matrixWorld));
    if (!looks.has(key)) looks.set(key, { material: m.clone(), parts: [] });
    looks.get(key)!.parts.push(part);
    folded.push(object);
  };
  visit(root);
  const merged: THREE.Mesh[] = [];
  for (const { material, parts } of looks.values()) {
    const geometry = mergeGeometries(parts);
    parts.forEach(part => part.dispose());
    if (!geometry) throw new Error('bake: parts of one look do not share their attributes');
    const mesh = new THREE.Mesh(geometry, material);
    mesh.userData.baked = true;
    merged.push(mesh);
  }
  const raycasts = folded.map(mesh => mesh.raycast);
  folded.forEach(mesh => { mesh.visible = false; mesh.raycast = () => {}; });
  merged.forEach(mesh => root.add(mesh));
  return () => {
    merged.forEach(mesh => { root.remove(mesh); mesh.geometry.dispose(); (mesh.material as THREE.Material).dispose(); });
    folded.forEach((mesh, i) => { mesh.visible = true; mesh.raycast = raycasts[i]; });
  };
}

/**
 * The globe's sea: a faceted icosphere whose faces run from pale shallows beside every island to deeper water far from
 * land, one colour per face so the depth steps stay low-poly.
 */
export function oceanGeometry(radius = 2.48, detail = 9, shallow = '#A8E3DA', deep = '#62B2CE', band = .14) {
  const geometry = new THREE.IcosahedronGeometry(radius, detail);
  const islands = landmasses.map(piece => {
    const design = landDesign(piece, regions.find(r => r.id === piece.regionId)!);
    const frame = globeFrame(piece, design);
    const reach = Math.max(...coastOf(design).map(p => Math.hypot(...p)));
    return { centre: new THREE.Vector3(0, 0, 1).applyQuaternion(orientation(piece)), size: Math.atan(reach * frame.unit / globeRadius) };
  });
  const position = geometry.getAttribute('position'), colors = new Float32Array(position.count * 3);
  const near = new THREE.Color(shallow), far = new THREE.Color(deep), color = new THREE.Color(), centroid = new THREE.Vector3(), v = new THREE.Vector3();
  for (let i = 0; i < position.count; i += 3) {
    centroid.set(0, 0, 0);
    for (let k = 0; k < 3; k++) centroid.add(v.fromBufferAttribute(position, i + k));
    centroid.normalize();
    const gap = Math.min(...islands.map(({ centre, size }) => centroid.angleTo(centre) - size));
    color.copy(near).lerp(far, THREE.MathUtils.smoothstep(gap, 0, band));
    for (let k = 0; k < 3; k++) color.toArray(colors, (i + k) * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

/**
 * Where the globe's sun stands (unit vector, globe space). Chosen so each region's daylight on the globe matches its
 * close-up: Living, Hobby Isles and the Spark Islands in day; Research (starry night), Exploration Ice (polar twilight)
 * and Growth (blue hour) on the night side; Workbench (morning) on the dawn line; Archive (overcast) towards dusk.
 */
export const sunDirection: [number, number, number] = (() => {
  const v = new THREE.Vector3(-.59, -.70, -.41).normalize();
  return [v.x, v.y, v.z];
})();

/**
 * Where an island's windows and lanterns would glow out into the night: each glowing mesh (emissive, not tone mapped) as a
 * spot in `root`'s space, with how dark it is above it, from 0 in daylight to 1 deep in the night. Day spots are left out.
 */
export function nightLights(root: THREE.Object3D, sun: THREE.Vector3) {
  root.updateWorldMatrix(true, true);
  const inverse = root.matrixWorld.clone().invert();
  const spots: { at: THREE.Vector3; color: THREE.Color; night: number }[] = [];
  root.traverse(object => {
    if (!(object instanceof THREE.Mesh) || Array.isArray(object.material) || object.userData.baked) return;
    const m = object.material as THREE.MeshStandardMaterial;
    if (!m.emissive || m.emissiveIntensity < 1 || m.toneMapped !== false) return;
    if (!object.geometry.boundingSphere) object.geometry.computeBoundingSphere();
    const world = object.geometry.boundingSphere!.center.clone().applyMatrix4(object.matrixWorld);
    const night = THREE.MathUtils.smoothstep(-world.clone().normalize().dot(sun), -.05, .3);
    if (night > .02) spots.push({ at: world.applyMatrix4(inverse), color: m.emissive.clone(), night });
  });
  return spots;
}

let disc: THREE.DataTexture | null = null;
/** A soft white disc, opaque in the middle and fading to nothing at its edge, for glows and halos. Shared: never dispose it. */
export function glowDisc() {
  if (disc) return disc;
  const n = 32, data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const d = Math.hypot(x - n / 2 + .5, y - n / 2 + .5) / (n / 2);
    data.set([255, 255, 255, Math.round(Math.max(0, 1 - d) ** 2 * 255)], (y * n + x) * 4);
  }
  disc = new THREE.DataTexture(data, n, n);
  disc.needsUpdate = true;
  return disc;
}
