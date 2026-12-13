'use client';
import { LanguageSwitcher, useLanguage } from '../shared/i18n/LanguageProvider';

import dynamic from 'next/dynamic';
import { ArrowLeft, ArrowRight, Lock } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { regions } from '../lib/world';
import { demoMode, shownInBuild } from '../shared/demo';
import { hasIsland, islandMood } from '../lib/islands';
import { restartTour } from '../features/demo/ui/DemoTour';

const Planet = dynamic(() => import('../components/Planet'), {
  ssr: false,
  loading: PlanetLoading,
});

const loadIsland = () => import('../components/Island');
const Island = dynamic(loadIsland, { ssr: false });

const islandFromHash = (hash: string) => {
  const id = /^#island-([a-z]+)$/.exec(hash)?.[1];
  return id && hasIsland(id) ? id : null;
};

// The region whose island leads to the quiz; the demo tour starts here.
const tourRegion = regions.find(region => region.destinations.some(destination => destination.href === '/console/practice'))?.id;

const number = (i: number) => String(i + 1).padStart(2, '0');

export default function Home() {
  const { t } = useLanguage();

  const [paused, setPaused] = useState(false);
  const [active, setActive] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [reset, setReset] = useState(0);
  // Island close-up. `scene` is the island built in the background, kept ready (and unseen) so a visit starts without a stall;
  // `island` is the one being visited, `shown` fades its layer in, `leaving` flies its camera back up, `dive` drops the globe camera.
  const [scene, setScene] = useState<string | null>(null);
  const [island, setIsland] = useState<string | null>(null);
  const [shown, setShown] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [dive, setDive] = useState(false);
  // The globe keeps drawing (and diving) until the island has fully faded in over it; only then does it rest.
  const [covered, setCovered] = useState(false);
  // The homepage steps aside as soon as a visit is chosen, even while a scene is still being built.
  const [away, setAway] = useState(false);
  const [lit, setLit] = useState<string | null>(null);
  const current = useRef<string | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  // The island whose scene has drawn its first frame, and a dive waiting for that to happen.
  const ready = useRef<string | null>(null);
  const waiting = useRef<(() => void) | null>(null);
  // A globe turn waiting for its island to be built.
  const turn = useRef<{ id: string; start: () => void; timer: ReturnType<typeof setTimeout> } | null>(null);

  // One continuous zoom: the homepage steps aside, the globe camera dives at the region, and the island dissolves in over it.
  const transition = useCallback((id: string | null, instant = false) => {
    if (id === current.current) return;
    timers.current.forEach(clearTimeout);
    timers.current = [];
    const later = (ms: number, run: () => void) => timers.current.push(setTimeout(run, ms));
    const still = instant || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    current.current = id;
    waiting.current = null;
    if (turn.current) { clearTimeout(turn.current.timer); turn.current = null; }
    setLit(null);
    if (id) {
      setScene(id);
      setLeaving(false);
      if (still) { setSelected(id); setAway(true); setDive(true); setIsland(id); setShown(true); setCovered(true); return; }
      // Everything starts moving together once the scene is ready: the homepage steps aside, the globe turns and dives.
      const begin = () => {
        waiting.current = null;
        setSelected(id);
        setAway(true);
        setDive(true);
        // Start the island and fade its layer in (0.75s) in one commit; the globe keeps diving underneath until the island
        // fully covers it, so its motion never freezes behind the dissolve.
        later(520, () => { setIsland(id); setShown(true); });
        later(520 + 800, () => setCovered(true));
      };
      // A scene not built yet (a click right after pointing) is built before anything moves, so the short wait reads as
      // the click's delay rather than a stutter in the motion. Never wait longer than 0.8s.
      if (ready.current === id) begin();
      else { waiting.current = begin; later(800, () => waiting.current?.()); }
    } else {
      setCovered(false);
      if (still) { setIsland(null); setShown(false); setDive(false); setAway(false); return; }
      setLeaving(true);
      later(250, () => { setShown(false); setDive(false); setAway(false); });
      later(950, () => { setIsland(null); setLeaving(false); });
    }
  }, []);

  const go = useCallback((id: string | null) => {
    window.history.pushState(null, '', id ? `#island-${id}` : window.location.pathname + window.location.search);
    transition(id);
  }, [transition]);

  // Pointing at or picking a region builds its island out of sight, so going in only has to start it.
  const prepare = useCallback((id: string | null) => {
    if (id && hasIsland(id) && !current.current && !island) setScene(id);
  }, [island]);
  const point = useCallback((id: string | null) => { setActive(id); prepare(id); }, [prepare]);
  // The index turns the globe to a region; clicking its island on the globe (or the row's enter button) goes in.
  // Building a scene stalls a frame, so the globe turns once the island is built (at most 0.8s later), not during the turn.
  const pick = useCallback((id: string | null) => {
    if (turn.current) clearTimeout(turn.current.timer);
    turn.current = null;
    if (!id || !hasIsland(id) || ready.current === id || current.current || island) { setSelected(id); return; }
    prepare(id);
    const start = () => { if (turn.current) clearTimeout(turn.current.timer); turn.current = null; setSelected(id); };
    turn.current = { id, start, timer: setTimeout(start, 800) };
  }, [prepare, island]);
  const enter = useCallback((id: string | null) => {
    if (id && hasIsland(id)) go(id); else setSelected(null);
  }, [go]);

  useEffect(() => {
    transition(islandFromHash(window.location.hash), true);
    const sync = () => transition(islandFromHash(window.location.hash));
    window.addEventListener('popstate', sync);
    return () => { window.removeEventListener('popstate', sync); timers.current.forEach(clearTimeout); if (turn.current) clearTimeout(turn.current.timer); };
  }, [transition]);

  // Fetch the close-up code while the page is idle.
  useEffect(() => {
    if ('requestIdleCallback' in window) { const id = requestIdleCallback(() => void loadIsland(), { timeout: 3000 }); return () => cancelIdleCallback(id); }
    const id = setTimeout(() => void loadIsland(), 1500);
    return () => clearTimeout(id);
  }, []);

  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setPaused(preference.matches);
    update();
    preference.addEventListener('change', update);
    return () => preference.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    if (!selected && !island) return;
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') { if (island) go(null); else setSelected(null); } };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [selected, island, go]);

  const visiting = regions.find((region) => region.id === island);
  const built = regions.find((region) => region.id === scene);
  const mood = scene ? islandMood(scene) : null;
  // Stable between renders so the island scene is not rebuilt on every state change of the page.
  const labels = useMemo(() => Object.fromEntries((built?.destinations ?? []).map((d) => [d.href, t(d.label)])), [built, t]);

  return (
    <main className={`planet-home ${away ? 'is-diving' : ''}`} id="planet">
      <div className="planet-halo" aria-hidden="true" />

      <header className="planet-header" aria-hidden={island ? true : undefined}>
        <a className="planet-brand" href="/" aria-label={t("返回 Weave 世界")}>weave<b /></a>
        <nav className="planet-tools">
          <LanguageSwitcher />
          <a href="/console">{t("控制台")}</a>
          {shownInBuild("/console/notifications") && <a href="/console/notifications" aria-label={t("打开通知设置")}>{t("通知设置")}</a>}
        </nav>
      </header>

      <section className="planet-stage" aria-label={t("个人世界地图")} aria-hidden={island ? true : undefined}>
        <div className="planet-viewport">
          <Planet paused={paused} active={active} selected={selected} dive={dive} hidden={covered} onHover={point} onSelect={enter} reset={reset} />
        </div>

        <div className="planet-colophon">
          <small className="planet-kicker">{t("PERSONAL PLANET")}</small>
          <h1>{t("织界")}</h1>
          <p>{t("一个由知识、计划和好奇心组成的小世界。")}</p>
          {demoMode && <p className="planet-guide"><button type="button" onClick={() => { setSelected(null); restartTour(); }}>{t("查看使用引导")}<ArrowRight size={13} aria-hidden="true" /></button></p>}
          <nav className="planet-index" aria-label={t("世界区域导航")} onPointerLeave={() => setActive(null)}>
            <ol>
              {regions.map((region, i) => (
                <li key={region.id} className={`${active === region.id ? 'active' : ''} ${selected === region.id ? 'selected' : ''} ${region.destinations.length ? 'charted' : 'uncharted'}`}>
                  <button
                    type="button"
                    onClick={() => pick(region.id)}
                    onPointerEnter={() => point(region.id)}
                    onFocus={() => point(region.id)}
                    onBlur={() => setActive(null)}
                  >
                    <span>{number(i)}</span><b data-tour={region.id === tourRegion ? 'region' : undefined}>{t(region.name)}</b><i aria-hidden="true" />
                  </button>
                  {selected === region.id && !away && (
                    <button type="button" className="planet-enter" data-tour={region.id === tourRegion ? 'enter' : undefined} onClick={() => go(region.id)} aria-label={`${t("进入")} ${t(region.name)}`}>
                      {t("进入")}<ArrowRight size={13} aria-hidden="true" />
                    </button>
                  )}
                </li>
              ))}
            </ol>
          </nav>
        </div>

        <div className="planet-controls">
          <span>{t("↔　拖动探索　·　点击进入")}</span>
          <button aria-label={paused ? t("继续旋转") : t("暂停旋转")} onClick={() => setPaused(!paused)}>{paused ? '▷' : 'Ⅱ'}</button>
          <button aria-label={t("重置地球视角")} onClick={() => { setSelected(null); setReset(reset + 1); }}>↺</button>
        </div>
      </section>

      {scene && built && mood && (
        <section
          className={`island-layer ${shown ? 'shown' : ''} ${visiting ? 'visiting' : ''} ${leaving ? 'leaving' : ''}`}
          aria-label={t(built.name)}
          aria-hidden={visiting ? undefined : true}
          inert={!visiting}
          style={{ '--sky-top': mood.sky[0], '--sky-mid': mood.sky[1], '--sky-low': mood.sky[2], '--ink': mood.ink } as CSSProperties}
        >
          <div className={`island-sky island-sky-${scene}`} aria-hidden="true" />
          <Island
            key={scene}
            regionId={scene}
            playing={!!visiting}
            onReady={() => { ready.current = scene; waiting.current?.(); if (turn.current?.id === scene) turn.current.start(); }}
            leaving={leaving}
            lit={lit}
            onLight={setLit}
            labels={labels}
          />
          {visiting && <>
            <button type="button" className="island-back" autoFocus onClick={() => go(null)}>
              <ArrowLeft size={15} aria-hidden="true" />{t("回到星球")}
            </button>
            <div className="island-colophon">
              <small>{visiting.symbol}　{t("区域")} · {number(regions.indexOf(visiting))}</small>
              <h2>{t(visiting.name)}</h2>
              <p>{t(visiting.description)}</p>
              {!visiting.destinations.length && <p className="island-empty">{t("尚未开拓——留给以后的新东西。")}</p>}
              <ul onPointerLeave={() => setLit(null)}>
                {visiting.destinations.map((destination, i) => (
                  <li key={destination.href} style={{ '--i': i } as CSSProperties}>
                    <a
                      href={destination.href}
                      className={lit === destination.href ? 'lit' : ''}
                      onPointerEnter={() => setLit(destination.href)}
                      onFocus={() => setLit(destination.href)}
                      onBlur={() => setLit(null)}
                    >
                      <span data-tour={destination.href === '/console/practice' ? 'quiz' : undefined}>{t(destination.label)}</span><small>{t(destination.note)}</small>
                      {!demoMode && destination.href.startsWith('/console') && <Lock size={11} aria-label={t("需要登录")} role="img" />}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
            <p className="island-hint" aria-hidden="true">{visiting.destinations.length ? t("↔　拖动环顾　·　点击建筑进入") : t("↔　拖动环顾")}</p>
          </>}
        </section>
      )}
    </main>
  );
}

function PlanetLoading() {
  const { t } = useLanguage();
  return <div className="scene-fallback">{t("正在唤醒你的世界…")}</div>;
}
