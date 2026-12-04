'use client';

import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Html, OrbitControls } from '@react-three/drei';
import { createContext, memo, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import * as THREE from 'three';
import { bake, nightLights, glowDisc, sunDirection, islandDesigns, tierGeometry, flatGeometry, heightAt, random, sand, coastOf, type Ground, type IslandDesign, type Mood, type Prop, type Tree } from '../lib/islands';
import type { Point } from '../lib/world';

// `timing.current.start` is when the visit began (performance.now ms), null while the scene sits ready but unseen. It is a ref,
// not state, so starting a visit re-renders nothing: animations notice the new start on their next frame.
// On the globe an island is `grown` already (no intro), carries no point lights, and its `ground` bends it over the sphere.
type Timing = { current: { start: number | null } };
interface SceneState { still: boolean; mood: Mood; timing?: Timing; grown?: boolean; lights?: boolean; ground?: Ground }
const Scene = createContext<SceneState>(null!);
const startOf = (timing?: Timing) => timing?.current.start ?? null;
const elapsed = (start: number | null) => start === null ? 0 : (performance.now() - start) / 1000;
const useScene = () => useContext(Scene);
// Marks a moving part, which the globe leaves out when it bakes an island's still meshes together.
const live = { live: true };
const mat = (color: string, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) => <meshStandardMaterial color={color} flatShading roughness={1} {...extra} />;
const glowMat = (color: string, intensity = 1.6) => <meshStandardMaterial color={color} emissive={color} emissiveIntensity={intensity} flatShading toneMapped={false} />;
const easeOutBack = (t: number) => { const c = 1.5; return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2; };
const smoothstep = (t: number) => t * t * (3 - 2 * t);

/** Grows its children into place `delay` seconds after the visit starts (or rises them from the sea). */
function Pop({ delay, rise = 0, children, position = [0, 0, 0], rotation }: { delay: number; rise?: number; children: ReactNode; position?: [number, number, number]; rotation?: [number, number, number] }) {
  const { still, timing, grown, ground } = useScene();
  const group = useRef<THREE.Group>(null);
  const settled = still || !!grown;
  const done = useRef(settled);
  const seen = useRef<number | null | undefined>(undefined);
  // On the globe the spot follows the sphere and the object stands upright on it.
  const spot = ground ? ground.bend(...position) : position;
  const quaternion = useMemo(() => {
    const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(...(rotation ?? [0, 0, 0])));
    return ground ? ground.tilt(position[0], position[2]).multiply(turn) : turn;
  }, [ground, position[0], position[2], rotation?.[0], rotation?.[1], rotation?.[2]]); // eslint-disable-line react-hooks/exhaustive-deps
  useFrame(() => {
    const start = startOf(timing);
    if (start !== seen.current) { seen.current = start; done.current = settled; } // a new visit replays from the beginning
    if (!group.current || done.current) return;
    const t = THREE.MathUtils.clamp((elapsed(start) - delay) / (rise ? 1.2 : .6), 0, 1);
    if (rise) group.current.position.y = position[1] - rise * (1 - smoothstep(t));
    else group.current.scale.setScalar(Math.max(.0001, easeOutBack(t)));
    if (t >= 1) done.current = true;
  });
  return <group ref={group} position={settled || !rise ? spot : [spot[0], spot[1] - rise, spot[2]]} quaternion={quaternion} scale={settled || rise ? 1 : .0001}>{children}</group>;
}

function RoundTree({ size, tone }: Tree) {
  const { mood } = useScene();
  return <group scale={size}>
    <mesh position={[0, .14, 0]} castShadow><cylinderGeometry args={[.035, .05, .28, 5]} />{mat(mood.trunk)}</mesh>
    <mesh position={[0, .4, 0]} castShadow receiveShadow><icosahedronGeometry args={[.22, 0]} />{mat(mood.round[tone])}</mesh>
    <mesh position={[.1, .32, .06]} castShadow><icosahedronGeometry args={[.14, 0]} />{mat(mood.round[(tone + 1) % 3])}</mesh>
  </group>;
}

function PineTree({ size, tone }: Tree) {
  const { mood } = useScene();
  return <group scale={size}>
    <mesh position={[0, .08, 0]} castShadow><cylinderGeometry args={[.035, .045, .16, 5]} />{mat(mood.trunk)}</mesh>
    {[[.24, .3, .27], [.19, .26, .45], [.13, .22, .61]].map(([r, h, y], i) => <mesh key={i} position={[0, y, 0]} castShadow receiveShadow><coneGeometry args={[r, h, 6]} />{mat(mood.pine[(tone + i) % 3])}</mesh>)}
  </group>;
}

/** Soft puffs that rise, swell and fade on a loop. */
function Smoke({ position }: { position: [number, number, number] }) {
  const { still, ground } = useScene();
  const puffs = useRef<THREE.Mesh[]>([]);
  useFrame(({ clock }) => puffs.current.forEach((puff, i) => {
    if (!puff) return;
    const t = still ? i / 5 : (clock.elapsedTime * .22 + i / 5) % 1;
    puff.position.set(Math.sin(t * 5 + i) * .08 + t * .25, t * 1.3, t * .1);
    puff.scale.setScalar(.07 + t * .2);
    (puff.material as THREE.MeshBasicMaterial).opacity = .4 * Math.sin(t * Math.PI) * (1 - t * .6);
  }));
  // Seen from the globe, puffs drift off the rim as stray dots: chimneys only smoke in the close-up.
  if (ground) return null;
  return <group position={position} userData={live}>{[0, 1, 2, 3, 4].map(i => <mesh key={i} ref={el => { if (el) puffs.current[i] = el; }}><icosahedronGeometry args={[1, 0]} /><meshBasicMaterial color="#F7EFE6" transparent depthWrite={false} /></mesh>)}</group>;
}

