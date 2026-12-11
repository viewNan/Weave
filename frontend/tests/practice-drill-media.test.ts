import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import test from 'node:test';
import { JsxEmit, ModuleKind, transpileModule } from 'typescript';
import * as helpers from '../features/practice/drill.ts';
import type { useDrill } from '../features/practice/ui/useDrill';

/** Minimal hook host to exercise browser resources without a DOM or new test dependency. */
function mountDrill(options: { japanese?: boolean; microphone?: () => Promise<unknown>; unsupported?: boolean; preferences?: helpers.DrillPreferences; storageError?: boolean; server?: boolean } = {}) {
  const slots: any[] = [], effects: { dependencies: unknown[]; cleanup?: () => void }[] = [];
  let cursor = 0, effectCursor = 0, disabled = false, inactive = false;
  const pending: (() => void)[] = [];
  const listeners = new Map<string, () => void>(), voiceListeners = new Map<string, () => void>();
  const timeouts = new Map<number, () => void>(), intervals = new Map<number, () => void>();
  let timerId = 0, cancels = 0, stoppedTracks = 0, revoked = 0, beeps = 0, audioClosed = 0, time = Date.now();
  const utterances: any[] = [], recorders: any[] = [];
  const stream = { getTracks: () => [{ stop: () => { stoppedTracks++; } }] };
  let voices = options.japanese === false ? [{ lang: 'en-US' }] : [{ lang: 'ja-JP' }];
  const speechSynthesis = { getVoices: () => voices, cancel: () => { cancels++; }, speak: (utterance: unknown) => utterances.push(utterance),
    addEventListener: (event: string, listener: () => void) => voiceListeners.set(event, listener), removeEventListener: (event: string) => voiceListeners.delete(event) };
  class Recorder {
    state = 'inactive'; mimeType = 'audio/browser-choice';
    onstop?: () => void; ondataavailable?: (event: { data: Blob }) => void;
    constructor() { recorders.push(this); }
    start() { this.state = 'recording'; }
    stop() { this.state = 'inactive'; }
    finish() { this.ondataavailable?.({ data: new Blob(['recording']) }); this.onstop?.(); }
  }
  class Audio {
    state = 'running'; currentTime = 0;
    resume() { return Promise.resolve(); }
    close() { audioClosed++; return Promise.resolve(); }
    createOscillator() { return { frequency: { value: 0 }, connect() {}, disconnect() {}, start() { beeps++; }, stop() {} }; }
    createGain() { return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {}, disconnect() {} }; }
  }
  const localStorage = { getItem: () => { if (options.storageError) throw new Error('storage denied'); return JSON.stringify(options.preferences ?? helpers.defaultDrillPreferences); }, setItem: (_key: string, _value: string) => {} };
  const document = { hidden: false, addEventListener: (event: string, listener: () => void) => listeners.set(event, listener), removeEventListener: (event: string) => listeners.delete(event) };
  const react = {
    useState(initial: unknown) {
      const index = cursor++;
      if (!(index in slots)) slots[index] = typeof initial === 'function' ? initial() : initial;
      return [slots[index], (value: unknown) => { slots[index] = typeof value === 'function' ? value(slots[index]) : value; }];
    },
    useRef(initial: unknown) { const index = cursor++; slots[index] ??= { current: initial }; return slots[index]; },
    useEffect(callback: () => (() => void) | undefined, dependencies?: unknown[]) {
      const index = effectCursor++, previous = effects[index];
      if (!previous || !dependencies || dependencies.some((value, offset) => value !== previous.dependencies[offset])) pending.push(() => {
        previous?.cleanup?.(); effects[index] = { dependencies: dependencies ?? [], cleanup: callback() };
      });
    },
  };
  const source = readFileSync(new URL('../features/practice/ui/useDrill.ts', import.meta.url), 'utf8');
  const compiled = transpileModule(source, { compilerOptions: { module: ModuleKind.CommonJS } }).outputText;
  const exports: { useDrill?: typeof useDrill } = {};
  runInNewContext(compiled, { exports, require: (name: string) => name === 'react' ? react : helpers,
    window: options.server ? undefined : { speechSynthesis }, navigator: { mediaDevices: options.unsupported ? undefined : { getUserMedia: options.microphone ?? (async () => stream) } },
    document, localStorage, MediaRecorder: Recorder, SpeechSynthesisUtterance: class { text: string; constructor(text: string) { this.text = text; } },
    Blob, DOMException, AudioContext: Audio, Date: { now: () => time }, URL: { createObjectURL: (blob: Blob) => { assert.equal(blob.type, 'audio/browser-choice'); return 'blob:test'; }, revokeObjectURL: () => { revoked++; } },
    setTimeout: (callback: () => void) => { const id = ++timerId; timeouts.set(id, callback); return id; }, clearTimeout: (id: number) => timeouts.delete(id),
    setInterval: (callback: () => void) => { const id = ++timerId; intervals.set(id, callback); return id; }, clearInterval: (id: number) => intervals.delete(id),
  });
  function render(flushEffects = true) {
    cursor = 0; effectCursor = 0;
    const result = exports.useDrill!('初めの質問。次の質問？', disabled, inactive);
    if (flushEffects) pending.splice(0).forEach(effect => effect());
    return result;
  }
  const firstRender = render(!options.server);
  return { render, firstRender, utterances, recorders, timeouts, intervals, stream,
    counts: () => ({ cancels, stoppedTracks, revoked, beeps, audioClosed }),
    elapse: (ms: number) => { time += ms; [...intervals.values()].forEach(callback => callback()); },
    disable: () => { disabled = true; inactive = true; render(); },
    busy: () => { disabled = true; render(); },
    hidden: () => { document.hidden = true; listeners.get('visibilitychange')?.(); },
    setJapanese: () => { voices = [{ lang: 'ja-JP' }]; voiceListeners.get('voiceschanged')?.(); },
    unmount: () => effects.forEach(effect => effect.cleanup?.()),
    listeners, voiceListeners };
}

