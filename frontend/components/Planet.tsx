'use client';

import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { Component, memo, useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import * as THREE from 'three';
import { regions, landmasses, focusDirection, type Landmass, type Region } from '../lib/world';
import { orientation } from '../lib/terrain';
import { landDesign, globeFrame, globeRadius, coastOf, oceanGeometry, sunDirection } from '../lib/islands';
import { GlobeIsland } from './Island';
import { useLanguage } from '../shared/i18n/LanguageProvider';

// A press that moved further than this many pixels was a drag, not a click.
const clicked = (e: ThreeEvent<MouseEvent>) => e.delta < 6;

/** A landmass as a miniature island: the same model as its close-up, bent over the sphere; its whole coast lights up on hover. */
// Memoised: a hover or a click re-renders only the islands whose highlight changes, not every tree on the globe.
const Land = memo(function Land({ piece, region, active, onHover, onSelect }: { piece: Landmass; region: Region; active: boolean; onHover: (id: string | null) => void; onSelect: (id: string | null) => void }) {
  const design = useMemo(() => landDesign(piece, region), [piece, region]);
  const frame = useMemo(() => globeFrame(piece, design), [piece, design]);
  const ground = useMemo(() => ({ bend: frame.bend, tilt: frame.tilt, relief: frame.relief }), [frame]);
  const quaternion = useMemo(() => orientation(piece), [piece]);
  const coast = useMemo(() => {
    const outline = coastOf(design);
    const cx = outline.reduce((s, p) => s + p[0], 0) / outline.length, cz = outline.reduce((s, p) => s + p[1], 0) / outline.length;
    const curve = new THREE.CatmullRomCurve3(outline.map(([x, z]) => new THREE.Vector3(...frame.bend(cx + (x - cx) * 1.04, .03, cz + (z - cz) * 1.04))), true);
    return [new THREE.TubeGeometry(curve, outline.length * 2, .045 / frame.unit, 5, true), new THREE.TubeGeometry(curve, outline.length * 2, .016 / frame.unit, 4, true)];
  }, [design, frame]);
  useEffect(() => () => coast.forEach(g => g.dispose()), [coast]);
  const glow = useRef<THREE.MeshBasicMaterial>(null);
  useFrame(({ clock }) => { if (glow.current) glow.current.opacity = .38 + Math.sin(clock.elapsedTime * 3.2) * .14; });
  return <group quaternion={quaternion} onPointerOver={e => { e.stopPropagation(); onHover(region.id); }} onPointerOut={() => onHover(null)} onClick={e => { e.stopPropagation(); if (clicked(e)) onSelect(region.id); }}>
    <group position={[0, 0, globeRadius]} rotation={[Math.PI / 2, 0, 0]} scale={frame.unit}>
      <GlobeIsland design={design} ground={ground} />
      {active && <>
        <mesh geometry={coast[0]}><meshBasicMaterial ref={glow} color="#FF9558" transparent opacity={.4} depthWrite={false} /></mesh>
        <mesh geometry={coast[1]}><meshBasicMaterial color="#FFE7CC" /></mesh>
      </>}
    </group>
  </group>;
});

/** How far from the centre the dive stops: just above the region's island, however tall it stands. */
const diveDistance = Object.fromEntries(landmasses.filter(p => p.main).map(piece => {
  const design = landDesign(piece, regions.find(r => r.id === piece.regionId)!);
  const frame = globeFrame(piece, design);
  return [piece.regionId, globeRadius + (Math.max(...design.tiers.map(t => t.top)) * frame.relief + 1.4) * frame.unit + .9];
}));

/**
 * The atmosphere: the back of a slightly larger shell, brightest just outside the planet's rim and fading to nothing at
 * its own edge, so the glow has no hard outline.
 */
const rimVertex = `varying vec3 vNormal; varying vec3 vView;
  void main() { vec4 p = modelViewMatrix * vec4(position, 1.0); vNormal = normalize(normalMatrix * normal); vView = normalize(-p.xyz); gl_Position = projectionMatrix * p; }`;
const atmosphere = new THREE.ShaderMaterial({
  uniforms: { tint: { value: new THREE.Color('#9FD6F2') } },
  vertexShader: rimVertex,
  fragmentShader: `uniform vec3 tint; varying vec3 vNormal; varying vec3 vView;
    void main() { float facing = abs(dot(normalize(vNormal), normalize(vView))); gl_FragColor = vec4(tint, pow(smoothstep(0.0, 0.36, facing), 2.2) * 0.42); }`,
  side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
});
/** Light scattering over the sea near the planet's edge, so the ocean melts into the atmosphere instead of ending in a line. */
const scatter = new THREE.ShaderMaterial({
  uniforms: { tint: { value: new THREE.Color('#A8DCF8') } },
  vertexShader: rimVertex,
  fragmentShader: `uniform vec3 tint; varying vec3 vNormal; varying vec3 vView;
    void main() { float facing = clamp(dot(normalize(vNormal), normalize(vView)), 0.0, 1.0); gl_FragColor = vec4(tint, pow(1.0 - facing, 3.5) * 0.26); }`,
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
});
const ocean = oceanGeometry();
// The first view looks at the day side between Living and the Spark Islands, with night coming in over Research on the right.
const openingView = new THREE.Vector3(-.92, .25, .03).setLength(10.17).toArray();

/** Class boundaries cannot use hooks, so the translated fallback text lives in its own component. */
function SceneFallback({ lines }: { lines: string[] }) {
  const { t } = useLanguage();
  return <div className="scene-fallback">{lines.map((line, i) => <span key={line}>{i ? <br /> : null}{t(line)}</span>)}</div>;
}

class SceneBoundary extends Component<{ children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? <SceneFallback lines={["你的世界需要 WebGL 才能动起来。", "请换用已开启硬件加速的浏览器。"]} /> : this.props.children; }
}