function House() {
  const { mood, lights } = useScene();
  return <group>
    <mesh position={[0, .2, 0]} castShadow receiveShadow><boxGeometry args={[.62, .4, .5]} />{mat(mood.plaster)}</mesh>
    <mesh position={[0, .55, 0]} rotation={[0, Math.PI / 4, 0]} castShadow><coneGeometry args={[.5, .34, 4]} />{mat(mood.roof)}</mesh>
    <mesh position={[.17, .62, -.08]} castShadow><boxGeometry args={[.08, .22, .08]} />{mat('#A8968A')}</mesh>
    <Smoke position={[.17, .76, -.08]} />
    <mesh position={[0, .13, .252]}><boxGeometry args={[.12, .22, .01]} />{mat('#5E7A55')}</mesh>
    {[-.19, .19].map(x => <mesh key={x} position={[x, .25, .252]}><boxGeometry args={[.1, .09, .01]} />{glowMat('#FFE394', 1.4)}</mesh>)}
    <mesh position={[.312, .25, 0]}><boxGeometry args={[.01, .09, .1]} />{glowMat('#FFE394', 1.4)}</mesh>
    {lights !== false && <pointLight position={[0, .3, .9]} color={mood.glow} intensity={.8} distance={2} decay={2} />}
    {[[-.34, .3], [.36, .32], [-.3, -.33], [.1, .36]].map(([x, z], i) => <mesh key={i} position={[x, .04, z]}><icosahedronGeometry args={[.05, 0]} />{mat(['#E8774D', '#F4B6C2', '#FFD27A', '#FFF1DE'][i])}</mesh>)}
  </group>;
}

function Stall() {
  const { mood } = useScene();
  return <group>
    <mesh position={[0, .17, 0]} castShadow receiveShadow><boxGeometry args={[.6, .06, .32]} />{mat('#B98E6E')}</mesh>
    {[[-.27, -.13], [.27, -.13], [-.27, .13], [.27, .13]].map(([x, z]) => <mesh key={`${x}${z}`} position={[x, .25, z]} castShadow><boxGeometry args={[.035, .5, .035]} />{mat('#7A5640')}</mesh>)}
    {[0, 1, 2, 3, 4].map(i => <mesh key={i} position={[-.26 + i * .13, .53, .02]} rotation={[.35, 0, 0]} castShadow><boxGeometry args={[.13, .02, .44]} />{mat(i % 2 ? mood.plaster : mood.roof)}</mesh>)}
    {[['#E8774D', -.18], ['#C9453E', -.02], ['#9BC06F', .14], ['#FFD27A', .24]].map(([color, x]) => <mesh key={color} position={[x as number, .23, 0]}><icosahedronGeometry args={[.05, 0]} />{mat(color as string)}</mesh>)}
    <mesh position={[.42, .07, .12]} castShadow><boxGeometry args={[.16, .14, .16]} />{mat('#C9A27F')}</mesh>
  </group>;
}

function Garden() {
  return <group>
    <mesh position={[0, .03, 0]} receiveShadow><boxGeometry args={[.95, .06, .7]} />{mat('#8E6A4F')}</mesh>
    {[-.24, 0, .24].map(z => [-.36, -.18, 0, .18, .36].map(x => <mesh key={`${x}${z}`} position={[x, .1, z]} castShadow><icosahedronGeometry args={[.06, 0]} />{mat(z ? '#8DB04F' : '#A6C463')}</mesh>))}
    {[-.5, .5].map(x => <mesh key={x} position={[x, .1, 0]} castShadow><boxGeometry args={[.03, .2, .76]} />{mat('#D9C2A8')}</mesh>)}
  </group>;
}

function Mailbox() {
  const { mood } = useScene();
  return <group>
    <mesh position={[0, .14, 0]} castShadow><boxGeometry args={[.035, .28, .035]} />{mat('#7A5640')}</mesh>
    <mesh position={[0, .32, 0]} castShadow><boxGeometry args={[.12, .1, .17]} />{mat(mood.roof)}</mesh>
    <mesh position={[.07, .38, -.03]}><boxGeometry args={[.01, .1, .02]} />{mat('#C9453E')}</mesh>
    <mesh position={[.14, .03, .08]} castShadow><boxGeometry args={[.12, .05, .09]} />{mat(mood.plaster)}</mesh>
  </group>;
}

/** A small post lantern; a real light only where the story needs warmth. */
function Lantern({ light = false }: { light?: boolean }) {
  const { mood, lights } = useScene();
  return <group>
    <mesh position={[0, .16, 0]} castShadow><boxGeometry args={[.025, .32, .025]} />{mat('#4A3A30')}</mesh>
    <mesh position={[0, .34, 0]}><boxGeometry args={[.07, .08, .07]} />{glowMat(mood.glow, 2.4)}</mesh>
    {light && lights !== false && <pointLight position={[0, .38, 0]} color={mood.glow} intensity={1.3} distance={1.8} decay={2} />}
  </group>;
}

function Dock({ length = 1.4, deck }: { length?: number; deck: number }) {
  const planks = Math.round(length / .14);
  return <group>
    {Array.from({ length: planks }, (_, i) => <mesh key={i} position={[0, deck, .07 + i * .14]} castShadow receiveShadow><boxGeometry args={[.46, .035, .12]} />{mat(i % 3 ? '#B08566' : '#9F7759')}</mesh>)}
    {[.3, length * .55, length - .05].flatMap(z => [-.22, .22].map(x => <mesh key={`${x}${z}`} position={[x, deck / 2 - .1, z]} castShadow><cylinderGeometry args={[.03, .03, deck + .25, 5]} />{mat('#6B4E3E')}</mesh>))}
    <group position={[.2, deck, length - .05]}><Lantern /></group>
  </group>;
}

