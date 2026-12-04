import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { regions, landmasses, focusDirection } from '../lib/world.ts';
import { islandDesigns, hasIsland, islandMood, tierAt, heightAt, tierGeometry, counterClockwise, smooth, landDesign, globeFrame, globeRadius, coastOf, bake, oceanGeometry, sunDirection, nightLights } from '../lib/islands.ts';
import { isInOutline, orientation } from '../lib/terrain.ts';

const designs = Object.entries(islandDesigns).map(([id, make]) => [id, make()] as const);

test('every island region opens a design whose buildings lead to that region\'s pages', () => {
  assert.deepEqual(Object.keys(islandDesigns).sort(), regions.map(r => r.id).sort());
  for (const [id, design] of designs) {
    const region = regions.find(r => r.id === id)!;
    assert.ok(hasIsland(id) && islandMood(id), id);
    const linked = design.props.filter(p => p.href).map(p => p.href).sort();
    assert.deepEqual(linked, region.destinations.map(d => d.href).sort(), id);
  }
  assert.equal(hasIsland('nowhere'), false);
  assert.equal(islandMood('nowhere'), null);
});

test('designs are deterministic', () => {
  for (const [id, make] of Object.entries(islandDesigns)) assert.deepEqual(make(), make(), id);
});

test('buildings stand on land, stairs climb exactly one terrace, trees keep off the cliffs', () => {
  for (const [id, design] of designs) {
    for (const prop of design.props) {
      if (prop.kind === 'boat' || prop.kind === 'dock') continue;
      if (prop.kind === 'stairs') {
        assert.equal(tierAt(design, prop.to!), tierAt(design, prop.at) + 1, `${id} stairs`);
        assert.ok(heightAt(design, prop.to!) > heightAt(design, prop.at));
        continue;
      }
      assert.ok(tierAt(design, prop.at) >= 0, `${id} ${prop.kind} is off the island`);
    }
    if (id === 'living' || id === 'growth') assert.ok(design.trees.length >= 15, `${id} has too few trees`);
    for (const tree of design.trees) {
      const tier = tierAt(design, tree.at);
      assert.ok(tier >= 0, `${id} tree in the sea`);
      for (const upper of design.tiers.slice(tier + 1)) assert.ok(!isInOutline(tree.at, upper.outline), `${id} tree inside a cliff`);
    }
  }
});

test('tier solids have caps facing up and cliffs facing out', () => {
  const [, design] = designs[0];
  const tier = design.tiers[0];
  const geometry = tierGeometry(tier, 1, ['#999999']);
  const position = geometry.getAttribute('position');
  const cx = tier.outline.reduce((s, p) => s + p[0], 0) / tier.outline.length, cz = tier.outline.reduce((s, p) => s + p[1], 0) / tier.outline.length;
  let up = 0, outward = 0, inward = 0;
  for (let i = 0; i < position.count; i += 3) {
    const [a, b, c] = [0, 1, 2].map(k => new THREE.Vector3().fromBufferAttribute(position, i + k));
    const normal = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).normalize();
    if (Math.abs(normal.y) > .9) { assert.ok(normal.y > 0, 'cap faces down'); up++; continue; }
    const centre = a.clone().add(b).add(c).divideScalar(3);
    if (new THREE.Vector3(centre.x - cx, 0, centre.z - cz).dot(normal) > 0) outward++; else inward++;
  }
  geometry.dispose();
  assert.ok(up > 10);
  assert.ok(outward > inward * 9, `cliff faces point inwards: ${outward} out, ${inward} in`);
});

test('outline helpers keep winding counter-clockwise and round corners', () => {
  const square: [number, number][] = [[0, 0], [0, 1], [1, 1], [1, 0]];
  const ccw = counterClockwise(square);
  const area = ccw.reduce((s, [x, y], i) => { const [nx, ny] = ccw[(i + 1) % ccw.length]; return s + x * ny - nx * y; }, 0);
  assert.ok(area > 0);
  assert.equal(smooth(square, 2).length, 16);
});

const globe = landmasses.map(piece => {
  const region = regions.find(r => r.id === piece.regionId)!;
  const design = landDesign(piece, region);
  return { piece, region, design, frame: globeFrame(piece, design) };
});

test('the globe shows every landmass as an island, the close-up itself where a region has one', () => {
  for (const { piece, region, design } of globe) {
    if (piece.main && hasIsland(region.id)) assert.deepEqual(design, islandDesigns[region.id](), piece.id);
    assert.deepEqual(design, landDesign(piece, region), `${piece.id} is not deterministic`);
    if (piece.main && region.landmark !== 'home' && region.landmark !== 'lighthouse') assert.ok(design.props.length, `${piece.id} has no landmark`);
  }
});

test('grown islands keep their buildings on land, terraces inside the terrace below and trees off the cliffs', () => {
  for (const { piece, design } of globe.filter(g => !(g.piece.main && hasIsland(g.region.id)))) {
    design.tiers.slice(1).forEach((tier, i) => tier.outline.forEach(p => assert.ok(isInOutline(p, design.tiers[i].outline), `${piece.id} terrace ${i + 1} spills over`)));
    for (const prop of design.props) assert.ok(tierAt(design, prop.at) >= 0, `${piece.id} ${prop.kind} is off the island`);
    for (const tree of design.trees) {
      const tier = tierAt(design, tree.at);
      assert.ok(tier >= 0, `${piece.id} tree in the sea`);
      for (const upper of design.tiers.slice(tier + 1)) assert.ok(!isInOutline(tree.at, upper.outline), `${piece.id} tree inside a cliff`);
    }
  }
});

