'use client';

import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';

/** A small click menu: closes on outside click, Escape, or when an item calls `close`. */
export function DropdownMenu({ trigger, label, align = 'end', className = '', triggerClassName = '', disabled, children }: {
  trigger: ReactNode; label: string; align?: 'start' | 'end'; className?: string; triggerClassName?: string; disabled?: boolean;
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false), id = useId(), root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', outside); document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape); };
  }, [open]);
  return <div ref={root} className={`relative ${className}`}>
    <button type="button" aria-label={label} title={label} aria-expanded={open} aria-controls={open ? id : undefined} disabled={disabled} className={`inline-flex h-10 md:h-8 items-center justify-center gap-2 rounded-md border border-input bg-background px-3 md:px-2.5 text-sm font-medium hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 ${triggerClassName}`} onClick={() => setOpen(value => !value)}>{trigger}</button>
    {open && <div id={id} className={`absolute top-full z-20 mt-1 max-h-80 min-w-48 max-w-[calc(100vw_-_2rem)] overflow-y-auto rounded-md border bg-background p-1 shadow-md ${align === 'end' ? 'right-0' : 'left-0'}`}>{children(() => setOpen(false))}</div>}
  </div>;
}

export function DropdownMenuItem({ className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" className={`flex min-h-11 md:min-h-8 w-full items-center gap-2 rounded-sm px-3 text-left text-sm hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 ${className}`} {...props}/>;
}
