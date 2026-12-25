'use client';
import { useEffect, useRef, useState } from 'react';
import { unreachable } from '../../../shared/network';

const LONGEST_MS = 5 * 60_000;
export type Heard = { raw: string; clean: string };

/** Records one stretch of speech and turns it into text. A failed upload keeps the recording, so it can be sent again. */
export function useVoice(onHeard: (heard: Heard) => void) {
  const [state, setState] = useState<'idle' | 'starting' | 'hearing' | 'working'>('idle');
  const [error, setError] = useState(''), [unsent, setUnsent] = useState<Blob | null>(null);
  const current = useRef<{ recorder?: MediaRecorder; stream?: MediaStream; timer?: ReturnType<typeof setTimeout>; gone: boolean }>({ gone: false });
  const heard = useRef(onHeard);
  heard.current = onHeard;
  function release() {
    clearTimeout(current.current.timer);
    current.current.stream?.getTracks().forEach(track => track.stop()); current.current.stream = undefined;
  }
  useEffect(() => {
    const resource = current.current;
    resource.gone = false;
    return () => { resource.gone = true; clearTimeout(resource.timer); resource.stream?.getTracks().forEach(track => track.stop()); };
  }, []);

  async function send(audio: Blob) {
    setState('working'); setError(''); setUnsent(null);
    let worthRetrying = true;
    try {
      const form = new FormData();
      form.append('audio', audio);
      const response = await fetch('/api/internal/moments/transcribe', { method: 'POST', body: form }).catch(unreachable);
      const body = await response.json().catch(() => null);
      worthRetrying = response.status !== 422; // 422: nothing was heard.
      if (!response.ok || typeof body?.clean !== 'string') throw new Error(body?.error ?? '没转成文字，再试一次？');
      if (!current.current.gone) heard.current(body);
    } catch (failure) {
      if (worthRetrying) setUnsent(audio);
      setError(failure instanceof Error ? failure.message : '没转成文字，再试一次？');
    } finally { setState('idle'); }
  }
  async function start() {
    setError(''); setUnsent(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') { setError('此浏览器不支持麦克风录音。'); return; }
    setState('starting');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (current.current.gone) { stream.getTracks().forEach(track => track.stop()); return; }
      current.current.stream = stream;
      const recorder = new MediaRecorder(stream, { audioBitsPerSecond: 48_000 }), chunks: BlobPart[] = [];
      current.current.recorder = recorder;
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      recorder.onstop = () => {
        release();
        if (current.current.gone) return;
        if (chunks.length) void send(new Blob(chunks, { type: recorder.mimeType }));
        else { setState('idle'); setError('没听清，再说一次？'); }
      };
      recorder.start();
      current.current.timer = setTimeout(stop, LONGEST_MS);
      setState('hearing');
    } catch (failure) {
      release(); setState('idle');
      setError(failure instanceof DOMException && (failure.name === 'NotAllowedError' || failure.name === 'SecurityError') ? '麦克风权限被拒绝，请在浏览器设置中允许。' : '无法打开麦克风，请检查设备。');
    }
  }
  function stop() { if (current.current.recorder?.state === 'recording') current.current.recorder.stop(); }
  return { state, error, start, stop, clearError: () => setError(''), retry: unsent ? () => void send(unsent) : undefined };
}
