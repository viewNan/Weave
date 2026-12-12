'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { Lightbulb, Plus, Trash2, X } from 'lucide-react';
import { Button } from '../../../components/ui/button';
import { Input } from '../../../components/ui/input';
import { Textarea } from '../../../components/ui/textarea';
import { useLanguage } from '../../../shared/i18n/LanguageProvider';

type Strategy = { title: string; body: string };
const storageKey = 'practice-strategies';
const defaults: Strategy[] = [
  { title: '型 1｜经历行动型（怎么做的 / 怎么解决的）', body: '结论 → 当时课题 → 自己的具体工夫（1–2点） → 变化/结果' },
  { title: '型 2｜判断选择型（为什么选 A / 怎么决策）', body: '结论 → 判断基准（比较维度） → 放弃另一方案的理由 → 实际结果' },
  { title: '型 3｜质询压力型（样本少 / 局限 / 反对 / 转行）', body: '先正面承认事实或局限 → 客观原因或权衡 → 已采取的补救 / 今后课题' },
  { title: '型 4｜观点假设型（如果发生 XX 怎么办）', body: '结论（核心原则） → 拆分判断条件 → 具体沟通与行动步骤' },
];
function stored(): Strategy[] {
  try {
    const value = JSON.parse(localStorage.getItem(storageKey) ?? 'null');
    if (Array.isArray(value) && value.every(entry => typeof entry?.title === 'string' && typeof entry?.body === 'string')) return value;
  } catch { /* Unreadable storage falls back to the built-in cards. */ }
  return defaults;
}

/** A non-modal floating panel; its open state belongs to the workspace. */
export default function StrategyDrawer({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { t } = useLanguage(), id = useId(), ball = useRef<HTMLButtonElement>(null), root = useRef<HTMLDivElement>(null);
  const [cards, setCards] = useState(stored), [editing, setEditing] = useState(false), [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!open) return;
    const escape = (event: KeyboardEvent) => {
      // A modal opened above this panel keeps Escape for itself.
      if (document.querySelector('dialog[open]') && !ball.current?.closest('dialog')) return;
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); onOpenChange(false); ball.current?.focus(); } };
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) onOpenChange(false); };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', escape, true);
    return () => { document.removeEventListener('keydown', escape, true); document.removeEventListener('pointerdown', outside, true); };
  }, [open, onOpenChange]);
  function close() { onOpenChange(false); ball.current?.focus(); }
  function change(next: Strategy[]) {
    setCards(next);
    try { localStorage.setItem(storageKey, JSON.stringify(next)); setFailed(false); } catch { setFailed(true); }
  }
  const edit = (index: number, value: Partial<Strategy>) => change(cards.map((card, position) => position === index ? { ...card, ...value } : card));
  return <div ref={root} className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] right-3 z-30" onKeyDown={event => { if (open && event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); } }}>
    <Button ref={ball} type="button" size="icon" className="h-11 w-11 rounded-full border shadow-md" aria-label={t('回答思路')} title={t('回答思路')} aria-expanded={open} aria-controls={id} onClick={() => onOpenChange(!open)}><Lightbulb size={19}/></Button>
    {open && <section id={id} role="region" aria-label={t('回答思路')} className="absolute bottom-14 right-0 flex w-80 max-w-[calc(100vw_-_1.5rem)] flex-col overflow-hidden rounded-lg border bg-background text-foreground shadow-xl" style={{ maxHeight: 'calc(100dvh - 7rem)' }}>
      <div className="sticky top-0 flex items-center justify-between gap-2 border-b bg-background px-4 py-2"><h2 className="text-sm font-semibold">{t('回答思路')}</h2><div className="flex gap-1"><Button variant="ghost" className="h-11" onClick={() => setEditing(value => !value)}>{t(editing ? '完成' : '编辑')}</Button><Button variant="ghost" size="icon" className="h-11 w-11" aria-label={t('关闭')} onClick={close}><X size={18}/></Button></div></div>
      <div className="min-h-0 space-y-3 overflow-y-auto overscroll-contain p-4">
        {failed && <p role="alert" className="text-xs text-destructive">{t('浏览器无法保存，本次修改仅暂时有效。')}</p>}
        {cards.map((card, index) => editing ? <div key={index} className="space-y-2 rounded-md border p-3">
          <Input aria-label={t('标题')} value={card.title} maxLength={200} onChange={event => edit(index, { title: event.target.value })}/>
          <Textarea className="min-h-24 text-sm" aria-label={t('内容')} value={card.body} maxLength={4000} onChange={event => edit(index, { body: event.target.value })}/>
          <Button variant="ghost" className="h-9 text-xs" onClick={() => { if (window.confirm(t('删除这张速查卡？'))) change(cards.filter((_, position) => position !== index)); }}><Trash2 size={14}/>{t('删除')}</Button>
        </div> : <div key={index} className="space-y-1 rounded-md border bg-card p-3"><h3 className="text-sm font-medium">{t(card.title)}</h3><p className="whitespace-pre-wrap break-words text-sm leading-6 text-muted-foreground">{t(card.body)}</p></div>)}
        {editing && <Button variant="outline" className="h-11 w-full" onClick={() => change([...cards, { title: '', body: '' }])}><Plus size={15}/>{t('新增速查卡')}</Button>}
        <p className="text-xs text-muted-foreground">{t('速查卡只保存在这台设备的浏览器中。')}</p>
      </div>
    </section>}
  </div>;
}