test('speech requires Japanese voice, updates voices, queues chunks and starts countdown once', () => {
  const host = mountDrill({ japanese: false });
  host.render().play();
  assert.equal(host.utterances.length, 0);
  host.setJapanese(); host.render().play();
  assert.equal(host.utterances.length, 1);
  assert.equal(host.utterances[0].voice.lang, 'ja-JP');
  host.utterances[0].onend(); host.utterances[0].onend();
  assert.equal(host.utterances.length, 2);
  host.utterances[1].onend();
  assert.equal(host.render().countdown.phase, 'prep');
  assert.equal(host.timeouts.size, 0);
  host.hidden();
  assert.equal(host.render().countdown.phase, 'idle');
  assert.equal(host.intervals.size, 0);
  host.unmount();
  assert.equal(host.listeners.size + host.voiceListeners.size, 0);
});

test('missing onend watchdog completes, one-shot blocks replay and stale events cannot restart', () => {
  const host = mountDrill();
  host.render().configure({ blind: true, oneShot: true, rate: 1.2, preset: '5+60' });
  host.render().play();
  for (let index = 0; index < 2; index++) [...host.timeouts.values()][0]();
  assert.equal(host.render().countdown.phase, 'prep');
  host.render().play();
  assert.equal(host.utterances.length, 2);
  host.disable();
  host.utterances[1].onend();
  assert.equal(host.render().countdown.phase, 'idle');
  assert.equal(host.timeouts.size + host.intervals.size, 0);
  host.unmount();
});

test('countdown transition beeps, manual start and cleanup close audio resources', () => {
  const host = mountDrill();
  host.render().start(); host.render();
  host.elapse(5100);
  assert.equal(host.render().countdown.phase, 'speak');
  assert.equal(host.counts().beeps, 1);
  host.elapse(30_000);
  assert.equal(host.render().countdown.phase, 'done');
  assert.equal(host.counts().beeps, 2);
  host.unmount();
  assert.equal(host.counts().audioClosed, 1);
});

test('speech errors are visible and an utterance that never started can retry in one-shot mode', () => {
  const host = mountDrill();
  host.render().configure({ blind: true, oneShot: true, rate: 1, preset: 'off' });
  host.render().play(); host.utterances[0].onerror();
  assert.match(host.render().error, /朗读失败/u);
  assert.equal(host.render().played, false);
  host.render().play();
  assert.equal(host.utterances.length, 2);
  host.unmount();
  host.utterances[1].onend();
  assert.equal(host.timeouts.size, 0);
});

