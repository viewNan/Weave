'use client';
import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, ExternalLink, X } from 'lucide-react';
import { useLanguage } from '../../../shared/i18n/LanguageProvider';
import type { CollectionImage } from '../domain';
import { imageUrl } from './client';

/** Pictures on the whole screen. A click switches between fitting the screen and full size. */
export default function Viewer({ images, start, alt, close }: { images: CollectionImage[]; start: number; alt: string; close: () => void }) {
  const { t } = useLanguage(), dialog = useRef<HTMLDialogElement>(null), [index, setIndex] = useState(start), [full, setFull] = useState(false);
  useEffect(() => { const element = dialog.current; element?.showModal(); return () => element?.close(); }, []);
  const move = (step: number) => { setFull(false); setIndex(value => (value + step + images.length) % images.length); };
  const button = 'grid h-11 w-11 place-items-center rounded-md bg-black/60 text-white hover:bg-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white';
  return <dialog ref={dialog} aria-label={t('看大图')} onCancel={event => { event.preventDefault(); close(); }} onKeyDown={event => { if (images.length > 1 && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) { event.preventDefault(); move(event.key === 'ArrowLeft' ? -1 : 1); } }}
    style={{ height: '100dvh', overflow: 'hidden' }} className="m-0 h-dvh max-h-none w-screen max-w-none bg-neutral-950 p-0 text-white">
    <div className="h-full overflow-auto"><button type="button" autoFocus aria-label={full ? t('缩小到整屏') : t('放大到原尺寸')} className={`grid min-h-full min-w-full place-items-center outline-none ${full ? 'w-max cursor-zoom-out' : 'h-full w-full cursor-zoom-in'}`} onClick={() => setFull(value => !value)}>
      <img key={images[index].id} src={imageUrl(images[index].id)} alt={alt} className={full ? 'max-w-none' : 'max-h-dvh max-w-full object-contain'} /></button></div>
    <div className="absolute right-3 top-3 flex gap-2"><a href={imageUrl(images[index].id)} target="_blank" rel="noreferrer" className={button} aria-label={t('打开原图')} title={t('打开原图')}><ExternalLink size={20} /></a><button type="button" className={button} aria-label={t('关闭')} title={t('关闭')} onClick={close}><X size={20} /></button></div>
    {images.length > 1 && <><button type="button" className={`${button} absolute left-3 top-1/2 -translate-y-1/2`} aria-label={t('上一张')} title={t('上一张')} onClick={() => move(-1)}><ChevronLeft size={22} /></button><button type="button" className={`${button} absolute right-3 top-1/2 -translate-y-1/2`} aria-label={t('下一张')} title={t('下一张')} onClick={() => move(1)}><ChevronRight size={22} /></button>
      <p aria-live="polite" className="absolute bottom-4 left-1/2 -translate-x-1/2 rounded-md bg-black/60 px-3 py-1 text-sm">{index + 1} / {images.length}</p></>}
  </dialog>;
}
