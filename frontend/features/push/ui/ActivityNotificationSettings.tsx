'use client';
import { useLanguage } from '../../../shared/i18n/LanguageProvider';

import { useEffect, useState } from 'react';
import { Button } from '../../../components/ui/button';
import { notificationActivities, type NotificationActivity, type NotificationPreferences } from '../preferences';

export default function ActivityNotificationSettings() {
  const { t } = useLanguage();

  const [preferences, setPreferences] = useState<NotificationPreferences | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const load = async () => {
    try {
      setMessage('');
      const response = await fetch('/api/notification-preferences', { cache: 'no-store' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || t("无法加载功能设置。"));
      setPreferences(data);
    } catch (error) { setMessage(error instanceof Error ? error.message : t("无法加载功能设置。")); }
  };
  useEffect(() => { void load(); }, []);
  const toggle = async (activity: NotificationActivity) => {
    if (!preferences || busy) return;
    setBusy(true);
    setMessage('');
    try {
      const response = await fetch('/api/notification-preferences', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ activity, enabled: !preferences[activity] }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || t("保存失败。"));
      setPreferences(data);
      setMessage(t("功能设置已保存。"));
    } catch (error) { setMessage(error instanceof Error ? error.message : t("保存失败。")); }
    finally { setBusy(false); }
  };
  return <><ul className="divide-y">{notificationActivities.map(activity => <li key={activity.id} className="flex items-center justify-between gap-4 py-4 first:pt-0">
      <div><p className="text-sm font-medium">{t(activity.label)}</p><p className="mt-0.5 text-[13px] text-muted-foreground">{t(activity.description)}</p><p className="mt-0.5 text-[13px] text-muted-foreground">{preferences ? preferences[activity.id] ? t("运行中") : t("已停止，不会调用 AI") : t("设置尚未加载")}</p></div>
      <Button className="shrink-0" variant={preferences?.[activity.id] ? 'outline' : 'default'} disabled={!preferences || busy} aria-label={t("{0}{1}功能", preferences?.[activity.id] ? t("停止") : t("开启"), t(activity.label))} onClick={() => void toggle(activity.id)}>{preferences?.[activity.id] ? t("停止功能") : t("开启功能")}</Button>
    </li>)}</ul>{!preferences && <Button variant="outline" onClick={() => void load()}>{t("重新加载")}</Button>}{message && <p className="mt-3 text-sm" role="status">{t(message)}</p>}</>;
}
