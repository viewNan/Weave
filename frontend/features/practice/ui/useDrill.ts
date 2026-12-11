'use client';

import { useEffect, useRef, useState } from 'react';
import { advanceCountdown, chunkJapanese, defaultDrillPreferences, estimateTtsDuration, parseDrillPreferences, pickJapaneseVoice, resetCountdown, serializeDrillPreferences, skipCountdown, startCountdown, type Countdown, type DrillPreferences } from '../drill';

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
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [recordingSeconds, setRecordingSeconds] = useState(0), [recordedDuration, setRecordedDuration] = useState(0);
  const [error, setError] = useState(''), [countdown, setCountdown] = useState(resetCountdown), [now, setNow] = useState(0);
  const resources = useRef({ generation: 0, micGeneration: 0, recorderGeneration: 0, requesting: false, fallback: undefined as ReturnType<typeof setTimeout> | undefined, timer: undefined as ReturnType<typeof setInterval> | undefined,
    recordStartedAt: 0, recordingTimer: undefined as ReturnType<typeof setInterval> | undefined,
    recorder: null as MediaRecorder | null, stream: null as MediaStream | null, url: '', audio: null as AudioContext | null });
  const clock = useRef<Countdown>(resetCountdown());
  const voice = pickJapaneseVoice(voices);
  const autoPipeline = useRef(false), autoStarted = useRef(false);
  const latest = useRef({ preferences, record, stopRecording });
  latest.current = { preferences, record, stopRecording };
  function updateClock(value: Countdown) { clock.current = value; setCountdown(value); setNow(Date.now()); }
  function stopRecording() {
    const resource = resources.current;
    resource.micGeneration++; resource.requesting = false; setRequesting(false);
    if (resource.recorder?.state === 'recording') resource.recorder.stop();
    resource.stream?.getTracks().forEach(track => track.stop()); resource.stream = null;
    clearInterval(resource.recordingTimer); setRecordingSeconds(0); setRecording(false);
  }
  function stopMedia(preserveRecorded = false) {
    const resource = resources.current;
    resource.generation++; resource.recorderGeneration++; clearTimeout(resource.fallback);
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    stopRecording(); setSpeaking(false); setRequesting(false);
    if (!preserveRecorded) {
      if (resource.url) URL.revokeObjectURL(resource.url);
      resource.url = ''; setRecorded(''); setRecordedBlob(null); setRecordedDuration(0);
    }
  }
  function stopActivity(preserveRecorded = false) {
    autoPipeline.current = false;
    stopMedia(preserveRecorded); clearInterval(resources.current.timer); updateClock(resetCountdown());
    const resource = resources.current;
    if (resource.audio) void resource.audio.close().catch(() => {});
    resource.audio = null;
  }
  function stop() { autoStarted.current = true; stopActivity(); }
  function pause() {
    autoPipeline.current = false; autoStarted.current = true;
    const resource = resources.current;
    resource.generation++; clearTimeout(resource.fallback);
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    setSpeaking(false); clearInterval(resource.timer); updateClock(resetCountdown());
    stopRecording();
  }
  function savePreferences(next: DrillPreferences) {
    latest.current.preferences = next; setPreferences(next);
    try { localStorage.setItem('practice-drill', serializeDrillPreferences(next)); } catch { /* Keep the in-memory choice. */ }
  }
  function setAiReview(next: boolean) { savePreferences({ ...latest.current.preferences, aiReview: next }); }
  function startAutoRun() { autoStarted.current = true; playSpeech(true); }
  function setAuto(next: boolean) {
    savePreferences({ ...latest.current.preferences, auto: next });
    if (!next) pause();
    else if (!disabled && !inactive && !speaking && !recording && !requesting && clock.current.phase === 'idle') {
      autoStarted.current = false;
      if (voice) startAutoRun();
    }
  }
  function transition(next: Countdown) {
    if (clock.current.phase !== next.phase) {
      beep(next.phase);
      if (autoPipeline.current && next.phase === 'speak' && resources.current.recorder?.state !== 'recording' && !resources.current.requesting) void latest.current.record();
      if (autoPipeline.current && next.phase === 'done') { autoPipeline.current = false; latest.current.stopRecording(); }
    }
    updateClock(next);
  }
  function unlockAudio() {
    try {
      resources.current.audio ??= new AudioContext();
      void resources.current.audio.resume().catch(() => {});
    } catch { /* Countdown and live status work without audio support. */ }
  }
  function beep(phase: Countdown['phase']) {
    const context = resources.current.audio;
    if (!context || context.state !== 'running' || (phase !== 'speak' && phase !== 'done')) return;
    const duration = phase === 'speak' ? 0.12 : 0.10;
    for (const offset of phase === 'speak' ? [0] : [0, 0.16]) {
      const start = context.currentTime + offset;
      const oscillator = context.createOscillator(), gain = context.createGain();
      oscillator.frequency.value = phase === 'speak' ? 880 : 520; gain.gain.setValueAtTime(0.035, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
      oscillator.connect(gain); gain.connect(context.destination);
      oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
      oscillator.start(start); oscillator.stop(start + duration);
    }
  }
  useEffect(() => {
    const loadVoices = () => setVoices(window.speechSynthesis.getVoices());
    if ('speechSynthesis' in window) { loadVoices(); window.speechSynthesis.addEventListener('voiceschanged', loadVoices); }
    const hidden = () => { if (document.hidden) { autoStarted.current = true; stopActivity(true); } };
    document.addEventListener('visibilitychange', hidden);
    return () => {
      document.removeEventListener('visibilitychange', hidden);
      if ('speechSynthesis' in window) window.speechSynthesis.removeEventListener('voiceschanged', loadVoices);
      stopActivity();
    };
  }, []);
  useEffect(() => { if (inactive) stop(); }, [inactive]);
  useEffect(() => {
    if (preferences.auto && !disabled && !inactive && !autoStarted.current && voice) startAutoRun();
  }, [preferences.auto, voice, disabled, inactive]);
  useEffect(() => {
    if (countdown.phase !== 'prep' && countdown.phase !== 'speak') return;
    const timer = setInterval(() => {
      transition(advanceCountdown(clock.current, Date.now()));
    }, 100);
    resources.current.timer = timer;
    return () => clearInterval(timer);
  }, [countdown.phase]);
  function configure(next: DrillPreferences) {
    stop(); savePreferences(next); setRevealed(false);
  }
  function play() { autoPipeline.current = false; playSpeech(false); }
  function playSpeech(automatic: boolean) {
    if (disabled || !voice || (preferences.blind && preferences.oneShot && played)) return;
    autoStarted.current = true; stopActivity(true); autoPipeline.current = automatic; unlockAudio(); setError(''); setSpeaking(true);
    const generation = resources.current.generation, chunks = chunkJapanese(prompt);
    function next(index: number) {
      if (generation !== resources.current.generation) return;
      if (index >= chunks.length) {
        setSpeaking(false);
        const preset = latest.current.preferences.preset;
        updateClock(startCountdown(preset));
        if (preset === 'off' && autoPipeline.current) void latest.current.record();
        return;
      }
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
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') { autoPipeline.current = false; setError('此浏览器不支持麦克风录音。'); return; }
    const generation = resources.current.micGeneration, recorderGeneration = resources.current.recorderGeneration;
    resources.current.requesting = true; setRequesting(true);
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (generation !== resources.current.micGeneration) { stream.getTracks().forEach(track => track.stop()); return; }
      resources.current.stream = stream;
      const recorder = new MediaRecorder(stream), chunks: BlobPart[] = [];
      resources.current.recorder = recorder;
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      recorder.onstop = () => {
        stream!.getTracks().forEach(track => track.stop());
        if (recorderGeneration !== resources.current.recorderGeneration) return;
        clearInterval(resources.current.recordingTimer); setRecordingSeconds(0); setRecording(false);
        if (chunks.length) { const blob = new Blob(chunks, { type: recorder.mimeType }); setRecordedBlob(blob); const url = URL.createObjectURL(blob); resources.current.url = url; setRecorded(url); setRecordedDuration(Math.max(1, Math.round((Date.now() - recordStartedAt) / 1000))); }
      };
      recorder.onerror = () => { if (recorderGeneration === resources.current.recorderGeneration) { stop(); setError('录音失败，请重试。'); } };
      recorder.start();
      const recordStartedAt = Date.now();
      resources.current.recordStartedAt = recordStartedAt;
      setRecordingSeconds(0); setRecording(true);
      resources.current.recordingTimer = setInterval(() => setRecordingSeconds(Math.max(0, Math.floor((Date.now() - resources.current.recordStartedAt) / 1000))), 250);
    } catch (failure) {
      stream?.getTracks().forEach(track => track.stop());
      if (generation === resources.current.micGeneration) { autoPipeline.current = false; setError(failure instanceof DOMException && (failure.name === 'NotAllowedError' || failure.name === 'SecurityError') ? '麦克风权限被拒绝，请在浏览器设置中允许。' : '无法打开麦克风，请检查设备。'); }
    } finally { if (generation === resources.current.micGeneration) { resources.current.requesting = false; setRequesting(false); } }
  }
  return { preferences, configure, setAuto, setAiReview, pause, revealed, setRevealed, voice, speaking, played, play, stop,
    recording, recordingSeconds, requesting, recorded, recordedBlob, recordedDuration, record, stopRecording, error, countdown, now,
    start: () => { if (!disabled && !speaking) { unlockAudio(); updateClock(startCountdown(preferences.preset)); } },
    skip: () => transition(skipCountdown(clock.current)) };
}