test('recording stops tracks immediately, uses recorder MIME and revokes playback on reset', async () => {
  const host = mountDrill();
  await host.render().record();
  assert.equal(host.render().recording, true);
  host.render().stopRecording();
  assert.ok(host.counts().stoppedTracks > 0);
  host.recorders[0].finish();
  assert.equal(host.render().recorded, 'blob:test');
  await host.render().record();
  assert.equal(host.counts().revoked, 1);
  host.hidden();
  host.recorders[1].finish();
  assert.equal(host.render().recorded, '');
  host.unmount();
});

test('recording and manual countdown can run together in either starting order', async () => {
  for (const recordingFirst of [true, false]) {
    const host = mountDrill();
    if (recordingFirst) { await host.render().record(); host.render().start(); }
    else { host.render().start(); host.render(); await host.render().record(); }
    assert.equal(host.render().recording, true);
    assert.equal(host.render().countdown.phase, 'prep');
    host.elapse(5100);
    assert.equal(host.render().countdown.phase, 'speak');
    assert.equal(host.render().recording, true);
    host.render().stopRecording(); host.recorders[0].finish();
    assert.equal(host.render().countdown.phase, 'speak');
    host.unmount();
  }
});

test('late microphone permission, denied permission and unsupported browsers release or report clearly', async () => {
  let resolve!: (value: unknown) => void;
  const host = mountDrill({ microphone: () => new Promise(value => { resolve = value; }) });
  const recording = host.render().record();
  host.unmount(); resolve(host.stream); await recording;
  assert.ok(host.counts().stoppedTracks > 0);
  assert.equal(host.recorders.length, 0);
  const denied = mountDrill({ microphone: async () => { throw new DOMException('denied', 'NotAllowedError'); } });
  await denied.render().record();
  assert.match(denied.render().error, /权限被拒绝/u);
  denied.unmount();
  const unsupported = mountDrill({ unsupported: true });
  await unsupported.render().record();
  assert.match(unsupported.render().error, /不支持/u);
  unsupported.unmount();
});

test('preferences are available on the first card render and safely default without storage', () => {
  const preferences = { ...helpers.defaultDrillPreferences, blind: true, oneShot: true };
  const host = mountDrill({ preferences });
  assert.deepEqual(host.firstRender!.preferences, preferences);
  host.unmount();
  const nextCard = mountDrill({ preferences });
  assert.equal(nextCard.firstRender!.preferences.blind, true);
  nextCard.unmount();
  const denied = mountDrill({ storageError: true });
  assert.deepEqual({ ...denied.firstRender.preferences }, helpers.defaultDrillPreferences);
  denied.unmount();
  const server = mountDrill({ server: true });
  assert.deepEqual({ ...server.firstRender.preferences }, helpers.defaultDrillPreferences);
});

test('busy disables actions without cancelling active recording or countdown', async () => {
  const host = mountDrill();
  await host.render().record(); host.render().start(); host.render();
  const before = host.counts();
  host.busy();
  assert.equal(host.render().recording, true);
  assert.equal(host.render().countdown.phase, 'prep');
  assert.deepEqual(host.counts(), before);
  host.render().play(); await host.render().record(); host.render().start();
  assert.equal(host.utterances.length, 0);
  assert.equal(host.recorders.length, 1);
  host.render().stopRecording(); host.recorders[0].finish();
  host.busy();
  assert.equal(host.render().recorded, 'blob:test');
  assert.equal(host.counts().revoked, 0);
  host.disable();
  assert.equal(host.render().recorded, '');
  assert.equal(host.counts().revoked, 1);
  host.unmount();
});

test('hidden tab cancels TTS and countdown but preserves completed playback until unmount', async () => {
  const speech = mountDrill();
  speech.render().play(); speech.hidden();
  speech.utterances[0].onend();
  assert.equal(speech.render().speaking, false);
  assert.equal(speech.utterances.length, 1);
  assert.equal(speech.timeouts.size, 0);
  speech.unmount();
  const host = mountDrill();
  await host.render().record(); host.render().stopRecording(); host.recorders[0].finish();
  host.render().start(); host.render(); host.hidden();
  assert.equal(host.render().countdown.phase, 'idle');
  assert.equal(host.render().recorded, 'blob:test');
  assert.equal(host.counts().revoked, 0);
  host.unmount();
  assert.equal(host.counts().revoked, 1);
});

