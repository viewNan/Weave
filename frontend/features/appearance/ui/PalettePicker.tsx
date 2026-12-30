'use client';
import { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import { useLanguage } from '../../../shared/i18n/LanguageProvider';
import { defaultPalette, isPalette, paletteGroups, paletteKey, type Palette } from '../palettes';

/** Every choice is a small picture of the Console in its own colours; clicking one changes the page at once. */
export default function PalettePicker() {
  const { t } = useLanguage(), [chosen, setChosen] = useState<Palette | null>(null);
  // Read from the page, so the copy in the settings page and the one in the bar always agree.
  useEffect(() => {
    const read = () => { const current = document.documentElement.dataset.palette; setChosen(isPalette(current) ? current : defaultPalette); }, watch = new MutationObserver(read);
    read(); watch.observe(document.documentElement, { attributeFilter: ['data-palette'] }); return () => watch.disconnect();
  }, []);
  function choose(palette: Palette) {
    document.documentElement.dataset.palette = palette;
    try { localStorage.setItem(paletteKey, palette); } catch { /* It still holds until the page is closed. */ }
  }
  return <div className="space-y-5">{paletteGroups.map(group => <div key={group.name} role="group" aria-label={t(group.name)}>
    <h3 className="mb-2 text-sm font-medium">{t(group.name)}</h3>
    <div className="grid grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-3">{group.palettes.map(palette => { const on = chosen === palette.id; return <button key={palette.id} type="button" aria-pressed={on} onClick={() => choose(palette.id)} className="min-w-0 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <span aria-hidden="true" data-palette={palette.id} className={`palette-sample flex h-20 overflow-hidden rounded-md border bg-sidebar p-1 ${on ? 'ring-2 ring-primary ring-offset-2 ring-offset-background' : ''}`}>
        <span className="flex w-[30%] flex-col gap-1.5 p-1 pt-1.5"><i className="h-1.5 rounded-sm bg-sidebar-foreground"/><i className="h-1.5 rounded-sm bg-sidebar-accent"/><i className="h-1.5 rounded-sm bg-sidebar-accent"/></span>
        <span className="flex min-w-0 flex-1 flex-col rounded-[3px] border bg-background"><span className="flex h-4 items-center justify-end border-b px-1"><i className="h-2 w-5 rounded-[2px] bg-primary"/></span><span className="h-3.5 border-b bg-accent"/><span className="flex h-3.5 items-center border-b px-1.5"><i className="h-1 w-2/3 bg-muted-foreground"/></span></span>
      </span>
      <span className={`mt-1.5 flex items-center gap-1 text-[13px] ${on ? 'font-medium' : 'text-muted-foreground'}`}><span className="truncate">{t(palette.name)}</span>{on && <Check size={14} className="shrink-0 text-primary"/>}</span>
    </button>; })}</div></div>)}</div>;
}
