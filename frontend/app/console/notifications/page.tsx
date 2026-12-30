'use client';
import { useLanguage } from '../../../shared/i18n/LanguageProvider';
import NotificationsConsole, { SettingsPageFrame } from './NotificationsConsole';
export default function NotificationsPage() { const { t } = useLanguage(); return <SettingsPageFrame title={t('Notifications')}><NotificationsConsole /></SettingsPageFrame>; }