test('FocusMode retains expansion across cards, gates blind hiding and only stops on actual exit', async () => {
  const focusSlots: any[] = [], cardSlots: any[] = [];
  let slots = focusSlots, cursor = 0, stops = 0, exits = 0, flush = true;
  let drillArguments: unknown[] = [];
  const react = {
    useState(initial: any) {
      const index = cursor++, current = slots;
      if (!(index in current)) current[index] = typeof initial === 'function' ? initial() : initial;
      return [current[index], (value: any) => { current[index] = typeof value === 'function' ? value(current[index]) : value; }];
    },
    useRef(initial: any) { const index = cursor++; return slots[index] ??= { current: initial }; },
    useEffect() {},
  };
  const jsx = (type: any, props: any, key: any) => ({ type, props, key });
  const stubDrill = { preferences: { ...helpers.defaultDrillPreferences, blind: true }, countdown: helpers.resetCountdown(),
    stop: () => { stops++; }, revealed: false };
  const source = readFileSync(new URL('../features/practice/ui/FocusMode.tsx', import.meta.url), 'utf8');
  const compiled = transpileModule(source, { compilerOptions: { module: ModuleKind.CommonJS, jsx: JsxEmit.ReactJSX } }).outputText;
  const exports: any = {};
  const generic = new Proxy({}, { get: (_target, name) => String(name) });
  runInNewContext(compiled, { exports, require: (name: string) => {
    if (name === 'react') return react;
    if (name === 'react/jsx-runtime') return { jsx, jsxs: jsx };
    if (name.endsWith('/LanguageProvider')) return { useLanguage: () => ({ t: (text: string) => text }) };
    if (name === './ItemFields') return { useFieldEditor: () => ({ flush: async () => flush, get: () => undefined }) };
    if (name === '../domain') return { ratings: [], displayCode: () => 'Q0001', roundSummary: () => ({ rated: [], remaining: [], counts: {}, weak: [] }) };
    if (name === '../drill') return helpers;
    if (name === './useDrill') return { useDrill: (...args: unknown[]) => { drillArguments = args; return stubDrill; } };
    return generic;
  } });
  const props = { initialQueue: ['one', 'two'], items: [{ id: 'one', prompt: 'First' }, { id: 'two', prompt: 'Second' }],
    groups: [], day: '2026-12-11', busy: false, strategy: true, onStrategy: (open: boolean) => { props.strategy = open; }, onExit: () => { exits++; } };
  function renderFocus() { slots = focusSlots; cursor = 0; return exports.default(props); }
  function elements(tree: any): any[] {
    if (Array.isArray(tree)) return tree.flatMap(elements);
    return tree?.props ? [tree, ...elements(tree.props.children)] : [];
  }
  const findCard = (tree: any) => elements(tree).find(element => typeof element.type === 'function' && element.type.name === 'FocusCard');
  function renderCard(card: any, overrides = {}) { slots = cardSlots; cursor = 0; return card.type({ ...card.props, ...overrides }); }
  let tree = renderFocus(), card = findCard(tree);
  assert.equal(card.props.expanded, false);
  assert.equal(elements(renderCard(card)).find(element => element.type === 'h2').props.hidden, false);
  card.props.onExpanded(true);
  tree = renderFocus(); card = findCard(tree);
  assert.equal(elements(renderCard(card)).find(element => element.type === 'h2').props.hidden, true);
  const next = elements(tree).find(element => element.props.children === '跳过');
  next.props.onClick();
  tree = renderFocus(); const nextCard = findCard(tree);
  assert.notEqual(nextCard.key, card.key);
  assert.equal(nextCard.props.expanded, true);
  renderCard(nextCard, { busy: true });
  assert.deepEqual(drillArguments.slice(1), [true, false]);
  renderCard(nextCard, { editing: true });
  assert.deepEqual(drillArguments.slice(1), [true, true]);
  renderCard(nextCard, { flash: true });
  assert.deepEqual(drillArguments.slice(1), [true, true]);
  nextCard.props.drillStop.current = stubDrill.stop;
  const target = {};
  tree.props.onCancel({ target, currentTarget: target, preventDefault() {} });
  assert.equal(props.strategy, false);
  assert.equal(stops, 0);
  assert.equal(exits, 0);
  flush = false; tree = renderFocus();
  tree.props.onCancel({ target, currentTarget: target, preventDefault() {} });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(stops, 0);
  assert.equal(exits, 0);
  flush = true;
  tree.props.onCancel({ target, currentTarget: target, preventDefault() {} });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(stops, 1);
  assert.equal(exits, 1);
  focusSlots.length = 0;
  assert.equal(findCard(renderFocus()).props.expanded, false);
});