function Boat() {
  const { still, mood } = useScene();
  const group = useRef<THREE.Group>(null);
  useFrame(({ clock }) => { if (group.current && !still) { group.current.position.y = .03 + Math.sin(clock.elapsedTime * 1.3) * .025; group.current.rotation.z = Math.sin(clock.elapsedTime * .9) * .05; } });
  return <group ref={group} position={[0, .03, 0]} userData={live}>
    <mesh castShadow><boxGeometry args={[.32, .12, .7]} />{mat('#A97F61')}</mesh>
    <mesh position={[0, 0, .43]} rotation={[Math.PI / 2, Math.PI / 4, 0]} castShadow><coneGeometry args={[.22, .2, 4]} />{mat('#A97F61')}</mesh>
    <mesh position={[0, .055, 0]}><boxGeometry args={[.26, .02, .6]} />{mat(mood.plaster)}</mesh>
  </group>;
}

function Bench() {
  return <group>
    <mesh position={[0, .13, 0]} castShadow><boxGeometry args={[.42, .03, .13]} />{mat('#B08566')}</mesh>
    <mesh position={[0, .23, -.06]} castShadow><boxGeometry args={[.42, .1, .025]} />{mat('#B08566')}</mesh>
    {[-.17, .17].map(x => <mesh key={x} position={[x, .06, 0]}><boxGeometry args={[.03, .12, .11]} />{mat('#6B4E3E')}</mesh>)}
  </group>;
}

function Lighthouse() {
  const { still, mood, lights, ground } = useScene();
  const beam = useRef<THREE.Group>(null);
  // Bright at the lamp, gone by the far end: the cone's v runs from its open base (0) to its tip (1).
  const falloff = useMemo(() => {
    const canvas = document.createElement('canvas'); canvas.width = 4; canvas.height = 128;
    const g = canvas.getContext('2d')!, gradient = g.createLinearGradient(0, 128, 0, 0);
    gradient.addColorStop(0, '#000'); gradient.addColorStop(.55, '#555'); gradient.addColorStop(1, '#fff');
    g.fillStyle = gradient; g.fillRect(0, 0, 4, 128);
    return new THREE.CanvasTexture(canvas);
  }, []);
  useEffect(() => () => falloff.dispose(), [falloff]);
  useFrame((_, delta) => { if (beam.current && !still) beam.current.rotation.y += delta * .7; });
  return <group>
    <mesh position={[0, .08, 0]} castShadow receiveShadow><cylinderGeometry args={[.36, .4, .16, 8]} />{mat(mood.rocks[0])}</mesh>
    <mesh position={[0, .7, 0]} castShadow receiveShadow><cylinderGeometry args={[.17, .27, 1.1, 8]} />{mat(mood.plaster)}</mesh>
    {[.45, .85].map(y => <mesh key={y} position={[0, y, 0]} castShadow><cylinderGeometry args={[.27 - (y - .15) * .09, .28 - (y - .15) * .09, .13, 8]} />{mat(mood.roof)}</mesh>)}
    <mesh position={[0, 1.28, 0]} castShadow><cylinderGeometry args={[.26, .26, .05, 8]} />{mat('#3E4C46')}</mesh>
    <mesh position={[0, 1.4, 0]}><cylinderGeometry args={[.13, .13, .2, 8]} />{glowMat('#FFE2A0', 3)}</mesh>
    {lights !== false && <pointLight position={[0, 1.4, 0]} color={mood.glow} intensity={4} distance={4} decay={2} />}
    <mesh position={[0, 1.6, 0]} castShadow><coneGeometry args={[.22, .22, 8]} />{mat('#3E4C46')}</mesh>
    {/* The sweeping beam belongs to the close-up's night; on the daylit globe it would read as a white cone. */}
    {!ground && <group ref={beam} position={[0, 1.4, 0]} userData={live}>
      {[0, Math.PI].map(a => <group key={a} rotation={[0, a, 0]}><mesh position={[0, -.05, 1.5]} rotation={[-Math.PI / 2 - .04, 0, 0]}><coneGeometry args={[.42, 3, 20, 1, true]} /><meshBasicMaterial color="#FFE2A0" alphaMap={falloff} transparent opacity={.32} depthWrite={false} side={THREE.DoubleSide} blending={THREE.AdditiveBlending} toneMapped={false} fog={false} /></mesh></group>)}
    </group>}
  </group>;
}

function Windmill() {
  const { still, mood } = useScene();
  const sails = useRef<THREE.Group>(null);
  useFrame((_, delta) => { if (sails.current && !still) sails.current.rotation.z += delta * .9; });
  return <group>
    <mesh position={[0, .42, 0]} castShadow receiveShadow><cylinderGeometry args={[.17, .28, .84, 6]} />{mat(mood.plaster)}</mesh>
    <mesh position={[0, .97, 0]} castShadow><coneGeometry args={[.27, .3, 6]} />{mat(mood.roof)}</mesh>
    <mesh position={[0, .2, .245]}><boxGeometry args={[.12, .2, .02]} />{mat('#4A3A30')}</mesh>
    <mesh position={[0, .5, .235]}><boxGeometry args={[.08, .08, .02]} />{glowMat(mood.glow, 2)}</mesh>
    <group ref={sails} position={[0, .8, .26]} userData={live}>
      <mesh rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[.05, .05, .08, 6]} />{mat('#6B4E3E')}</mesh>
      {[0, 1, 2, 3].map(i => <group key={i} rotation={[0, 0, i * Math.PI / 2]}>
        <mesh position={[0, .32, .03]} castShadow><boxGeometry args={[.03, .62, .02]} />{mat('#6B4E3E')}</mesh>
        <mesh position={[.07, .36, .03]} castShadow><boxGeometry args={[.12, .48, .01]} />{mat(mood.plaster)}</mesh>
      </group>)}
    </group>
  </group>;
}

