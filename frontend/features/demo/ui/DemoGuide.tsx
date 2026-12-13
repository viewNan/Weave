'use client';
import { useEffect, useState } from 'react';
import { ArrowRight, Dices, MessageCircleQuestion, UtensilsCrossed, X } from 'lucide-react';
import { Button } from '../../../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../../components/ui/card';
import { useLanguage } from '../../../shared/i18n/LanguageProvider';

const steps = [
  { href: '/console/practice', label: '试着回答一道冷知识', icon: MessageCircleQuestion },
  { href: '/console/study', label: '用转盘决定接下来做什么', icon: Dices },
  { href: '/console/eat/daily', label: '看看今天的推荐菜单', icon: UtensilsCrossed },
];
const closedKey = 'demo-guide-closed';

/** First steps for demo visitors, on the Console overview. Closing it is remembered in this browser. */
export default function DemoGuide() {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  useEffect(() => { try { setOpen(localStorage.getItem(closedKey) !== '1'); } catch { setOpen(true); } }, []);
  function close() { setOpen(false); try { localStorage.setItem(closedKey, '1'); } catch {} }
  if (!open) return null;
  return <Card>
    <CardHeader className="!p-4 !pb-2 sm:!p-6 sm:!pb-3"><div className="flex items-center justify-between gap-2"><CardTitle className="text-lg">{t('第一次来？')}</CardTitle><Button variant="ghost" size="icon" className="shrink-0" aria-label={t('关闭使用提示')} onClick={close}><X size={18}/></Button></div><CardDescription>{t('可以放心点：数据每天 4:00（日本时间）会恢复原样。')}</CardDescription></CardHeader>
    <CardContent className="!px-2 !pb-2 sm:!px-4 sm:!pb-4"><ul className="divide-y">{steps.map(({ href, label, icon: Icon }) => <li key={href}><a href={href} className="flex min-h-12 items-center gap-3 rounded-md px-2 text-sm font-medium hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><Icon className="shrink-0 text-muted-foreground" size={18}/><span className="min-w-0 flex-1 truncate">{t(label)}</span><ArrowRight className="shrink-0 text-muted-foreground" size={16}/></a></li>)}</ul></CardContent>
  </Card>;
}
