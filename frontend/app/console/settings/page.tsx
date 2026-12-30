'use client';
import PalettePicker from '../../../features/appearance/ui/PalettePicker';
import { LanguageSwitcher, useLanguage } from '../../../shared/i18n/LanguageProvider';
import NotificationsConsole, { SettingsPageFrame, SettingsSection } from '../notifications/NotificationsConsole';

export default function SettingsPage() {
  const { t } = useLanguage();
  return <SettingsPageFrame title={t('设置')}>
    <SettingsSection title={t('配色')} note={t('只对当前浏览器生效，闪光点不受影响。')}><PalettePicker /></SettingsSection>
    <SettingsSection title={t('界面语言')}><LanguageSwitcher /></SettingsSection>
    <NotificationsConsole />
  </SettingsPageFrame>;
}