function Flag() {
  const { still, mood } = useScene();
  const cloth = useRef<THREE.Group>(null);
  useFrame(({ clock }) => { if (cloth.current && !still) cloth.current.rotation.y = Math.sin(clock.elapsedTime * 2.2) * .25; });
  return <group>
    <mesh position={[0, .35, 0]} castShadow><cylinderGeometry args={[.015, .015, .7, 5]} />{mat('#6B4E3E')}</mesh>
    <group ref={cloth} position={[0, .6, 0]} userData={live}><mesh position={[.12, 0, 0]} rotation={[0, 0, -Math.PI / 2]}><coneGeometry args={[.08, .24, 3]} />{mat(mood.roof, { side: THREE.DoubleSide })}</mesh></group>
  </group>;
}

function Stairs({ prop, design, lanterns }: { prop: Prop; design: IslandDesign; lanterns: boolean }) {
  const h0 = heightAt(design, prop.at), h1 = heightAt(design, prop.to!);
  const run = Math.hypot(prop.to![0] - prop.at[0], prop.to![1] - prop.at[1]);
  const n = Math.max(3, Math.ceil((h1 - h0) / .09));
  // On the globe the terraces are lower; the steps follow them, the lanterns keep their size.
  const relief = useScene().ground?.relief ?? 1;
  return <group>
    <group scale={[1, relief, 1]}>{Array.from({ length: n }, (_, k) => {
      const top = (k + 1) / n * (h1 - h0);
      return <mesh key={k} position={[0, top / 2, (k + .5) / n * run]} castShadow receiveShadow><boxGeometry args={[.34, top + .01, run / n + .01]} />{mat(k % 2 ? '#B9B3AA' : '#ADA79E')}</mesh>;
    })}</group>
    {lanterns && <><group position={[.24, 0, -.05]}><Lantern light /></group><group position={[-.24, (h1 - h0) * relief, run]}><Lantern /></group></>}
  </group>;
}

/** Warm bulbs strung between two points, sagging a little. */
function Festoon({ from, to }: { from: [number, number, number]; to: [number, number, number] }) {
  const { mood, ground } = useScene();
  const curve = useMemo(() => {
    const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to), mid = a.clone().lerp(b, .5);
    mid.y -= .22;
    const bent = (v: THREE.Vector3) => ground ? new THREE.Vector3(...ground.bend(v.x, v.y, v.z)) : v;
    return new THREE.QuadraticBezierCurve3(bent(a), bent(mid), bent(b));
  }, [from, to, ground]);
  const wire = useMemo(() => new THREE.TubeGeometry(curve, 24, .006, 3, false), [curve]);
  useEffect(() => () => wire.dispose(), [wire]);
  return <group>
    <mesh geometry={wire}><meshBasicMaterial color="#3B2A20" /></mesh>
    {Array.from({ length: 9 }, (_, i) => <mesh key={i} position={curve.getPoint((i + 1) / 10)}><icosahedronGeometry args={[.028, 0]} />{glowMat(mood.glow, 3)}</mesh>)}
  </group>;
}

function Clouds() {
  const { still } = useScene();
  const group = useRef<THREE.Group>(null);
  useFrame((_, delta) => { if (group.current && !still) group.current.rotation.y += delta * .012; });
  const clouds = useMemo(() => { const r = random(31); return Array.from({ length: 5 }, (_, i) => ({ angle: i * 1.3 + r(), radius: 11 + r() * 6, y: 3.5 + r() * 3, scale: .8 + r() * .7 })); }, []);
  return <group ref={group}>{clouds.map((c, i) => <group key={i} position={[Math.cos(c.angle) * c.radius, c.y, Math.sin(c.angle) * c.radius]} scale={[c.scale * 1.6, c.scale * .6, c.scale]}>
    {[[0, 0, 0, .7], [.7, -.1, .1, .5], [-.65, -.12, 0, .48], [.2, .25, -.1, .45]].map(([x, y, z, r], k) => <mesh key={k} position={[x, y, z]}><icosahedronGeometry args={[r, 0]} /><meshStandardMaterial color="#FFF1E4" flatShading roughness={1} emissive="#F6C79F" emissiveIntensity={.25} /></mesh>)}
  </group>)}</group>;
}

function Birds({ center }: { center: [number, number, number] }) {
  const { still } = useScene();
  const birds = useRef<THREE.Group[]>([]);
  useFrame(({ clock }) => birds.current.forEach((bird, i) => {
    if (!bird) return;
    const time = still ? 0 : clock.elapsedTime;
    const t = time * (.35 + i * .08) + i * 2.4, r = 1.4 + i * .5;
    bird.position.set(center[0] + Math.cos(t) * r, center[1] + .4 + i * .3 + Math.sin(t * 2) * .08, center[2] + Math.sin(t) * r);
    bird.rotation.y = -t;
    const flap = Math.sin(time * 9 + i) * .5;
    bird.children[0].rotation.z = .25 + flap; bird.children[1].rotation.z = -.25 - flap;
  }));
  return <>{[0, 1].map(i => <group key={i} ref={el => { if (el) birds.current[i] = el; }}>
    {[1, -1].map(side => <group key={side}><mesh position={[side * .07, 0, 0]}><boxGeometry args={[.14, .008, .04]} /><meshBasicMaterial color="#26304A" /></mesh></group>)}
  </group>)}</>;
}

