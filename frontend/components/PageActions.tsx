'use client';
import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/** Puts a page's own buttons into the bar the Console draws above every page. They are drawn elsewhere, so a surrounding
 *  <fieldset disabled> does not reach them: pass `disabled` to each button. */
export function PageActions({ children }: { children: ReactNode }) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useEffect(() => { setSlot(document.getElementById('console-actions')); }, []);
  return slot && createPortal(children, slot);
}
