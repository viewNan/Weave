'use client';
import { useEffect, useRef, useState } from 'react';
import { isWebUrl } from '../../practice/domain';
import { busyElsewhere } from './lists';

/** Pictures or a link that came from outside the page. */
export type Incoming = { files: File[]; url: string };
function incoming(data: DataTransfer | null): Incoming | null {
  const files = [...data?.files ?? []].filter(file => file.type.startsWith('image/')), text = (data?.getData('text/uri-list') || data?.getData('text/plain') || '').trim();
  if (files.length) return { files, url: '' };
  return !/\s/u.test(text) && isWebUrl(text) ? { files: [], url: text } : null;
}
/** Pasting on the page, or dropping something from outside on it. Returns whether something is being held over the page. */
export function useIncoming(enabled: boolean, receive: (value: Incoming) => void) {
  const [over, setOver] = useState(false), handler = useRef(receive);
  handler.current = receive;
  useEffect(() => {
    if (!enabled) return;
    // What starts on this page (an item on its way to a folder) is not something new.
    let own = false;
    const outside = (event: DragEvent) => !own && !document.querySelector('dialog[open]') && !!event.dataTransfer?.types.some(type => type === 'Files' || type === 'text/uri-list');
    const listeners: [string, (event: never) => void][] = [
      ['paste', (event: ClipboardEvent) => { if (busyElsewhere(event.target)) return; const value = incoming(event.clipboardData); if (value) { event.preventDefault(); handler.current(value); } }],
      ['dragstart', () => { own = true; }], ['dragend', () => { own = false; }],
      ['dragover', (event: DragEvent) => { if (outside(event)) { event.preventDefault(); setOver(true); } }],
      ['dragleave', (event: DragEvent) => { if (!event.relatedTarget) setOver(false); }],
      ['drop', (event: DragEvent) => { setOver(false); if (!outside(event)) return; event.preventDefault(); const value = incoming(event.dataTransfer); if (value) handler.current(value); }],
    ];
    for (const [name, listener] of listeners) window.addEventListener(name, listener as EventListener);
    return () => { for (const [name, listener] of listeners) window.removeEventListener(name, listener as EventListener); };
  }, [enabled]);
  return over;
}