/** Low banks of sea mist drifting around the island's foot. */
function Mist() {
  const { still, mood } = useScene();
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 64;
    const g = canvas.getContext('2d')!, gradient = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gradient.addColorStop(0, 'rgba(255,255,255,1)'); gradient.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gradient; g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(canvas);
  }, []);
  useEffect(() => () => texture.dispose(), [texture]);
  const group = useRef<THREE.Group>(null);
  useFrame((_, delta) => { if (group.current && !still) group.current.rotation.y += delta * .03; });
  return <group ref={group}>{[0, 1, 2, 3, 4, 5].map(i => <mesh key={i} position={[Math.cos(i * 1.05) * 3.2, .12 + (i % 3) * .1, Math.sin(i * 1.05) * 3.6]} rotation={[-Math.PI / 2, 0, i]}>
    <planeGeometry args={[3.2, 1.8]} /><meshBasicMaterial map={texture} color={mood.fog} transparent opacity={.22} depthWrite={false} />
  </mesh>)}</group>;
}

/** Points around a coast, pushed out from its centre by `k`, at height `y` (bent over the globe when there is a ground). */
function coastRing(coast: [number, number][], k: number, y: number, ground?: Ground) {
  const cx = coast.reduce((s, p) => s + p[0], 0) / coast.length, cy = coast.reduce((s, p) => s + p[1], 0) / coast.length;
  return coast.map(([x, z]) => {
    const p: [number, number, number] = [cx + (x - cx) * k, y, cy + (z - cy) * k];
    return new THREE.Vector3(...(ground ? ground.bend(...p) : p));
  });
}

/** Shallows and a breathing foam line around the coast. */
function Shore({ design }: { design: IslandDesign }) {
  const { still, mood, ground } = useScene();
  const coast = coastOf(design);
  const foams = useMemo(() => [1.025].map(k => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(coastRing(coast, k, .015, ground), true), 160, .045, 4, true)), [design, ground]); // eslint-disable-line react-hooks/exhaustive-deps
  const shallow = useMemo(() => {
    const flat = new THREE.CatmullRomCurve3(coastRing(coast, 1.2, 0), true).getSpacedPoints(120).slice(0, -1).map(p => [p.x, p.z] as [number, number]);
    return flatGeometry(flat, -.008, ground);
  }, [design, ground]); // eslint-disable-line react-hooks/exhaustive-deps
  const foamRefs = useRef<THREE.Mesh[]>([]);
  useFrame(({ clock }) => foamRefs.current.forEach((foam, i) => {
    if (!foam || still) return;
    const t = clock.elapsedTime * .9 + i * Math.PI;
    (foam.material as THREE.MeshBasicMaterial).opacity = .4 + Math.sin(t) * .12;
  }));
  useEffect(() => () => { foams.forEach(f => f.dispose()); shallow.dispose(); }, [foams, shallow]);
  return <group>
    {/* On the globe every island shares the globe's own shallows, whatever the time of day of its close-up. */}
    <mesh geometry={shallow}><meshStandardMaterial color={ground ? '#BFEAE3' : mood.shallow} roughness={.7} transparent opacity={.9} depthWrite={false} /></mesh>
    {foams.map((geometry, i) => <mesh key={i} userData={live} ref={el => { if (el) foamRefs.current[i] = el; }} geometry={geometry}><meshBasicMaterial color={mood.foam} transparent opacity={.4} depthWrite={false} toneMapped={false} /></mesh>)}
  </group>;
}

/** The open sea of a close-up. */
function Sea() {
  const { mood } = useScene();
  // The sea disc thins out towards its rim so it melts into the haze instead of ending in an edge.
  const fade = useMemo(() => {
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 128;
    const g = canvas.getContext('2d')!, gradient = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gradient.addColorStop(0, '#fff'); gradient.addColorStop(.6, '#fff'); gradient.addColorStop(1, '#000');
    g.fillStyle = gradient; g.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(canvas);
  }, []);
  useEffect(() => () => fade.dispose(), [fade]);
  return <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -.02, 0]}><circleGeometry args={[12, 64]} /><meshStandardMaterial color={mood.water} roughness={.55} metalness={.05} transparent alphaMap={fade} depthWrite={false} /></mesh>;
}

function Tiers({ design }: { design: IslandDesign }) {
  const { ground } = useScene();
  // On the globe the cliffs reach deeper, so the bent island never shows a gap above the sea.
  const floor = ground ? -1.2 : undefined;
  const geometries = useMemo(() => [
    ...(design.beach ? [{ geometry: tierGeometry({ outline: design.beach, top: .07, grass: sand }, 3, design.mood.rocks, floor ?? -.45, ground), delay: 0 }] : []),
    ...design.tiers.map((tier, i) => ({ geometry: tierGeometry(tier, 11 + i, design.mood.rocks, floor, ground), delay: .12 + i * .16 })),
  ], [design, ground, floor]);
  useEffect(() => () => geometries.forEach(g => g.geometry.dispose()), [geometries]);
  return <>{geometries.map(({ geometry, delay }, i) => <Pop key={i} delay={delay} rise={1.2}><mesh geometry={geometry} castShadow receiveShadow><meshStandardMaterial vertexColors flatShading roughness={1} /></mesh></Pop>)}</>;
}

