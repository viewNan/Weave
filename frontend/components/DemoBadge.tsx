'use client';
import { useLanguage } from '../shared/i18n/LanguageProvider';

/** Fixed tab on every page of the demo build, so nobody mistakes it for the real site. */
export function DemoBadge() {
  const { t } = useLanguage();
  return <div className="demo-badge" role="note" aria-label={t('演示环境：数据均为虚构，每天 4:00（日本时间）恢复初始状态。')}>{t('演示环境')}</div>;
}