/**
 * Day and night: the sun and the moon stay put in the world, so turning the globe carries regions from day into night.
 * Only the pale blue rim travels with the camera, to keep the far edge lifted off the page on either side.
 */
const rimFrom = new THREE.Vector3(1, -.3, -1).normalize();
const sunAt = new THREE.Vector3(...sunDirection).multiplyScalar(10), moonAt = sunAt.clone().negate();
function ViewLights() {
  const rim = useRef<THREE.DirectionalLight>(null);
  useFrame(({ camera }) => { rim.current?.position.copy(rimFrom).applyQuaternion(camera.quaternion).multiplyScalar(10); });
  return <>
    <ambientLight color="#B9C8E8" intensity={.45} />
    <directionalLight position={sunAt} color="#FFF2DE" intensity={3.4} />
    <directionalLight position={moonAt} color="#8EA6FF" intensity={1} />
    <directionalLight ref={rim} color="#CBE8FA" intensity={.9} />
  </>;
}

/**
 * Day and night on the page: the background brightens on the side the sun lights the globe from in the current view and
 * cools a little on the night side. The sun's direction seen from the camera places a warm glow around the globe (straight
 * behind it when the sun is in front of or behind the globe) and a faint blue shade opposite, as strong as the sun is
 * sideways or hidden behind the globe. Only transforms and opacity change, written when they move.
 */
const sunWorld = new THREE.Vector3(...sunDirection);
function Daylight({ glow, shade }: { glow: React.RefObject<HTMLDivElement | null>; shade: React.RefObject<HTMLDivElement | null> }) {
  const v = useMemo(() => ({ sun: new THREE.Vector3(), centre: new THREE.Vector3(), edge: new THREE.Vector3(), back: new THREE.Quaternion(), last: '' }), []);
  useFrame(({ camera, size }) => {
    if (!glow.current || !shade.current) return;
    const { sun, centre, edge, back } = v;
    sun.copy(sunWorld).applyQuaternion(back.copy(camera.quaternion).invert());
    centre.set(0, 0, 0).project(camera);
    edge.set(0, 1, 0).applyQuaternion(camera.quaternion).multiplyScalar(globeRadius).project(camera);
    const x = (centre.x + 1) / 2 * size.width, y = (1 - centre.y) / 2 * size.height, r = Math.abs(edge.y - centre.y) / 2 * size.height;
    const at = [x + sun.x * r * 1.3, y - sun.y * r * 1.3, x - sun.x * r * 1.5, y + sun.y * r * 1.5].map(Math.round);
    // With the sun behind the globe (camera space -z) the facing side is night: the glow dims to a corona and the shade shows.
    const behind = THREE.MathUtils.smoothstep(-sun.z, 0, .8);
    const lit = (1 - behind * .35).toFixed(2), dark = Math.min(1, Math.max(Math.hypot(sun.x, sun.y) * 1.2, behind * .6)).toFixed(2);
    const key = `${at} ${lit} ${dark}`;
    if (key === v.last) return;
    v.last = key;
    glow.current.style.transform = `translate(${at[0]}px, ${at[1]}px)`;
    glow.current.style.opacity = lit;
    shade.current.style.transform = `translate(${at[2]}px, ${at[3]}px)`;
    shade.current.style.opacity = dark;
  });
  return null;
}