/** A destination building: a breathing beacon above it, its name only on hover or when its link is focused. */
function Destination({ prop, label, lit, onLight, children, height }: { prop: Prop; label: string; lit: boolean; onLight: (href: string | null) => void; height: number; children: ReactNode }) {
  const group = useRef<THREE.Group>(null);
  useFrame((_, delta) => { if (group.current) group.current.position.y = THREE.MathUtils.damp(group.current.position.y, lit ? .07 : 0, 10, delta); });
  useEffect(() => { if (lit) document.body.style.cursor = 'pointer'; return () => { document.body.style.cursor = ''; }; }, [lit]);
  return <group ref={group}
    onPointerOver={e => { e.stopPropagation(); onLight(prop.href!); }} onPointerOut={() => onLight(null)}
    onClick={e => { e.stopPropagation(); if (e.delta < 6) window.location.assign(prop.href!); }}>
    {children}
    <Html position={[0, height, 0]} center zIndexRange={[20, 0]} pointerEvents="none">
      <div className={`island-beacon ${lit ? 'lit' : ''}`}><i /><span>{label}</span></div>
    </Html>
  </group>;
}

/**
 * Continues the globe's dive: starts nearly straight overhead, descends and tilts into a 32° view, then orbits slowly.
 * When leaving, flies back up overhead. Frames the island left of centre on wide screens.
 */
function Rig({ focus, leaving }: { focus: number; leaving: boolean }) {
  const { still, mood, timing } = useScene();
  const camera = useThree(s => s.camera) as THREE.PerspectiveCamera;
  const scene = useThree(s => s.scene);
  const size = useThree(s => s.size);
  const [landed, setLanded] = useState(still);
  const aspect = size.width / size.height;
  const wide = aspect > 1.1;
  // Narrow screens see little sideways: widen the lens and step back, and push the haze back by the same amount.
  const distance = wide ? 13.5 : 13.5 + (1.1 - aspect) * 16;
  useEffect(() => {
    camera.fov = wide ? 30 : 42;
    camera.updateProjectionMatrix();
    if (scene.fog instanceof THREE.Fog) { scene.fog.near = mood.fogRange[0] + distance - 13.5; scene.fog.far = mood.fogRange[1] + distance - 13.5; }
  }, [camera, scene, wide, distance, mood]);
  const path = useMemo(() => {
    const elevation = 27 * Math.PI / 180;
    // Spherical coordinates around the focus point: radius, polar angle from straight up, azimuth.
    return { from: new THREE.Spherical(distance * 1.7, .12, .75 - .5), to: new THREE.Spherical(distance, Math.PI / 2 - elevation, .75) };
  }, [distance]);
  const place = (s: THREE.Spherical) => camera.position.setFromSpherical(s).add(new THREE.Vector3(0, focus, 0));
  useEffect(() => {
    // Island a little right of and below centre: room for the title on the left and a band of hazy sky on top.
    camera.setViewOffset(size.width, size.height, wide ? -size.width * .1 : 0, wide ? -size.height * .05 : size.height * .1, size.width, size.height);
    return () => camera.clearViewOffset();
  }, [camera, size, wide]);
  const exit = useRef<{ start: number; from: THREE.Spherical } | null>(null);
  const rewind = () => { setLanded(still); exit.current = null; place(still ? path.to : path.from); camera.lookAt(0, focus, 0); };
  useEffect(rewind, [camera, still, path, focus]); // eslint-disable-line react-hooks/exhaustive-deps
  const seen = useRef<number | null>(null);
  const between = (a: THREE.Spherical, b: THREE.Spherical, e: number) => new THREE.Spherical(THREE.MathUtils.lerp(a.radius, b.radius, e), THREE.MathUtils.lerp(a.phi, b.phi, e), THREE.MathUtils.lerp(a.theta, b.theta, e));
  useFrame(({ clock }) => {
    // Each visit starts again from overhead; a scene kept ready between visits is rewound.
    const start = startOf(timing);
    if (start !== seen.current) { seen.current = start; rewind(); return; }
    if (leaving) {
      if (still) return;
      exit.current ??= { start: clock.elapsedTime, from: new THREE.Spherical().setFromVector3(camera.position.clone().sub(new THREE.Vector3(0, focus, 0))) };
      const t = Math.min(1, (clock.elapsedTime - exit.current.start) / .9);
      place(between(exit.current.from, path.from, t * t * (3 - 2 * t)));
      camera.lookAt(0, focus, 0);
      return;
    }
    if (landed) return;
    const t = Math.min(1, elapsed(start) / 2.6), e = 1 - (1 - t) ** 3;
    place(between(path.from, path.to, e));
    camera.lookAt(0, focus, 0);
    if (t >= 1) setLanded(true);
  });
  return <OrbitControls enabled={landed && !leaving} target={[0, focus, 0]} enablePan={false} minDistance={8} maxDistance={18} minPolarAngle={.75} maxPolarAngle={1.32} enableDamping autoRotate={landed && !leaving && !still} autoRotateSpeed={.25} />;
}

/** Reports once the first frame (and with it every shader) has been drawn. */
function Ready({ onReady }: { onReady?: () => void }) {
  const told = useRef(false);
  useFrame(() => { if (!told.current && onReady) { told.current = true; setTimeout(onReady, 0); } });
  return null;
}

/** Region landmarks for islands that have no close-up yet. */
function Observatory() {
  const { mood } = useScene();
  return <group>
    <mesh position={[0, .22, 0]} castShadow receiveShadow><cylinderGeometry args={[.27, .31, .44, 8]} />{mat(mood.plaster)}</mesh>
    <mesh position={[0, .44, 0]} castShadow><sphereGeometry args={[.28, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2]} />{mat('#DCE3EA')}</mesh>
    <mesh position={[0, .6, .12]} rotation={[.5, 0, 0]}><boxGeometry args={[.07, .2, .08]} />{mat('#3E4C46')}</mesh>
    <mesh position={[0, .2, .305]}><boxGeometry args={[.1, .1, .01]} />{glowMat('#FFE394', 1.4)}</mesh>
  </group>;
}

