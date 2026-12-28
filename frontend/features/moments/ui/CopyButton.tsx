'use client';
import { useEffect, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { useLanguage } from '../../../shared/i18n/LanguageProvider';
import s from './moments.module.css';

export const copyFailed = '复制失败，请手动选择文本。';
/** Copies one note. The icon turns into a tick for a moment; a failure is told to the page, which has room for the words. */
export default function CopyButton({ text, done }: { text: string; done: (ok: boolean) => void }) {
  const { t } = useLanguage();
  const [copied, setCopied] = useState(0);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(0), 1800);
    return () => clearTimeout(timer);
  }, [copied]);
  async function copy() {
    try { await navigator.clipboard.writeText(text); setCopied(Date.now()); done(true); } catch { setCopied(0); done(false); }
  }
  return <><button type="button" className={s.icon} aria-label={t('复制')} title={t('复制')} onClick={() => void copy()}>{copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}</button>
    <span className="sr-only" role="status">{copied ? t('已复制。') : ''}</span></>;
}
