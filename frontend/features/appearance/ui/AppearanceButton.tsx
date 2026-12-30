'use client';
import { useState } from 'react';
import { Palette } from 'lucide-react';
import { Dialog } from '../../../components/ui/dialog';
import { SidebarMenuButton } from '../../../components/ui/sidebar';
import { LanguageSwitcher, useLanguage } from '../../../shared/i18n/LanguageProvider';
import PalettePicker from './PalettePicker';

/** At the foot of the menu, so colours can be tried on the page they will be read on. */
export default function AppearanceButton() {
  const { t } = useLanguage(), [open, setOpen] = useState(false);
  return <><SidebarMenuButton onClick={() => setOpen(true)}><Palette size={16}/> {t('外观与语言')}</SidebarMenuButton>
    {open && <Dialog title={t('外观与语言')} closeLabel={t('关闭')} onClose={() => setOpen(false)}><PalettePicker/>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4"><span className="text-sm font-medium">{t('界面语言')}</span><LanguageSwitcher/></div>
      <p className="text-[13px] text-muted-foreground">{t('只对当前浏览器生效，闪光点不受影响。')}</p></Dialog>}</>;
}