function Workshop() {
  const { mood } = useScene();
  return <group>
    <mesh position={[0, .2, 0]} castShadow receiveShadow><boxGeometry args={[.72, .4, .5]} />{mat(mood.plaster)}</mesh>
    {[-.18, .18].map(x => <mesh key={x} position={[x, .48, 0]} rotation={[0, 0, -.5]} castShadow><boxGeometry args={[.4, .05, .54]} />{mat(mood.roof)}</mesh>)}
    <mesh position={[.26, .6, -.12]} castShadow><boxGeometry args={[.08, .3, .08]} />{mat('#A8968A')}</mesh>
    <Smoke position={[.26, .76, -.12]} />
    <mesh position={[-.12, .16, .252]}><boxGeometry args={[.24, .26, .01]} />{mat('#6B4E3E')}</mesh>
    <mesh position={[.2, .24, .252]}><boxGeometry args={[.12, .1, .01]} />{glowMat('#FFE394', 1.4)}</mesh>
  </group>;
}

function Tent() {
  const { mood } = useScene();
  return <group>
    <mesh position={[0, .22, 0]} rotation={[0, Math.PI / 6, 0]} castShadow><coneGeometry args={[.34, .44, 3]} />{mat(mood.roof)}</mesh>
    <group position={[.42, 0, .22]}>
      {[0, 1].map(k => <mesh key={k} position={[0, .03, 0]} rotation={[0, k * 1.6, Math.PI / 2]}><cylinderGeometry args={[.02, .02, .2, 5]} />{mat('#6B4E3E')}</mesh>)}
      <mesh position={[0, .08, 0]}><icosahedronGeometry args={[.06, 0]} />{glowMat('#FFB85C', 3)}</mesh>
    </group>
  </group>;
}

function Archive() {
  const { mood } = useScene();
  return <group>
    <mesh position={[0, .05, 0]} receiveShadow><boxGeometry args={[.86, .1, .62]} />{mat(mood.rocks[0])}</mesh>
    <mesh position={[0, .27, -.06]} castShadow receiveShadow><boxGeometry args={[.7, .34, .4]} />{mat(mood.plaster)}</mesh>
    {[-.27, -.09, .09, .27].map(x => <mesh key={x} position={[x, .27, .2]} castShadow><cylinderGeometry args={[.03, .03, .34, 6]} />{mat(mood.plaster)}</mesh>)}
    <mesh position={[0, .47, 0]} castShadow><boxGeometry args={[.8, .06, .56]} />{mat(mood.roof)}</mesh>
    <mesh position={[0, .25, .141]}><boxGeometry args={[.16, .2, .01]} />{glowMat('#FFE394', 1.2)}</mesh>
  </group>;
}

function Beacon() {
  return <group>
    {[[0, .06, 0, .2], [.12, .05, .1, .12], [-.1, .05, .08, .1]].map(([x, y, z, r], i) => <mesh key={i} position={[x, y, z]} castShadow><dodecahedronGeometry args={[r, 0]} />{mat('#C9D6D6')}</mesh>)}
    <mesh position={[0, .45, 0]} castShadow><cylinderGeometry args={[.03, .04, .7, 5]} />{mat('#4A3A30')}</mesh>
    <mesh position={[0, .84, 0]}><boxGeometry args={[.12, .12, .12]} />{glowMat('#FFD27D', 3)}</mesh>
  </group>;
}

const labelHeight: Record<string, number> = { house: 1.05, stall: .85, mailbox: .62, lighthouse: 2.05, windmill: 1.45, observatory: .9, workshop: .95, tent: .6, archive: .7, beacon: 1.05 };
// Ambient life by time of day.
const daytime = new Set(['living', 'workbench', 'hobby', 'spark']);
const misty = new Set(['growth', 'archive', 'exploration']);
const shapes: Record<string, () => ReactNode> = { house: House, stall: Stall, garden: Garden, mailbox: Mailbox, boat: Boat, bench: Bench, lighthouse: Lighthouse, windmill: Windmill, flag: Flag, observatory: Observatory, workshop: Workshop, tent: Tent, archive: Archive, beacon: Beacon };