/** Turns the camera around the globe until the selected region faces the viewer. */
function FocusCamera({ selected, dive, controls, cancel }: { selected: string | null; dive: boolean; controls: React.RefObject<ComponentRef<typeof OrbitControls> | null>; cancel: React.RefObject<boolean> }) {
  const camera = useThree(state => state.camera);
  const target = useRef<THREE.Vector3 | null>(null);
  const resting = useRef(0);
  useEffect(() => {
    cancel.current = false;
    if (!resting.current) resting.current = camera.position.length();
    if (!selected) { target.current = null; return; }
    // Diving flies the camera down towards the region, as the step into its island.
    target.current = new THREE.Vector3(...focusDirection(selected)).multiplyScalar(dive ? diveDistance[selected] : resting.current);
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { camera.position.copy(target.current); target.current = null; controls.current?.update(); }
  }, [selected, dive, camera, controls, cancel]);
  useFrame((_, delta) => {
    if (!target.current) return;
    if (cancel.current) { target.current = null; return; }
    const blend = 1 - Math.exp(-(dive ? 5 : 4) * delta);
    const distance = THREE.MathUtils.lerp(camera.position.length(), target.current.length(), blend);
    camera.position.lerp(target.current, blend).setLength(distance);
    controls.current?.update();
    if (camera.position.angleTo(target.current) < .004 && Math.abs(camera.position.length() - target.current.length()) < .01) target.current = null;
  });
  return null;
}

/**
 * The canvas fills the page so a dive never shows its edges. The globe is framed with a view offset instead:
 * right of the title on wide screens, filling the width in the upper half on narrow ones.
 */
function Frame() {
  const camera = useThree(state => state.camera) as THREE.PerspectiveCamera;
  const size = useThree(state => state.size);
  useEffect(() => {
    const aspect = size.width / size.height;
    const wide = aspect > 1.1;
    // Wide screens: a 37.2° lens shows the globe about 1.14 times larger than the old 42°.
    camera.fov = wide ? 37.2 : THREE.MathUtils.radToDeg(2 * Math.atan(.245 / aspect));
    camera.updateProjectionMatrix();
    camera.setViewOffset(size.width, size.height, wide ? -size.width * .18 : 0, wide ? -size.height * .025 : size.height * .12, size.width, size.height);
    return () => camera.clearViewOffset();
  }, [camera, size]);
  return null;
}

export default function Planet({ paused, active, selected, dive = false, hidden = false, onHover, onSelect, reset }: { paused: boolean; active: string | null; selected: string | null; dive?: boolean; hidden?: boolean; onHover: (id: string | null) => void; onSelect: (id: string | null) => void; reset: number }) {
  const cancelFocus = useRef(false);
  const controls = useRef<ComponentRef<typeof OrbitControls>>(null);
  useEffect(() => { controls.current?.reset(); }, [reset]);
  const [inside, setInside] = useState(false);
  const [resting, setResting] = useState(true);
  const dragging = useRef(false);
  const hover = useCallback((id: string | null) => { if (!dragging.current) onHover(id); }, [onHover]);
  const timeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const restAfterInteraction = () => {
    setResting(false);
    if (timeout.current) clearTimeout(timeout.current);
    timeout.current = setTimeout(() => setResting(true), 2200);
  };
  useEffect(() => () => { if (timeout.current) clearTimeout(timeout.current); }, []);
  const glow = useRef<HTMLDivElement>(null), shade = useRef<HTMLDivElement>(null);
  return <>
    <div className="planet-sky" aria-hidden="true"><div ref={shade} className="planet-nightside" /><div ref={glow} className="planet-sunlit" /></div>
    <div className={`planet-canvas ${active ? 'is-hovered' : ''}`} onPointerEnter={() => setInside(true)} onPointerLeave={() => { setInside(false); onHover(null); restAfterInteraction(); }}>
      <SceneBoundary><Canvas frameloop={hidden ? 'never' : 'always'} onPointerMissed={() => onSelect(null)} dpr={[1, 1.5]} camera={{ position: openingView, fov: 42 }} fallback={<SceneFallback lines={["此浏览器无法显示 3D。"]} />}>
        <ViewLights />
        <Daylight glow={glow} shade={shade} />
        <group rotation={[0, 0, -.12]}>
          <mesh geometry={ocean} onClick={e => { if (clicked(e)) onSelect(null); }}><meshStandardMaterial vertexColors flatShading roughness={.5} metalness={.03} /></mesh>
          <mesh scale={1.003} raycast={() => null} material={scatter}><sphereGeometry args={[2.5, 64, 48]} /></mesh>
          <mesh scale={1.065} raycast={() => null} material={atmosphere}><sphereGeometry args={[2.5, 64, 48]} /></mesh>
          {landmasses.map(piece => <Land key={piece.id} piece={piece} region={regions.find(r => r.id === piece.regionId)!} active={active === piece.regionId || selected === piece.regionId} onSelect={onSelect} onHover={hover} />)}
        </group>
        <OrbitControls ref={controls} enablePan={false} enableZoom={false} enableDamping dampingFactor={.06} rotateSpeed={.55} autoRotate={!paused && !inside && !active && !selected && resting} autoRotateSpeed={.32}
          onStart={() => { dragging.current = true; cancelFocus.current = true; setResting(false); onHover(null); if (timeout.current) clearTimeout(timeout.current); }}
          onEnd={() => { dragging.current = false; onHover(null); restAfterInteraction(); }} />
        <Frame />
        <FocusCamera selected={selected} dive={dive} controls={controls} cancel={cancelFocus} />
      </Canvas></SceneBoundary>
    </div>
  </>;
}
