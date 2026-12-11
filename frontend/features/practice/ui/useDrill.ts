'use client';

import { useEffect, useRef, useState } from 'react';
import { advanceCountdown, chunkJapanese, defaultDrillPreferences, estimateTtsDuration, parseDrillPreferences, resetCountdown, serializeDrillPreferences, skipCountdown, startCountdown, type Countdown, type DrillPreferences } from '../drill';

function readDrillPreferences(): DrillPreferences {
  try {
    return typeof window !== 'undefined' ? parseDrillPreferences(localStorage.getItem('practice-drill')) : { ...defaultDrillPreferences };
  } catch { return { ...defaultDrillPreferences }; }
}

/** Owned by the keyed FocusCard; no media survives a card visit. */
export function useDrill(prompt: string, disabled: boolean, inactive: boolean) {
  const [preferences, setPreferences] = useState(() => readDrillPreferences());
  const [revealed, setRevealed] = useState(false);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [speaking, setSpeaking] = useState(false), [played, setPlayed] = useState(false);
  const [recording, setRecording] = useState(false), [requesting, setRequesting] = useState(false), [recorded, setRecorded] = useState('');
  const [error, setError] = useState(''), [countdown, setCountdown] = useState(resetCountdown), [now, setNow] = useState(0);
  const resources = useRef({ generation: 0, fallback: undefined as ReturnType<typeof setTimeout> | undefined, timer: undefined as ReturnType<typeof setInterval> | undefined,
    recorder: null as MediaRecorder | null, stream: null as MediaStream | null, url: '', audio: null as AudioContext | null });
  const clock = useRef<Countdown>(resetCountdown());
  const voice = voices.find(entry => /^ja[-_]JP$/iu.test(entry.lang));
  function updateClock(value: Countdown) { clock.current = value; setCountdown(value); setNow(Date.now()); }
  function stopRecording() {
    const resource = resources.current;
    if (resource.recorder?.state === 'recording') resource.recorder.stop();
    resource.stream?.getTracks().forEach(track => track.stop()); resource.stream = null;
    setRecording(false);
  }
  function stopMedia(preserveRecorded = false) {
    const resource = resources.current;
    resource.generation++; clearTimeout(resource.fallback);
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    stopRecording(); setSpeaking(false); setRequesting(false);
    if (!preserveRecorded) {
      if (resource.url) URL.revokeObjectURL(resource.url);
      resource.url = ''; setRecorded('');
    }
  }
  function stopActivity(preserveRecorded = false) {
    stopMedia(preserveRecorded); clearInterval(resources.current.timer); updateClock(resetCountdown());
    const resource = resources.current;
    if (resource.audio) void resource.audio.close().catch(() => {});
    resource.audio = null;
  }
  function stop() { stopActivity(); }
  function unlockAudio() {
    try {
      resources.current.audio ??= new AudioContext();
      void resources.current.audio.resume().catch(() => {});
    } catch { /* Countdown and live status work without audio support. */ }
  }
  function beep() {
    const context = resources.current.audio;
    if (!context || context.state !== 'running') return;
    const oscillator = context.createOscillator(), gain = context.createGain();
    oscillator.frequency.value = 660; gain.gain.setValueAtTime(0.035, context.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.12);
    oscillator.connect(gain); gain.connect(context.destination); oscillator.start(); oscillator.stop(context.currentTime + 0.13);
    oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
  }
  useEffect(() => {
    const loadVoices = () => setVoices(window.speechSynthesis.getVoices());
    if ('speechSynthesis' in window) { loadVoices(); window.speechSynthesis.addEventListener('voiceschanged', loadVoices); }
    const hidden = () => { if (document.hidden) stopActivity(true); };
    document.addEventListener('visibilitychange', hidden);
    return () => {
      document.removeEventListener('visibilitychange', hidden);
      if ('speechSynthesis' in window) window.speechSynthesis.removeEventListener('voiceschanged', loadVoices);
      stop();
    };
  }, []);
  useEffect(() => { if (inactive) stop(); }, [inactive]);
  useEffect(() => {
    if (countdown.phase !== 'prep' && countdown.phase !== 'speak') return;
    const timer = setInterval(() => {
      const time = Date.now(), previous = clock.current, next = advanceCountdown(previous, time);
      if (previous.phase !== next.phase) beep();
      clock.current = next; setCountdown(next); setNow(time);
    }, 100);
    resources.current.timer = timer;
    return () => clearInterval(timer);
  }, [countdown.phase]);
  function configure(next: DrillPreferences) {
    stop(); setPreferences(next); setRevealed(false);
    try { localStorage.setItem('practice-drill', serializeDrillPreferences(next)); } catch { /* Keep the in-memory choice. */ }
  }
  function play() {
    if (disabled || !voice || (preferences.blind && preferences.oneShot && played)) return;
    stop(); unlockAudio(); setError(''); setSpeaking(true);
    const generation = resources.current.generation, chunks = chunkJapanese(prompt);
    function next(index: number) {
      if (generation !== resources.current.generation) return;
      if (index >= chunks.length) { setSpeaking(false); updateClock(startCountdown(preferences.preset)); return; }
      const utterance = new SpeechSynthesisUtterance(chunks[index]);
      utterance.voice = voice!; utterance.lang = 'ja-JP'; utterance.rate = preferences.rate;
      let finished = false;
      const finish = (fallback = false) => {
        if (finished || generation !== resources.current.generation) return;
        finished = true; clearTimeout(resources.current.fallback); setPlayed(true);
        if (fallback) window.speechSynthesis.cancel();
        next(index + 1);
      };
      utterance.onstart = () => { if (generation === resources.current.generation) setPlayed(true); };
      utterance.onend = () => finish();
      utterance.onerror = () => { if (!finished && generation === resources.current.generation) { stop(); setError('日语朗读失败，请重试。'); } };
      resources.current.fallback = setTimeout(() => finish(true), estimateTtsDuration(chunks[index], preferences.rate));
      try { window.speechSynthesis.speak(utterance); }
      catch { stop(); setError('日语朗读失败，请重试。'); }
    }
    next(0);
  }
  async function record() {
    if (disabled) return;
    stopMedia(); setError('');
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') { setError('此浏览器不支持麦克风录音。'); return; }
    const generation = resources.current.generation;
    setRequesting(true);
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (generation !== resources.current.generation) { stream.getTracks().forEach(track => track.stop()); return; }
      resources.current.stream = stream;
      const recorder = new MediaRecorder(stream), chunks: BlobPart[] = [];
      resources.current.recorder = recorder;
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      recorder.onstop = () => {
        stream!.getTracks().forEach(track => track.stop());
        if (generation !== resources.current.generation) return;
        setRecording(false);
        if (chunks.length) { const url = URL.createObjectURL(new Blob(chunks, { type: recorder.mimeType })); resources.current.url = url; setRecorded(url); }
      };
      recorder.onerror = () => { if (generation === resources.current.generation) { stop(); setError('录音失败，请重试。'); } };
      recorder.start(); setRecording(true);
    } catch (failure) {
      stream?.getTracks().forEach(track => track.stop());
      if (generation === resources.current.generation) setError(failure instanceof DOMException && (failure.name === 'NotAllowedError' || failure.name === 'SecurityError') ? '麦克风权限被拒绝，请在浏览器设置中允许。' : '无法打开麦克风，请检查设备。');
    } finally { if (generation === resources.current.generation) setRequesting(false); }
  }
  return { preferences, configure, revealed, setRevealed, voice, speaking, played, play, stop,
    recording, requesting, recorded, record, stopRecording, error, countdown, now,
    start: () => { if (!disabled && !speaking) { unlockAudio(); updateClock(startCountdown(preferences.preset)); } },
    skip: () => { const next = skipCountdown(clock.current); if (next.phase !== clock.current.phase) beep(); updateClock(next); } };
}