/** The island itself — terraces, shore, rocks, trees and buildings — shared by the close-up and the globe. */
const IslandBody = memo(function IslandBody({ design, labels, lit = null, onLight }: { design: IslandDesign; labels?: Record<string, string>; lit?: string | null; onLight?: (href: string | null) => void }) {
  const { mood } = design;
  const rocks = useMemo(() => { const rand = random(5); return design.rocks.map(r => ({ ...r, color: mood.rocks[Math.floor(rand() * mood.rocks.length)], spin: [rand() * 3, rand() * 3, rand() * 3] as [number, number, number] })); }, [design, mood]);
  const at = (p: Point, lift = 0): [number, number, number] => [p[0], heightAt(design, p) + lift, p[1]];
  const find = (kind: string) => design.props.find(p => p.kind === kind);
  const house = find('house'), stall = find('stall');
  return <>
    <Shore design={design} />
    <Tiers design={design} />
    {house && stall && <Pop delay={1.9}><Festoon from={at(stall.at, .55)} to={at(house.at, .5)} /></Pop>}
    {rocks.map((r, i) => <Pop key={`rock-${i}`} delay={.7 + i * .02} position={[r.at[0], r.y, r.at[1]]} rotation={r.spin}><mesh castShadow receiveShadow><dodecahedronGeometry args={[r.size, 0]} />{mat(r.color)}</mesh></Pop>)}
    {design.stones.map((p, i) => <Pop key={`stone-${i}`} delay={1 + i * .04} position={at(p, .01)}><mesh receiveShadow><cylinderGeometry args={[.11, .12, .03, 6]} />{mat('#EADFD2')}</mesh></Pop>)}
    {design.trees.map((tree, i) => <Pop key={`tree-${i}`} delay={.9 + Math.hypot(...tree.at) * .12 + (i % 5) * .03} position={at(tree.at)} rotation={[0, i * 1.7, 0]}>{tree.kind === 'pine' ? <PineTree {...tree} /> : <RoundTree {...tree} />}</Pop>)}
    {design.props.map((prop, i) => {
      if (prop.kind === 'stairs') return <Pop key={i} delay={1.1} position={at(prop.at)} rotation={[0, prop.rotation, 0]}><Stairs prop={prop} design={design} lanterns={design.id === 'growth'} /></Pop>;
      if (prop.kind === 'dock') return <Pop key={i} delay={1.15} position={[prop.at[0], 0, prop.at[1]]} rotation={[0, prop.rotation, 0]}><Dock length={prop.length} deck={.16} /></Pop>;
      const Shape = shapes[prop.kind];
      const body = <group scale={prop.scale ?? 1}><Shape /></group>;
      return <Pop key={i} delay={1.25 + i * .09} position={prop.kind === 'boat' ? [prop.at[0], 0, prop.at[1]] : at(prop.at)} rotation={[0, prop.rotation, 0]}>
        {prop.href && labels && onLight ? <Destination prop={prop} label={labels[prop.href] ?? prop.href} lit={lit === prop.href} onLight={onLight} height={(labelHeight[prop.kind] ?? .8) * (prop.scale ?? 1)}>{body}</Destination> : body}
      </Pop>;
    })}
  </>;
});

const sun = new THREE.Vector3(...sunDirection);
/** An island standing on the globe: already grown, lit by the globe's own lights, bent over the sphere. */
export function GlobeIsland({ design, ground }: { design: IslandDesign; ground: Ground }) {
  const value = useMemo(() => ({ still: false, mood: design.mood, grown: true, lights: false, ground }), [design, ground]);
  const root = useRef<THREE.Group>(null);
  useLayoutEffect(() => {
    const group = root.current!;
    // On the night side every window and lantern also gets a soft halo, so lit buildings read from the globe's distance.
    const spots = nightLights(group, sun);
    const undo = bake(group);
    if (!spots.length) return undo;
    const geometry = new THREE.BufferGeometry().setFromPoints(spots.map(s => s.at));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(spots.flatMap(s => s.color.clone().multiplyScalar(s.night * 1.3).toArray()), 3));
    const material = new THREE.PointsMaterial({ size: .8, map: glowDisc(), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
    const halos = new THREE.Points(geometry, material);
    halos.raycast = () => {};
    // Halos are sized for the globe's distance; a dive fades them out before they balloon around the camera.
    halos.onBeforeRender = (_, __, camera) => { material.opacity = THREE.MathUtils.smoothstep(camera.position.length(), 6, 8.5); };
    group.add(halos);
    return () => { group.remove(halos); geometry.dispose(); material.dispose(); undo(); };
  }, [design, ground]);
  return <Scene.Provider value={value}><group ref={root}><IslandBody design={design} /></group></Scene.Provider>;
}

/**
 * `playing` false keeps the scene built but unseen and idle (one frame drawn, so shaders are compiled before the visit);
 * turning it on starts the visit's animations from their beginning.
 */
export default function Island({ regionId, labels, lit, onLight, playing = true, leaving = false, onReady }: { regionId: string; labels: Record<string, string>; lit: string | null; onLight: (href: string | null) => void; playing?: boolean; leaving?: boolean; onReady?: () => void }) {
  const design = useMemo(() => islandDesigns[regionId](), [regionId]);
  const { mood } = design;
  const [still, setStill] = useState(false);
  useEffect(() => { setStill(window.matchMedia('(prefers-reduced-motion: reduce)').matches); }, []);
  const timing = useRef({ start: null as number | null });
  useEffect(() => { timing.current.start = playing ? performance.now() : null; }, [playing]);
  const value = useMemo(() => ({ still, mood, timing }), [still, mood]);
  const focus = Math.max(...design.tiers.map(t => t.top)) * .4;
  const lookout = design.props.find(p => p.kind === 'lighthouse' || p.kind === 'tent');
  return <Scene.Provider value={value}>
    <Canvas frameloop={playing ? 'always' : 'demand'} shadows dpr={[1, 1.5]} camera={{ fov: 30, near: .1, far: 120 }} className="island-canvas" onPointerMissed={() => onLight(null)}>
      <fog attach="fog" args={[mood.fog, ...mood.fogRange]} />
      <hemisphereLight args={mood.hemisphere} />
      <directionalLight position={mood.key.position} color={mood.key.color} intensity={mood.key.intensity} castShadow shadow-mapSize={[2048, 2048]} shadow-bias={-.0004} shadow-normalBias={.03}
        shadow-camera-left={-7} shadow-camera-right={7} shadow-camera-top={7} shadow-camera-bottom={-7} shadow-camera-near={1} shadow-camera-far={40} />
      <Sea />
      <IslandBody design={design} labels={labels} lit={lit} onLight={onLight} />
      {daytime.has(regionId) && <Clouds />}
      {misty.has(regionId) && <Mist />}
      {lookout && <Birds center={[lookout.at[0], heightAt(design, lookout.at) + .9, lookout.at[1]]} />}
      <Rig focus={focus} leaving={leaving} />
      <Ready onReady={onReady} />
    </Canvas>
  </Scene.Provider>;
}
