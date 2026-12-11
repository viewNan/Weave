import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import test from 'node:test';
import { JsxEmit, ModuleKind, transpileModule } from 'typescript';
import * as domain from '../features/practice/domain.ts';
import * as helpers from '../features/practice/drill.ts';
import { translate } from '../shared/i18n/messages.ts';
import type { useDrill } from '../features/practice/ui/useDrill';

/** Minimal hook host to exercise browser resources without a DOM or new test dependency. */
function mountDrill(options: { japanese?: boolean; audio?: 'absent' | 'suspended'; microphone?: () => Promise<unknown>; unsupported?: boolean; preferences?: helpers.DrillPreferences; storageError?: boolean; server?: boolean } = {}) {
  const slots: any[] = [], effects: { dependencies: unknown[]; cleanup?: () => void }[] = [];
  let cursor = 0, effectCursor = 0, disabled = false, inactive = false;
  const pending: (() => void)[] = [];
  const listeners = new Map<string, () => void>(), voiceListeners = new Map<string, () => void>();
  const timeouts = new Map<number, () => void>(), intervals = new Map<number, () => void>();
  let timerId = 0, cancels = 0, stoppedTracks = 0, revoked = 0, beeps = 0, audioClosed = 0, time = Date.now();
  const utterances: any[] = [], recorders: any[] = [], pulses: any[] = [];
  const saved: string[] = [];
  const stream = { getTracks: () => [{ stop: () => { stoppedTracks++; } }] };
  let voices = options.japanese === false ? [{ lang: 'en-US' }] : [{ lang: 'ja-JP', name: 'Basic', default: false, localService: true }, { lang: 'ja-JP', name: 'Natural', default: false, localService: true }];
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
    state = options.audio === 'suspended' ? 'suspended' : 'running'; currentTime = 10;
    resume() { return Promise.resolve(); }
    close() { audioClosed++; return Promise.resolve(); }
    createOscillator() {
      const pulse = { frequency: { value: 0 }, startAt: 0, stopAt: 0, disconnected: false, onended: undefined as (() => void) | undefined,
        connect() {}, disconnect() { this.disconnected = true; }, start(at: number) { beeps++; this.startAt = at; }, stop(at: number) { this.stopAt = at; } };
      pulses.push(pulse); return pulse;
    }
    createGain() {
      const pulse = pulses.at(-1);
      return { gain: { setValueAtTime(value: number, at: number) { pulse.gainStart = [value, at]; },
        exponentialRampToValueAtTime(value: number, at: number) { pulse.gainEnd = [value, at]; } },
        connect() {}, disconnect() { pulse.gainDisconnected = true; } };
    }
  }
  const localStorage = { getItem: () => { if (options.storageError) throw new Error('storage denied'); return JSON.stringify(options.preferences ?? helpers.defaultDrillPreferences); }, setItem: (key: string, value: string) => { assert.equal(key, 'practice-drill'); saved.push(value); } };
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
    Blob, DOMException, AudioContext: options.audio === 'absent' ? undefined : Audio, Date: { now: () => time }, URL: { createObjectURL: (blob: Blob) => { assert.equal(blob.type, 'audio/browser-choice'); return 'blob:test'; }, revokeObjectURL: () => { revoked++; } },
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
  return { render, firstRender, saved, utterances, recorders, pulses, timeouts, intervals, stream,
    counts: () => ({ cancels, stoppedTracks, revoked, beeps, audioClosed }),
    elapse: (ms: number) => { time += ms; [...intervals.values()].forEach(callback => callback()); },
    disable: () => { disabled = true; inactive = true; render(); },
    busy: () => { disabled = true; render(); },
    hidden: () => { document.hidden = true; listeners.get('visibilitychange')?.(); },
    setJapanese: () => { voices = [{ lang: 'ja-JP', name: 'Basic', default: false, localService: true }, { lang: 'ja-JP', name: 'Natural', default: false, localService: true }]; voiceListeners.get('voiceschanged')?.(); },
    replayEffects: () => { effects.forEach(effect => effect.cleanup?.()); effects.length = 0; render(); },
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
  assert.equal(host.utterances[0].voice.name, 'Natural');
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
  host.render().configure({ auto: false, aiReview: false, blind: true, oneShot: true, rate: 1.2, preset: '5+60' });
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

test('timer and skip transitions play a high single beep then a lower double beep with cleanup', () => {
  for (const manual of [false, true]) {
    const host = mountDrill();
    host.render().start(); host.render();
    assert.equal(host.pulses.length, 0);
    if (manual) host.render().skip(); else host.elapse(5100);
    assert.equal(host.render().countdown.phase, 'speak');
    assert.equal(host.counts().beeps, 1);
    if (manual) host.render().skip(); else host.elapse(30_000);
    assert.equal(host.render().countdown.phase, 'done');
    assert.equal(host.counts().beeps, 3);
    assert.deepEqual(host.pulses.map(pulse => pulse.frequency.value), [880, 520, 520]);
    assert.deepEqual(host.pulses.map(pulse => pulse.startAt), [10, 10, 10.16]);
    host.pulses.forEach((pulse, index) => {
      const duration = index === 0 ? 0.12 : 0.10;
      assert.equal(pulse.stopAt, pulse.startAt + duration);
      assert.deepEqual(pulse.gainStart, [0.035, pulse.startAt]);
      assert.deepEqual(pulse.gainEnd, [0.001, pulse.stopAt]);
      pulse.onended();
      assert.equal(pulse.disconnected, true);
      assert.equal(pulse.gainDisconnected, true);
    });
    host.render().skip();
    assert.equal(host.counts().beeps, 3);
    host.unmount();
    assert.equal(host.counts().audioClosed, 1);
  }
});

test('countdown and skip work when Web Audio is unavailable or suspended', () => {
  for (const audio of ['absent', 'suspended'] as const) {
    const host = mountDrill({ audio });
    host.render().start(); host.render(); host.elapse(5100);
    assert.equal(host.render().countdown.phase, 'speak');
    host.render().skip();
    assert.equal(host.render().countdown.phase, 'done');
    assert.equal(host.counts().beeps, 0);
    host.unmount();
  }
});

test('replaying prompts preserves completed audio while reset and new recording clear it', async () => {
  for (const clear of ['reset', 'record', 'inactive', 'unmount']) {
    const host = mountDrill();
    await host.render().record(); host.render().stopRecording(); host.recorders[0].finish();
    host.render().start(); host.render(); host.render().play();
    assert.equal(host.render().recorded, 'blob:test');
    assert.equal(host.render().countdown.phase, 'idle');
    assert.equal(host.counts().revoked, 0);
    host.utterances[0].onend(); host.utterances[1].onend();
    assert.equal(host.render().recorded, 'blob:test');
    if (clear === 'reset') host.render().stop();
    else if (clear === 'record') await host.render().record();
    else if (clear === 'inactive') host.disable();
    else host.unmount();
    assert.equal(host.render().recorded, '');
    assert.equal(host.render().recordedBlob, null);
    assert.equal(host.render().recordedDuration, 0);
    assert.equal(host.counts().revoked, 1);
    if (clear !== 'unmount') host.unmount();
  }
});

test('speech errors are visible and an utterance that never started can retry in one-shot mode', () => {
  const host = mountDrill();
  host.render().configure({ auto: false, aiReview: false, blind: true, oneShot: true, rate: 1, preset: 'off' });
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

const autoPreferences = { ...helpers.defaultDrillPreferences, auto: true };
function finishSpeech(host: ReturnType<typeof mountDrill>) {
  host.utterances[0].onend(); host.utterances[1].onend();
}

test('auto on card entry plays once, counts down, records on speak and keeps the clip on done', async () => {
  for (const manual of [false, true]) {
    const host = mountDrill({ preferences: autoPreferences });
    host.render();
    assert.equal(host.render().speaking, true);
    assert.equal(host.utterances.length, 1);
    finishSpeech(host);
    assert.equal(host.render().countdown.phase, 'prep');
    if (manual) host.render().skip(); else host.elapse(5100);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(host.render().countdown.phase, 'speak');
    assert.equal(host.render().recording, true);
    assert.equal(host.recorders.length, 1);
    if (manual) host.render().skip(); else host.elapse(30_000);
    assert.equal(host.render().countdown.phase, 'done');
    assert.equal(host.recorders[0].state, 'inactive');
    host.recorders[0].finish();
    assert.equal(host.render().recorded, 'blob:test');
    assert.equal(host.counts().revoked, 0);
    assert.equal(host.counts().beeps, 3);
    host.setJapanese(); host.render(); host.elapse(60_000); host.render();
    assert.equal(host.utterances.length, 2);
    assert.equal(host.recorders.length, 1);
    host.unmount();
  }
});

test('initial effect cleanup does not consume auto-start before voices load', () => {
  const host = mountDrill({ preferences: autoPreferences, japanese: false });
  host.replayEffects(); host.setJapanese(); host.render();
  assert.equal(host.render().speaking, true);
  assert.equal(host.utterances.length, 1);
  host.unmount();
});

test('auto without countdown records immediately after all speech chunks finish', async () => {
  const host = mountDrill({ preferences: { ...autoPreferences, preset: 'off' } });
  host.render();
  host.utterances[0].onend();
  assert.equal(host.recorders.length, 0);
  host.utterances[1].onend(); await new Promise(resolve => setImmediate(resolve));
  assert.equal(host.render().countdown.phase, 'idle');
  assert.equal(host.render().recording, true);
  host.render().pause(); host.recorders[0].finish();
  assert.equal(host.render().recorded, 'blob:test');
  host.unmount();
});

test('pause and turning auto off cancel each phase without restarting or losing playback', async () => {
  for (const action of ['pause', 'off'] as const) for (const phase of ['speech', 'prep', 'recording'] as const) {
    const host = mountDrill({ preferences: autoPreferences });
    host.render();
    if (phase !== 'speech') { finishSpeech(host); host.render(); }
    if (phase === 'recording') { host.elapse(5100); await new Promise(resolve => setImmediate(resolve)); host.render(); }
    if (action === 'pause') host.render().pause(); else host.render().setAuto(false);
    if (phase === 'speech') host.utterances[0].onend();
    if (phase === 'recording') host.recorders[0].finish();
    let drill = host.render();
    assert.equal(drill.speaking || drill.recording || drill.requesting, false);
    assert.equal(drill.countdown.phase, 'idle');
    assert.equal(host.timeouts.size + host.intervals.size, 0);
    assert.equal(drill.recorded, phase === 'recording' ? 'blob:test' : '');
    assert.equal(drill.preferences.auto, action === 'pause');
    if (action === 'off') assert.equal(JSON.parse(host.saved.at(-1)!).auto, false);
    host.setJapanese(); host.render(); host.elapse(60_000); drill = host.render();
    assert.equal(drill.speaking || drill.recording, false);
    assert.equal(host.utterances.length, phase === 'speech' ? 1 : 2);
    if (phase === 'recording') {
      host.render().pause(); host.render().setAuto(false);
      assert.equal(host.render().recorded, 'blob:test');
      assert.equal(host.counts().revoked, 0);
    }
    host.unmount();
  }
});

test('pause, auto off and done cancel pending microphone permission and release late streams', async () => {
  for (const action of ['pause', 'off', 'done']) {
    let resolve!: (value: unknown) => void;
    const host = mountDrill({ preferences: autoPreferences, microphone: () => new Promise(value => { resolve = value; }) });
    host.render(); finishSpeech(host); host.render(); host.render().skip();
    assert.equal(host.render().requesting, true);
    if (action === 'pause') host.render().pause();
    else if (action === 'off') host.render().setAuto(false);
    else host.render().skip();
    resolve(host.stream); await new Promise(resolve => setImmediate(resolve));
    assert.equal(host.render().requesting, false);
    assert.equal(host.recorders.length, 0);
    assert.ok(host.counts().stoppedTracks > 0);
    host.unmount();
  }
});

test('enabling auto starts while idle, waits for voices, persists and can explicitly restart after pause', () => {
  for (const japanese of [true, false]) {
    const host = mountDrill({ japanese });
    host.render().setAuto(true); host.render();
    assert.equal(JSON.parse(host.saved.at(-1)!).auto, true);
    assert.equal(host.utterances.length, japanese ? 1 : 0);
    if (!japanese) { host.setJapanese(); host.render(); }
    assert.equal(host.render().speaking, true);
    host.render().pause(); host.setJapanese(); host.render();
    assert.equal(host.utterances.length, 1);
    host.render().setAuto(false); host.render().setAuto(true);
    assert.equal(host.utterances.length, 2);
    host.unmount();
  }
});

test('manual Play and lifecycle cancellation leave no automatic recording or same-card restart', async () => {
  for (const action of ['play', 'stop', 'configure', 'hidden', 'inactive', 'unmount', 'speechError']) {
    const host = mountDrill({ preferences: autoPreferences });
    host.render();
    if (action === 'play') host.render().play();
    else if (action === 'stop') host.render().stop();
    else if (action === 'configure') host.render().configure({ ...autoPreferences, rate: 1.2 });
    else if (action === 'hidden') host.hidden();
    else if (action === 'inactive') host.disable();
    else if (action === 'unmount') host.unmount();
    else host.utterances[0].onerror();
    host.utterances[0].onend();
    if (action === 'play') { host.utterances[1].onend(); host.utterances[2].onend(); }
    host.render(); host.elapse(5100); await new Promise(resolve => setImmediate(resolve)); host.render();
    assert.equal(host.recorders.length, 0);
    if (action !== 'play') assert.equal(host.render().countdown.phase, 'idle');
    host.setJapanese(); host.render();
    assert.equal(host.utterances.length, action === 'play' ? 3 : 1);
    if (action !== 'unmount') host.unmount();
  }
});

test('auto microphone failures cancel the pipeline and do not retry on voice changes', async () => {
  for (const unsupported of [false, true]) {
    const host = mountDrill({ preferences: autoPreferences, unsupported, microphone: async () => { throw new DOMException('denied', 'NotAllowedError'); } });
    host.render(); finishSpeech(host); host.render(); host.render().skip(); await new Promise(resolve => setImmediate(resolve));
    assert.ok(host.render().error);
    host.setJapanese(); host.render();
    assert.equal(host.utterances.length, 2);
    assert.equal(host.render().recording, false);
    host.unmount();
  }
});

test('FocusMode retains expansion across cards, gates blind hiding and only stops on actual exit', async () => {
  const focusSlots: any[] = [], cardSlots: any[] = [];
  let slots = focusSlots, cursor = 0, stops = 0, exits = 0, flush = true;
  const cardEffects: (() => void)[] = [];
  let pauses = 0, time = 1000;
  const playerSlots: any[] = [];
  let drillArguments: unknown[] = [], language: 'zh-CN' | 'en' = 'zh-CN';
  const react = {
    useState(initial: any) {
      const index = cursor++, current = slots;
      if (!(index in current)) current[index] = typeof initial === 'function' ? initial() : initial;
      return [current[index], (value: any) => { current[index] = typeof value === 'function' ? value(current[index]) : value; }];
    },
    useRef(initial: any) { const index = cursor++; return slots[index] ??= { current: initial }; },
    useEffect(callback: () => void) { if (slots === cardSlots) cardEffects.push(callback); },
  };
  const jsx = (type: any, props: any, key: any) => ({ type, props, key });
  const stubDrill = { preferences: { ...helpers.defaultDrillPreferences, blind: true }, countdown: helpers.resetCountdown(),
    recordingSeconds: 5, recordedDuration: 72, recorded: '', recordedBlob: null as Blob | null, error: '', played: false, now: 1000, stop: () => { stops++; }, pause: () => { pauses++; }, setAuto: (auto: boolean) => { stubDrill.preferences.auto = auto; }, speaking: false, recording: false, revealed: false };
  const source = readFileSync(new URL('../features/practice/ui/FocusMode.tsx', import.meta.url), 'utf8');
  const compiled = transpileModule(source, { compilerOptions: { module: ModuleKind.CommonJS, jsx: JsxEmit.ReactJSX } }).outputText;
  const exports: any = {};
  const generic = new Proxy({}, { get: (_target, name) => String(name) });
  runInNewContext(compiled, { exports, Date: { now: () => time }, crypto: { randomUUID: () => 'attempt' }, setTimeout: (callback: () => void) => { callback(); return 1; }, require: (name: string) => {
    if (name === 'react') return react;
    if (name === 'react/jsx-runtime') return { jsx, jsxs: jsx };
    if (name.endsWith('/LanguageProvider')) return { useLanguage: () => ({ t: (text: string, ...args: (string | number)[]) => translate(language, text, ...args) }) };
    if (name === './ItemFields') return { useFieldEditor: () => ({ flush: async () => flush, get: () => undefined }) };
    if (name === '../domain') return { ...domain, displayCode: () => 'Q0001' };
    if (name === '../drill') return helpers;
    if (name === './useDrill') return { useDrill: (...args: unknown[]) => { drillArguments = args; return stubDrill; } };
    return generic;
  } });
  const props = { initialQueue: ['one', 'two'], items: [{ id: 'one', prompt: 'First' }, { id: 'two', prompt: 'Second' }],
    groups: [], custom: true, onSave: async () => true, day: '2026-12-11', busy: false, strategy: true, onStrategy: (open: boolean) => { props.strategy = open; }, onExit: () => { exits++; } };
  function renderFocus() { slots = focusSlots; cursor = 0; return exports.default(props); }
  function elements(tree: any): any[] {
    if (Array.isArray(tree)) return tree.flatMap(elements);
    return tree?.props ? [tree, ...elements(tree.props.children)] : [];
  }
  const findCard = (tree: any) => elements(tree).find(element => typeof element.type === 'function' && element.type.name === 'FocusCard');
  function renderCard(card: any, overrides = {}) { slots = cardSlots; cursor = 0; const result = card.type({ ...card.props, ...overrides }); cardEffects.splice(0).forEach(effect => effect()); return result; }
  let tree = renderFocus(), card = findCard(tree);
  assert.equal(card.props.expanded, false);
  const trayOf = (tree: any) => elements(tree).find(element => element.props.className?.includes('rounded-xl border border-border bg-muted/40'));
  const collapsed = renderCard(card), collapsedTray = trayOf(collapsed);
  assert.equal(elements(collapsed).find(element => element.type === 'h2').props.hidden, false);
  assert.match(collapsedTray.props.className, /px-3 py-1.5/u);
  assert.equal(elements(collapsedTray).filter(element => element.type === 'Button').length, 1);
  assert.equal(elements(collapsedTray).some(element => element.props.label === '快反设置'), false);
  assert.equal(elements(collapsedTray).some(element => element.props.role === 'status'), false);
  card.props.onExpanded(true);
  tree = renderFocus(); card = findCard(tree);
  assert.equal(elements(renderCard(card)).find(element => element.type === 'h2').props.hidden, true);
  for (const locale of ['zh-CN', 'en'] as const) {
    language = locale;
    for (const [phase, label, deadline, numeral, red] of [
      ['prep', '准备', 6000, 5, true], ['speak', '作答', 31000, 30, false],
      ['speak', '作答', 5000, 4, true], ['done', '完成', 0, 0, false],
    ] as const) {
      stubDrill.countdown = { phase, preset: '5+30', deadline };
      const rendered = renderCard(card), header = elements(rendered).find(element => element.type === 'Card').props.children[0], nodes = elements(header);
      const tray = trayOf(rendered), trayNodes = elements(tray);
      assert.match(tray.props.className, /p-3 space-y-2.5/u);
      assert.equal(trayNodes.some(element => element.props.className?.includes('border-t')), false);
      const status = trayNodes.find(element => element.props.role === 'status' && element.props.children === translate(locale, label));
      assert.equal(status.props.className, 'sr-only');
      assert.equal(elements(rendered).filter(element => element.props.children === translate(locale, label) && element.props.className !== 'sr-only').length, 1);
      assert.equal(elements(rendered).filter(element => element.props.className?.includes('font-bold')).length, 1);
      assert.equal(trayNodes.some(element => /font-(bold|semibold)/u.test(element.props.className ?? '')), false);
      const trayHeader = tray.props.children[0], headerNodes = elements(trayHeader);
      assert.ok(headerNodes.some(element => element.props['aria-label'] === translate(locale, '自动快反')));
      assert.match(headerNodes.find(element => element.props.label === translate(locale, '快反设置')).props.triggerClassName, /h-8 w-8 !p-0 bg-background font-normal/u);
      const actionBar = trayNodes.find(element => element.props.className === 'flex flex-nowrap items-center justify-between gap-1');
      assert.ok(actionBar);
      const [actions, utilities] = actionBar.props.children;
      assert.match(actions.props.className, /flex-nowrap/u);
      assert.match(utilities.props.className, /shrink-0/u);
      const buttons = elements(actions).filter(element => element.type === 'Button');
      assert.equal(buttons.length, 3);
      for (const button of buttons) {
        assert.equal(button.props.variant, 'outline');
        assert.match(button.props.className, /h-8 bg-background shrink-0/u);
        assert.match(button.props.className, /!px-1 text-xs font-normal whitespace-nowrap/u);
      }
      const caption = nodes.find(element => element.props.children === translate(locale, label));
      assert.equal(caption.props.className, 'text-xs font-normal text-muted-foreground');
      const bold = nodes.filter(element => element.props.className?.includes('font-bold'));
      assert.equal(bold.length, 1);
      assert.equal(bold[0].props.children, numeral);
      assert.match(bold[0].props.className, /text-xl font-bold tabular-nums/u);
      assert.equal(bold[0].props.className.includes('text-red-600'), red);
      const counter = nodes.find(element => element.props.children?.includes?.(caption));
      assert.match(counter.props.className, /shrink-0.*whitespace-nowrap/u);
      assert.match(header.props.className, /flex-nowrap/u);
      assert.match(nodes.find(element => element.props.title === 'Q0001').props.className, /min-w-0 truncate/u);
    }
  }
  language = 'zh-CN'; stubDrill.countdown = helpers.resetCountdown();
  assert.equal(elements(renderCard(card).props.children[0]).some(element => element.props.className?.includes('font-bold')), false);
  const autoSwitch = () => elements(renderCard(card)).find(element => element.props['aria-label'] === '自动快反');
  assert.equal(autoSwitch().props.checked, false);
  autoSwitch().props.onClick();
  assert.equal(autoSwitch().props.checked, true);
  card.props.onExpanded(false);
  card = findCard(renderFocus()); renderCard(card);
  card = findCard(renderFocus());
  assert.equal(card.props.expanded, true);
  for (const [speaking, recording, phase, visible] of [
    [false, false, 'idle', false], [true, false, 'idle', true],
    [false, true, 'idle', true], [false, false, 'prep', true],
    [false, false, 'speak', true], [false, false, 'done', false],
  ] as const) {
    stubDrill.speaking = speaking; stubDrill.recording = recording;
    stubDrill.countdown = { phase, preset: '5+30', deadline: 6000 };
    const nodes = elements(renderCard(card));
    const pause = nodes.find(element => element.props['aria-label'] === '暂停');
    assert.equal(!!pause, visible);
    if (pause) {
      assert.equal(pause.props.variant, 'ghost');
      assert.equal(pause.props.size, 'icon');
      assert.equal(pause.props.title, '暂停');
      assert.equal(pause.props.children.type, 'Pause');
      assert.equal(pause.props.children.props.size, 15);
      assert.match(pause.props.className, /h-8 w-8 !p-0 text-muted-foreground/u);
      pause.props.onClick();
    }
    const reset = nodes.find(element => element.props['aria-label'] === '重置');
    assert.equal(!!reset, phase !== 'idle');
    if (reset) {
      assert.equal(reset.props.variant, 'ghost');
      assert.equal(reset.props.size, 'icon');
      assert.equal(reset.props.title, '重置');
      assert.equal(reset.props.children.type, 'RotateCcw');
      assert.equal(reset.props.onClick, stubDrill.stop);
    }
    for (const label of ['暂停', '重置']) {
      const button = elements(renderCard(card, { busy: true })).find(element => element.props['aria-label'] === label);
      if (button) assert.equal(button.props.disabled, true);
    }
  }
  assert.equal(pauses, 4);
  stubDrill.recording = true;
  const liveNodes = elements(renderCard(card));
  assert.ok(liveNodes.some(element => element.props.className === 'h-2 w-2 rounded-full bg-red-600 animate-pulse'));
  assert.ok(liveNodes.some(element => element.props.className?.includes('tabular-nums text-red-600') && element.props.children.includes('0:05')));
  stubDrill.recording = false;
  stubDrill.recorded = 'blob:playback'; stubDrill.error = 'Microphone unavailable';
  stubDrill.preferences.oneShot = true; stubDrill.played = true;
  const noticeNodes = elements(trayOf(renderCard(card)));
  assert.ok(noticeNodes.some(element => element.props.role === 'status' && element.props.children === '未找到 ja-JP 语音，请安装日语语音包后重试。'));
  assert.ok(noticeNodes.some(element => element.props.children === '本题已朗读一次。'));
  assert.equal(noticeNodes.find(element => element.props.role === 'alert').props.children, stubDrill.error);
  const playback = noticeNodes.find(element => element.type?.name === 'DrillAudioPlayer');
  assert.equal(playback.props.src, 'blob:playback');
  assert.equal(playback.props.fallbackDuration, 72);
  const playerEffects: (() => void)[] = [];
  const originalEffect = react.useEffect;
  react.useEffect = callback => { playerEffects.push(callback); };
  function renderPlayer(src = 'blob:playback') { slots = playerSlots; cursor = 0; return playback.type({ ...playback.props, src }); }
  let player = renderPlayer();
  playerEffects.splice(0).forEach(effect => effect());
  react.useEffect = originalEffect;
  const playerNodes = () => elements(player);
  const audio = () => playerNodes().find(element => element.type === 'audio');
  const slider = () => playerNodes().find(element => element.type === 'input');
  const playButton = () => playerNodes().find(element => element.type === 'Button');
  let plays = 0, playerPauses = 0;
  const media = { currentTime: 0, play: () => { plays++; return Promise.resolve(); }, pause: () => { playerPauses++; } };
  audio().props.ref.current = media;
  assert.equal(audio().props.hidden, true);
  assert.equal(audio().props.controls, undefined);
  assert.equal(slider().props.max, 72);
  audio().props.onLoadedMetadata({ currentTarget: { duration: Infinity } });
  player = renderPlayer();
  assert.equal(slider().props.max, 72);
  assert.deepEqual(Array.from(playerNodes().find(element => element.type === 'span').props.children), ['0:00', ' / ', '1:12']);
  assert.equal(playButton().props.variant, 'ghost');
  assert.equal(playButton().props.size, 'icon');
  assert.equal(playButton().props.className, 'h-7 w-7 shrink-0');
  assert.equal(slider().props['aria-label'], '回放进度');
  assert.equal(slider().props.step, 0.1);
  assert.equal(player.props.className, 'flex items-center gap-2 rounded-lg border border-border bg-background px-2 py-1');
  playButton().props.onClick();
  assert.equal(plays, 1);
  audio().props.onPlay(); player = renderPlayer();
  assert.equal(playButton().props['aria-label'], '暂停回放');
  playButton().props.onClick();
  assert.equal(playerPauses, 1);
  audio().props.onPause(); player = renderPlayer();
  assert.equal(playButton().props['aria-label'], '回放录音');
  audio().props.onDurationChange({ currentTarget: { duration: 80 } });
  audio().props.onTimeUpdate({ currentTarget: { currentTime: 90 } }); player = renderPlayer();
  assert.equal(slider().props.max, 80);
  assert.equal(slider().props.value, 80);
  slider().props.onChange({ target: { value: '12.5' } }); player = renderPlayer();
  assert.equal(media.currentTime, 12.5);
  assert.equal(slider().props.value, 12.5);
  audio().props.onEnded(); player = renderPlayer();
  assert.equal(slider().props.value, 0);
  audio().props.onPlay(); audio().props.onTimeUpdate({ currentTarget: { currentTime: 4 } });
  react.useEffect = callback => { playerEffects.push(callback); };
  renderPlayer('blob:new'); playerEffects.splice(0).forEach(effect => effect());
  react.useEffect = originalEffect;
  player = renderPlayer('blob:new');
  assert.equal(slider().props.max, 72);
  assert.equal(slider().props.value, 0);
  assert.equal(playButton().props['aria-label'], '回放录音');
  stubDrill.recorded = ''; stubDrill.error = ''; stubDrill.played = false;

  assert.equal(elements(renderCard(card, { busy: true })).find(element => element.props['aria-label'] === '自动快反').props.disabled, true);
  const collapse = elements(renderCard(card)).find(element => element.props['aria-expanded'] === true && element.props.children?.includes?.('▾'));
  collapse.props.onClick();
  assert.equal(stubDrill.preferences.auto, false);
  assert.equal(findCard(renderFocus()).props.expanded, false);
  assert.equal(stops, 1); stops = 0;
  card.props.onExpanded(true);
  stubDrill.speaking = false; stubDrill.recording = false; stubDrill.countdown = helpers.resetCountdown();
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
  tree = renderFocus();
  assert.equal(findCard(tree).props.expanded, false);
  time += 72_000;
  await elements(tree).find(element => element.props.children === '结束练习').props.onClick();
  await new Promise(resolve => setImmediate(resolve));
  tree = renderFocus(); tree = renderFocus();
  const textNodes = () => elements(tree).map(element => element.props.children);
  assert.ok(textNodes().includes('本轮用时 1:12'));
  time += 60_000; tree = renderFocus();
  assert.ok(textNodes().includes('本轮用时 1:12'));
  elements(tree).find(element => element.props.children === '继续练习').props.onClick();
  tree = renderFocus();
  await elements(tree).find(element => element.props.children?.[1] === '流畅').props.onClick();
  await new Promise(resolve => setImmediate(resolve));
  tree = renderFocus();
  await elements(tree).find(element => element.props.children === '结束练习').props.onClick();
  await new Promise(resolve => setImmediate(resolve));
  tree = renderFocus(); tree = renderFocus();
  assert.ok(textNodes().includes('本轮用时 2:12、平均每题 2:12'));
  elements(tree).find(element => element.props.children === '继续剩余 1 题').props.onClick();
  tree = renderFocus();
  await elements(tree).find(element => element.props.children?.[1] === '流畅').props.onClick();
  await new Promise(resolve => setImmediate(resolve));
  tree = renderFocus(); tree = renderFocus();
  assert.ok(textNodes().includes('本轮用时 2:12、平均每题 1:06'));
  elements(tree).find(element => element.props.children === '再练一轮').props.onClick();
  tree = renderFocus(); time += 5000;
  await elements(tree).find(element => element.props.children === '结束练习').props.onClick();
  await new Promise(resolve => setImmediate(resolve));
  tree = renderFocus(); tree = renderFocus();
  assert.ok(textNodes().includes('本轮用时 0:05'));
});

test('recording clock ticks from the actual start, finalizes duration and cleans up', async () => {
  const host = mountDrill();
  assert.equal(host.render().recordingSeconds, 0);
  assert.equal(host.render().recordedDuration, 0);
  await host.render().record();
  host.elapse(5500);
  assert.equal(host.render().recordingSeconds, 5);
  host.render().stopRecording();
  assert.equal(host.render().recordingSeconds, 0);
  assert.equal(host.intervals.size, 0);
  host.recorders[0].finish();
  assert.equal(host.render().recordedDuration, 6);
  host.elapse(9000);
  assert.equal(host.render().recordedDuration, 6);
  await host.render().record();
  assert.equal(host.render().recordedDuration, 0);
  host.recorders[1].finish();
  assert.equal(host.render().recordingSeconds, 0);
  assert.equal(host.render().recordedDuration, 1);
  assert.equal(host.intervals.size, 0);
  await host.render().record();
  host.unmount();
  assert.equal(host.intervals.size, 0);
  host.recorders[2].finish();
  assert.equal(host.render().recordedDuration, 0);
  assert.equal(host.render().recordingSeconds, 0);
});


test('AI review preference persists without stopping media or clearing the recorded blob', async () => {
  const host = mountDrill();
  await host.render().record();
  const active = host.counts(); host.render().setAiReview(true);
  assert.equal(host.render().recording, true);
  assert.deepEqual(host.counts(), active);
  host.render().stopRecording(); host.recorders[0].finish();
  const blob = host.render().recordedBlob;
  assert.ok(blob instanceof Blob);
  assert.equal(await blob.text(), 'recording');
  const stopped = host.counts(); host.render().setAiReview(false);
  assert.equal(host.render().recordedBlob, blob);
  assert.deepEqual(host.counts(), stopped);
  assert.equal(JSON.parse(host.saved.at(-1)!).aiReview, false);
  host.render().stop(); assert.equal(host.render().recordedBlob, null);
  host.unmount();
});

test('AI side panel auto-evaluates each blob once, aborts replacements, renders calm traffic lights and keeps notes personal', async () => {
  const parentSlots: any[] = [], cardSlots: any[] = [], effects: { deps?: unknown[]; cleanup?: () => void }[] = [];
  let slots = parentSlots, cursor = 0, effectCursor = 0;
  const pending: (() => void)[] = [];
  const requests: { init: RequestInit; resolve: (response: Response) => void }[] = [];
  const react = {
    useState(initial: any) { const index = cursor++, current = slots; if (!(index in current)) current[index] = typeof initial === 'function' ? initial() : initial; return [current[index], (next: any) => { current[index] = typeof next === 'function' ? next(current[index]) : next; }]; },
    useRef(initial: any) { const index = cursor++; return slots[index] ??= { current: initial }; },
    useEffect(callback: () => (() => void) | undefined, deps?: unknown[]) {
      if (slots !== cardSlots) return;
      const index = effectCursor++, previous = effects[index];
      if (!previous || !deps || deps.some((dep, offset) => dep !== previous.deps?.[offset])) pending.push(() => { previous?.cleanup?.(); effects[index] = { deps, cleanup: callback() }; });
    },
  };
  const drill = { preferences: { ...helpers.defaultDrillPreferences }, countdown: helpers.resetCountdown(), recordedBlob: null as Blob | null, recorded: '', stop() {}, setAiReview(next: boolean) { drill.preferences.aiReview = next; } };
  const jsx = (type: any, props: any) => ({ type, props });
  const exports: any = {}, generic = new Proxy({}, { get: (_target, name) => String(name) });
  runInNewContext(transpileModule(readFileSync(new URL('../features/practice/ui/FocusMode.tsx', import.meta.url), 'utf8'), { compilerOptions: { module: ModuleKind.CommonJS, jsx: JsxEmit.ReactJSX } }).outputText, {
    exports, AbortController, Blob, FormData, crypto, Date,
    fetch: (_url: string, init: RequestInit) => new Promise<Response>(resolve => requests.push({ init, resolve })),
    require: (name: string) => {
      if (name === 'react') return react;
      if (name === 'react/jsx-runtime') return { jsx, jsxs: jsx };
      if (name.endsWith('/LanguageProvider')) return { useLanguage: () => ({ t: (text: string) => translate('zh-CN', text) }) };
      if (name === '../domain') return domain;
      if (name === '../drill') return helpers;
      if (name === './useDrill') return { useDrill: () => drill };
      if (name === './ItemFields') return { useFieldEditor: () => ({ get: () => undefined }) };
      return generic;
    },
  });
  function elements(tree: any): any[] { return Array.isArray(tree) ? tree.flatMap(elements) : tree?.props ? [tree, ...elements(tree.props.children)] : []; }
  const props = { initialQueue: ['one'], items: [{ id: 'one', prompt: '質問', code: 'A01' }], groups: [], day: '2026-12-11', onSave: async () => true };
  const renderParent = () => { slots = parentSlots; cursor = 0; return exports.default(props); };
  const card = elements(renderParent()).find(node => node.type?.name === 'FocusCard');
  let noteWrites = 0;
  function render() { slots = cardSlots; cursor = 0; effectCursor = 0; const tree = card.type({ ...card.props, onNote: async () => { noteWrites++; return true; } }); pending.splice(0).forEach(effect => effect()); return tree; }
  const text = (tree: any, value: string) => elements(tree).find(node => node.props.children === value);
  render();
  assert.ok(elements(renderParent()).some(node => node.props.className?.includes('max-w-[680px]')));
  let tree = render(); elements(tree).find(node => node.props['aria-label'] === 'AI点评').props.onClick(); tree = render();
  assert.ok(text(tree, '录完后将对照参考稿给出红黄绿评分与改写建议。'));
  assert.match(tree.props.className, /lg:grid-cols-\[minmax\(0,680px\)_340px\]/u);
  assert.ok(elements(renderParent()).some(node => node.props.className?.includes('max-w-[1044px]')));
  drill.recordedBlob = new Blob(['one']); render(); tree = render();
  assert.equal(requests.length, 1); assert.ok(text(tree, '正在转写并对照参考稿评测…'));
  assert.equal((requests[0].init.body as FormData).get('itemId'), 'one');
  drill.preferences.aiReview = false; render(); drill.preferences.aiReview = true; render();
  assert.equal(requests.length, 1);
  drill.recordedBlob = new Blob(['two']); render();
  assert.equal(requests[0].init.signal!.aborted, true); assert.equal(requests.length, 2);
  const result = { transcript: '発言', score: 85, level: 'green', verdict: '清晰', missing_points: [], fixes: [{ said: 'やった', better: '取り組みました' }] };
  requests[0].resolve(Response.json({ ...result, verdict: 'stale' }));
  requests[1].resolve(Response.json(result));
  await new Promise(resolve => setImmediate(resolve)); tree = render();
  assert.ok(text(tree, '清晰')); assert.equal(!!text(tree, 'stale'), false);
  assert.ok(text(tree, '过关')); assert.ok(text(tree, '要点已覆盖'));
  assert.match(text(tree, 85 as any).props.className, /text-3xl font-bold tabular-nums text-emerald-700/u);
  assert.ok(elements(tree).some(node => node.props.className?.includes('bg-emerald-600')));
  const panel = elements(tree).find(node => node.props['aria-label'] === 'AI 点评');
  assert.equal(elements(panel).filter(node => node.props.className?.includes('font-bold')).length, 1);
  assert.equal(elements(panel).some(node => node.props.className?.includes('line-through')), false);
  assert.equal(text(tree, '填入备注'), undefined);
  assert.equal(noteWrites, 0);
  const fix = elements(panel).find(node => node.props.className === 'space-y-0.5 text-xs');
  assert.equal(fix.props.children.length, 2);
  assert.equal(fix.props.children[0].props.children, result.fixes[0].said);
  assert.equal(fix.props.children[0].props.className, 'text-muted-foreground');
  assert.deepEqual(Array.from(fix.props.children[1].props.children), ['→ ', result.fixes[0].better]);
  assert.equal(fix.props.children[1].props.className, 'text-foreground');
  for (const label of ['重新评测', '查看转写 ▸']) assert.match(text(tree, label).props.className, /font-normal text-muted-foreground/u);
  text(tree, '查看转写 ▸').props.onClick(); tree = render(); assert.ok(text(tree, '発言'));
  assert.equal(text(tree, '收起转写 ▾').props['aria-expanded'], true);
  assert.match(text(tree, '收起转写 ▾').props.className, /font-normal text-muted-foreground/u);
  text(tree, '收起转写 ▾').props.onClick(); tree = render(); assert.equal(text(tree, '発言'), undefined);
  assert.equal(noteWrites, 0);
  for (const [level, score, label, color] of [['yellow', 65, '待打磨', 'text-amber-600'], ['red', 40, '需重练', 'text-red-600']] as const) {
    text(tree, '重新评测').props.onClick();
    requests.at(-1)!.resolve(Response.json({ ...result, level, score, missing_points: ['成果'] }));
    await new Promise(resolve => setImmediate(resolve)); tree = render();
    assert.ok(text(tree, label)); assert.ok(text(tree, '成果'));
    assert.ok(text(tree, score as any).props.className.includes(color));
  }
  text(tree, '重新评测').props.onClick(); requests.at(-1)!.resolve(Response.json({ error: 'AI 点评服务暂不可用，请重试。' }, { status: 502 }));
  await new Promise(resolve => setImmediate(resolve)); tree = render(); assert.ok(text(tree, '重试'));
  assert.match(text(tree, '立即评测').props.className, /font-normal text-muted-foreground/u);
  text(tree, '重试').props.onClick();
  drill.recordedBlob = null; render(); tree = render(); assert.equal(requests.at(-1)!.init.signal!.aborted, true);
  assert.ok(text(tree, '录完后将对照参考稿给出红黄绿评分与改写建议。'));
  drill.recordedBlob = new Blob(['three']); render(); effects.forEach(effect => effect.cleanup?.());
  assert.equal(requests.at(-1)!.init.signal!.aborted, true);
});
