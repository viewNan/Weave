'use client';
import { useEffect, useRef, useState } from 'react';
import { useLanguage } from '../../../shared/i18n/LanguageProvider';
import { placeHint, tourSteps } from '../tour';

const doneKey = 'demo-tour-done', restartEvent = 'demo-tour-restart';
const pad = 6;
type View = { step: number; label: string; left: number; top: number; width: number; height: number };

export function restartTour() {
  try { localStorage.removeItem(doneKey); } catch {}
  window.dispatchEvent(new Event(restartEvent));
}

/** The furthest step whose target can be clicked right now, so a visitor who jumps ahead gets the matching hint
 *  and nothing is pointed at while the camera dives or a dialog is open. */
function findTarget() {
  for (let step = tourSteps.length - 1; step >= 0; step--) {
    for (const element of document.querySelectorAll<HTMLElement>(`[data-tour="${tourSteps[step].id}"]`)) {
      const box = element.getBoundingClientRect();
      if (!box.width) continue;
      const hit = document.elementFromPoint((box.left + box.right) / 2, (box.top + box.bottom) / 2);
      if (hit && element.contains(hit)) return { step, element, box };
    }
  }
  return null;
}

/** Brings a target that sits outside the screen into view, such as a region further along the phone's sideways list. */
function revealTarget(revealed: Set<string>) {
  for (const { id } of [...tourSteps].reverse()) {
    const element = document.querySelector<HTMLElement>(`[data-tour="${id}"]`), box = element?.getBoundingClientRect();
    if (!element || !box?.width) continue;
    const x = (box.left + box.right) / 2, y = (box.top + box.bottom) / 2;
    if (!revealed.has(id) && (x < 0 || y < 0 || x > window.innerWidth || y > window.innerHeight)) { revealed.add(id); element.scrollIntoView({ block: 'center', inline: 'center' }); }
    return;
  }
}

/** Points at the next thing to click, from the planet to the first quiz question. Demo build only. */
export default function DemoTour() {
  const { t } = useLanguage();
  const [running, setRunning] = useState(false);
  const [view, setView] = useState<View | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const hint = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try { setRunning(localStorage.getItem(doneKey) !== '1'); } catch { setRunning(true); }
    const restart = () => setRunning(true);
    window.addEventListener(restartEvent, restart);
    return () => window.removeEventListener(restartEvent, restart);
  }, []);

  function finish() { setRunning(false); try { localStorage.setItem(doneKey, '1'); } catch {} }

  useEffect(() => {
    if (!running) { setView(null); return; }
    const revealed = new Set<string>(); // Once each, so the visitor can still scroll away.
    const follow = () => {
      const found = findTarget();
      if (!found) revealTarget(revealed);
      const next = found && { step: found.step, label: found.element.textContent?.trim() ?? '', left: Math.round(found.box.left), top: Math.round(found.box.top), width: Math.round(found.box.width), height: Math.round(found.box.height) };
      setView(previous => JSON.stringify(previous) === JSON.stringify(next) ? previous : next);
    };
    // Clicking the last target starts the quiz, which ends the tour.
    const click = (event: MouseEvent) => { if (event.target instanceof Element && event.target.closest(`[data-tour="${tourSteps[tourSteps.length - 1].id}"]`)) finish(); };
    follow();
    const timer = setInterval(follow, 200);
    window.addEventListener('resize', follow);
    window.addEventListener('scroll', follow, true);
    document.addEventListener('click', click, true);
    return () => { clearInterval(timer); window.removeEventListener('resize', follow); window.removeEventListener('scroll', follow, true); document.removeEventListener('click', click, true); };
  }, [running]);

  const text = view ? t(tourSteps[view.step].text, view.label) : '';
  useEffect(() => { if (hint.current) setSize({ width: hint.current.offsetWidth, height: hint.current.offsetHeight }); }, [text]);

  if (!view) return null;
  const ring = { left: view.left - pad, top: view.top - pad, right: view.left + view.width + pad, bottom: view.top + view.height + pad };
  const place = placeHint(ring, size, { width: window.innerWidth, height: window.innerHeight });
  return <div className={`demo-tour demo-tour-${tourSteps[view.step].id}`} key={view.step}>
    <div className="demo-tour-ring" aria-hidden="true" style={{ left: ring.left, top: ring.top, width: ring.right - ring.left, height: ring.bottom - ring.top }} />
    <div className="demo-tour-hint" ref={hint} style={{ ...place, visibility: size.width ? 'visible' : 'hidden' }}>
      <p role="status">{text}</p>
      <div><span>{view.step + 1} / {tourSteps.length}</span><button type="button" onClick={finish}>{t('跳过引导')}</button></div>
    </div>
  </div>;
}
