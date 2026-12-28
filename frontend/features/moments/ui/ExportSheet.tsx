'use client';
import { useEffect, useRef, useState } from 'react';
import { Copy, Download, X } from 'lucide-react';
import { useLanguage } from '../../../shared/i18n/LanguageProvider';
import { exportMoments, type ExportRange } from '../export';
import type { Data } from './Moments';
import s from './moments.module.css';

const ranges: { key: ExportRange; label: string }[] = [{ key: 'month', label: '这个月' }, { key: 'half', label: '最近半年' }, { key: 'all', label: '全部' }];
export default function ExportSheet({ data, close }: { data: Data; close: () => void }) {
  const { t } = useLanguage();
  const ref = useRef<HTMLDialogElement>(null);
  const [range, setRange] = useState<ExportRange>('all'), [note, setNote] = useState(''), [how, setHow] = useState(false);
  useEffect(() => { const dialog = ref.current; dialog?.showModal(); return () => dialog?.close(); }, []);
  const text = exportMoments(data.moments, data.months, range, data.today, t);
  function download() {
    const link = document.createElement('a'), url = URL.createObjectURL(new Blob([text], { type: 'text/markdown;charset=utf-8' }));
    link.href = url; link.download = `weave-moments-${data.today}.md`; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function copy() { try { await navigator.clipboard.writeText(text); setNote('已复制。'); } catch { setNote('没复制上，可以存成文件。'); } }
  return <dialog ref={ref} className={s.sheet} aria-label={t('导出')} onCancel={event => { event.preventDefault(); close(); }} onClick={event => { if (event.target === event.currentTarget) close(); }}><div>
    <header><h2>{t('导出')}</h2><button type="button" className={s.icon} aria-label={t('关闭')} title={t('关闭')} onClick={close}><X aria-hidden="true" /></button></header>
    <div className={s.tags} role="group" aria-label={t('导出哪段时间')}>{ranges.map(item => <button key={item.key} type="button" aria-pressed={range === item.key} onClick={() => { setRange(item.key); setNote(''); }}>{t(item.label)}</button>)}</div>
    <pre tabIndex={0}>{text}</pre>
    <div className={s.two}><button type="button" aria-label={t('存成文件')} title={t('存成文件')} onClick={download}><Download aria-hidden="true" /></button><button type="button" className={s.save} aria-label={t('复制全文')} title={t('复制全文')} onClick={() => void copy()}><Copy aria-hidden="true" /></button></div>
    <p className={s.small} role="status">{note && t(note)}</p>
    <p className={s.small}>{t('也可以让 Claude 直接看、帮你记。')}<button type="button" className={s.link} aria-expanded={how} onClick={() => setHow(!how)}>{t('怎么连上')}</button></p>
    {how && <p className={s.small}>{t('在 Claude 的设置里找到“连接器”，添加自定义连接器，填这个地址，再按提示同意。它能看、能帮你记，不能改也不能删。')}<code>{`${location.origin}/mcp`}</code></p>}
  </div></dialog>;
}
