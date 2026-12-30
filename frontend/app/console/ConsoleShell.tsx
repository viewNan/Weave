'use client';
import { useLanguage } from '../../shared/i18n/LanguageProvider';

import { Bell, ChevronDown, ClipboardCheck, Dices, FileText, FolderHeart, Globe2, House, Mail, Map, Menu, Settings, Sparkle, Sun, UtensilsCrossed, X } from 'lucide-react';
import { usePathname } from 'next/navigation';
import { shownInBuild } from '../../shared/demo';
import { useEffect, useState } from 'react';
import { Button } from '../../components/ui/button';
import { Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupLabel, SidebarHeader, SidebarInset, SidebarMenu, SidebarMenuButton, SidebarMenuItem } from '../../components/ui/sidebar';
import { defaultPalette, isPalette, paletteKey } from '../../features/appearance/palettes';
import AppearanceButton from '../../features/appearance/ui/AppearanceButton';

const eat = '/console/eat';
const groups = [
  { label: '每天', items: [
    { href: '/console', label: 'Overview', icon: House },
    { href: '/console/morning-brief', label: 'Morning Brief', icon: Sun },
    { href: eat, label: 'Eat', icon: UtensilsCrossed },
    { href: '/console/study', label: '活动转盘', icon: Dices },
    { href: '/console/practice', label: '练习清单', icon: ClipboardCheck },
  ] },
  { label: '资料', items: [
    { href: '/console/moments', label: '闪光点', icon: Sparkle },
    { href: '/console/collection', label: '收集', icon: FolderHeart },
    { href: '/console/files', label: 'Files', icon: FileText },
    { href: '/console/atlas', label: 'Atlas', icon: Map },
  ] },
  { label: '管理', items: [
    { href: '/console/notifications', label: 'Notifications', icon: Bell },
    { href: '/console/guestbook', label: '演示站留言', icon: Mail },
    { href: '/console/settings', label: '设置', icon: Settings },
  ] },
].map(group => ({ ...group, items: group.items.filter(item => shownInBuild(item.href)) })).filter(group => group.items.length);
const eatPages = [{ href: '/console/eat/daily', label: '每日食谱', old: '/console/recipes/daily' }, { href: '/console/eat/my-recipes', label: '我的食谱', old: '/console/recipes/library' }];

export function ConsoleShell({ children }: { children: React.ReactNode }) {
  const { t } = useLanguage();

  const [open, setOpen] = useState(false);
  const [eatOpen, setEatOpen] = useState(false);
  const pathname = usePathname();
  const eatRoute = pathname.startsWith(eat) || pathname.startsWith('/console/recipes');
  const showEatChildren = eatOpen || eatRoute;
  const within = (href: string) => href === eat ? eatRoute : pathname === href || (href !== '/console' && pathname.startsWith(`${href}/`));
  const page = groups.flatMap(group => group.items).find(item => within(item.href));
  const child = eatPages.find(item => pathname === item.href || pathname === item.old);
  // The script in the layout covers a full page load; this covers arriving from the homepage without one.
  useEffect(() => { try { const saved = localStorage.getItem(paletteKey); document.documentElement.dataset.palette = isPalette(saved) ? saved : defaultPalette; } catch { /* The default colours need no mark. */ } }, []);
  const close = () => setOpen(false);
  return <div className="console-root console-shell flex h-svh min-h-0 overflow-hidden">
    <button className="console-backdrop" aria-label={t("关闭导航")} data-open={open} onClick={close} />
    <Sidebar className="console-sidebar" data-open={open}>
      <SidebarHeader className="flex h-14 items-center justify-between !py-0"><a href="/" title={t("Back to Personal Planet")} className="flex min-w-0 items-center gap-2 rounded-md px-2 py-1.5 text-sm font-semibold text-foreground hover:bg-sidebar-accent"><span className="grid h-6 w-6 shrink-0 place-items-center rounded-md bg-primary text-xs text-primary-foreground">W</span><span className="truncate">{t("Weave 控制台")}</span></a><Button className="md:hidden" variant="ghost" size="icon" aria-label={t("关闭导航")} onClick={close}><X size={18}/></Button></SidebarHeader>
      <SidebarContent>{groups.map(group => <SidebarGroup key={group.label}><SidebarGroupLabel>{t(group.label)}</SidebarGroupLabel><SidebarMenu>{group.items.map(({ href, label, icon: Icon }) => <SidebarMenuItem key={href}>
        <div className="flex items-center"><a href={href} aria-current={within(href) ? 'page' : undefined} className="block min-w-0 flex-1" onClick={close}><SidebarMenuButton tabIndex={-1} active={within(href) && (href !== eat || pathname === eat)}><Icon size={16} className="shrink-0"/><span className="truncate">{t(label)}</span></SidebarMenuButton></a>
          {href === eat && !eatRoute && <Button variant="ghost" size="icon" className="shrink-0 hover:!bg-sidebar-accent" aria-expanded={showEatChildren} aria-label={showEatChildren ? t("收起「吃什么」") : t("展开「吃什么」")} onClick={() => setEatOpen(value => !value)}><ChevronDown className={`transition-transform ${showEatChildren ? '' : '-rotate-90'}`} size={15}/></Button>}</div>
        {href === eat && showEatChildren && <ul className="ml-[15px] mt-0.5 grid gap-0.5 border-l pl-[9px]">{eatPages.map(child => { const on = pathname === child.href || pathname === child.old; return <li key={child.href}><a href={child.href} aria-current={on ? 'page' : undefined} className={`block truncate rounded-md px-2 py-2 text-sm hover:bg-sidebar-accent md:py-1 ${on ? 'bg-sidebar-accent font-medium text-foreground' : ''}`} onClick={close}>{t(child.label)}</a></li>; })}</ul>}
      </SidebarMenuItem>)}</SidebarMenu></SidebarGroup>)}</SidebarContent>
      <SidebarFooter className="grid gap-0.5"><AppearanceButton/><a href="/" className="block"><SidebarMenuButton tabIndex={-1}><Globe2 size={16}/> {t("Back to Personal Planet")}</SidebarMenuButton></a></SidebarFooter>
    </Sidebar>
    {/* With its margins and lines this bar takes 57px at every width: the 闪光点 page counts on that number. */}
    <SidebarInset className="console-main"><div className="sticky top-0 z-10 border-b bg-background"><div className="flex h-14 items-center gap-2 px-3 md:h-[42px] md:pl-4 md:pr-2"><Button className="shrink-0 md:hidden" variant="ghost" size="icon" aria-label={t("打开导航")} onClick={() => setOpen(true)}><Menu size={18}/></Button>{page && <page.icon size={16} className="hidden shrink-0 text-muted-foreground md:block" aria-hidden="true"/>}<span className="min-w-0 truncate text-[15px] font-semibold md:text-sm">{t(child?.label ?? page?.label ?? 'Console')}</span><div className="ml-auto flex shrink-0 items-center"><div id="console-actions" className="flex items-center gap-1.5"/></div></div></div>{children}</SidebarInset>
  </div>;
}