test('islands follow the sphere at sea level and keep their shallows clear of one another', () => {
  const R = globeRadius;
  const placed = globe.map(({ piece, design, frame }) => {
    // Island frame -> globe: rotate Y onto the centre normal (+Z of the landmass), scale by the unit, lift to the surface.
    const toWorld = ([x, y, z]: number[]) => new THREE.Vector3(x, -z, y).multiplyScalar(frame.unit).add(new THREE.Vector3(0, 0, R));
    assert.deepEqual(frame.bend(0, .5, 0).map(v => +v.toFixed(9)), [0, .5 * frame.relief, 0]);
    const coast = coastOf(design), q = orientation(piece), inverse = q.clone().invert(), k = frame.unit / R;
    const world = coast.map(([x, z]) => {
      const v = toWorld(frame.bend(x, 0, z));
      assert.ok(Math.abs(v.length() - R) < 1e-9, `${piece.id} coast leaves the sea level`);
      return v.applyQuaternion(q);
    });
    // The shallows reach 1.2 times the coast out from its centre.
    const cx = coast.reduce((s, p) => s + p[0], 0) / coast.length, cz = coast.reduce((s, p) => s + p[1], 0) / coast.length;
    const shallows = coast.map(([x, z]) => [cx + (x - cx) * 1.2, cz + (z - cz) * 1.2] as [number, number]);
    const covers = (v: THREE.Vector3) => { const l = v.clone().applyQuaternion(inverse); return l.z > 0 && isInOutline([l.x / l.z / k, -l.y / l.z / k], shallows); };
    return { id: piece.id, world, covers };
  });
  for (const a of placed) for (const b of placed) if (a !== b) assert.ok(!a.world.some(b.covers), `${a.id} runs into ${b.id}`);
});

test('baking folds still meshes into one mesh per look, leaves moving parts alone and can be undone', () => {
  const look = () => new THREE.MeshStandardMaterial({ color: '#336699', flatShading: true });
  const root = new THREE.Group();
  const a = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), look());
  const b = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), look());
  b.position.set(3, 0, 0);
  const other = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: '#ff0000' }));
  const moving = new THREE.Group();
  moving.userData.live = true;
  const spinner = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), look());
  moving.add(spinner);
  root.add(a, b, other, moving);
  const undo = bake(root);
  const baked = root.children.filter(c => c.userData.baked) as THREE.Mesh[];
  assert.equal(baked.length, 2);
  assert.ok(!a.visible && !b.visible && !other.visible && spinner.visible);
  const box = new THREE.Box3().setFromObject(baked.find(m => (m.material as THREE.MeshStandardMaterial).color.getHexString() === '336699')!);
  assert.deepEqual([box.min.x, box.max.x], [-.5, 3.5]);
  undo();
  assert.equal(root.children.filter(c => c.userData.baked).length, 0);
  assert.ok(a.visible && b.visible && other.visible);
});

test('the sea is pale beside the islands and deep far from them', () => {
  const geometry = oceanGeometry(2.48, 3);
  const color = geometry.getAttribute('color'), position = geometry.getAttribute('position');
  const lightness = (i: number) => new THREE.Color().fromBufferAttribute(color, i).getHSL({ h: 0, s: 0, l: 0 }).l;
  const toward = (direction: THREE.Vector3) => {
    let best = 0, angle = Infinity;
    for (let i = 0; i < position.count; i += 3) { const a = new THREE.Vector3().fromBufferAttribute(position, i).angleTo(direction); if (a < angle) { angle = a; best = i; } }
    return best;
  };
  const living = landmasses.find(p => p.regionId === 'living' && p.main)!;
  const near = toward(new THREE.Vector3(0, 0, 1).applyQuaternion(orientation(living)));
  const values = Array.from({ length: position.count / 3 }, (_, f) => lightness(f * 3));
  assert.ok(lightness(near) > Math.min(...values) + .1, 'no shallows by Living');
  assert.ok(values.filter(l => Math.abs(l - Math.min(...values)) < 1e-6).length > values.length * .15, 'too little deep sea');
  geometry.dispose();
});

test('the globe\'s day and night match each close-up\'s time of day', () => {
  const light = (id: string) => new THREE.Vector3(...focusDirection(id)).dot(new THREE.Vector3(...sunDirection));
  for (const id of ['living', 'hobby', 'spark']) assert.ok(light(id) > .2, `${id} should be in daylight`);
  for (const id of ['research', 'exploration', 'growth']) assert.ok(light(id) < -.2, `${id} should be at night`);
  assert.ok(Math.abs(light('workbench')) < .2, 'workbench should sit on the dawn line');
});

test('night lights halo only the glowing meshes on the night side, in the island\'s own space', () => {
  const sun = new THREE.Vector3(1, 0, 0);
  const glow = () => new THREE.MeshStandardMaterial({ color: '#FFE394', emissive: '#FFE394', emissiveIntensity: 1.4, toneMapped: false });
  const world = new THREE.Group();
  const root = new THREE.Group();
  root.position.set(-2.5, 0, 0);
  root.scale.setScalar(.1);
  const window = new THREE.Mesh(new THREE.BoxGeometry(.1, .1, .01), glow());
  window.position.set(0, 3, 0);
  const wall = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: '#888888' }));
  root.add(window, wall);
  const day = new THREE.Group();
  day.position.set(2.5, 0, 0);
  day.add(new THREE.Mesh(new THREE.BoxGeometry(.1, .1, .1), glow()));
  world.add(root, day);
  const spots = nightLights(root, sun);
  assert.equal(spots.length, 1);
  assert.deepEqual(spots[0].at.toArray().map(v => +v.toFixed(6) + 0), [0, 3, 0]);
  assert.equal(spots[0].color.getHexString(), 'ffe394');
  assert.ok(spots[0].night > .9);
  assert.equal(nightLights(day, sun).length, 0);
});
