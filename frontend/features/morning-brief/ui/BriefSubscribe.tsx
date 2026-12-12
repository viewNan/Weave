'use client';
import { useEffect, useState } from 'react';
import { useLanguage } from '../../../shared/i18n/LanguageProvider';
import { Button } from '../../../components/ui/button';

type Status = 'loading' | 'unsupported' | 'off' | 'on' | 'denied' | 'busy';
const base64UrlToBytes = (value: string) => Uint8Array.from(atob(value.replaceAll('-', '+').replaceAll('_', '/').padEnd(Math.ceil(value.length / 4) * 4, '=')), char => char.charCodeAt(0));

// Public, no sign-in: subscribes this device to the Morning Brief only.
export default function BriefSubscribe({ vapidPublicKey }: { vapidPublicKey: string | null }) {
  const { t } = useLanguage();
  const [status, setStatus] = useState<Status>('loading');
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!vapidPublicKey || !('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return setStatus('unsupported');
    navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' })
      .then(async registration => {
        const current = await registration.pushManager.getSubscription();
        setStatus(Notification.permission === 'denied' ? 'denied' : current ? 'on' : 'off');
      })
      .catch(() => setStatus('unsupported'));
  }, [vapidPublicKey]);

  const enable = async () => {
    if (!vapidPublicKey) return;
    setStatus('busy');
    setMessage('');
    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') return setStatus(permission === 'denied' ? 'denied' : 'off');
      const registration = await navigator.serviceWorker.ready;
      const current = await registration.pushManager.getSubscription()
        ?? await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64UrlToBytes(vapidPublicKey) });
      const response = await fetch('/morning-brief/subscribe', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(current) });
      if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error || t('无法开启通知。'));
      setStatus('on');
      setMessage(t('已订阅，每天早上会收到晨报通知。'));
    } catch (error) {
      setStatus('off');
      setMessage(error instanceof Error ? error.message : t('无法开启通知。'));
    }
  };

  const disable = async () => {
    setStatus('busy');
    const current = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
    // The server drops the endpoint on the next send, when the push service reports it gone.
    await current?.unsubscribe();
    setStatus('off');
    setMessage(t('已取消订阅。'));
  };

  return <div className="space-y-2 rounded-lg border p-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm">{t('每天早上把晨报推送到这台设备，无需登录。')}</p>
      {status === 'on'
        ? <Button variant="outline" size="sm" onClick={disable}>{t('取消订阅')}</Button>
        : <Button size="sm" onClick={enable} disabled={status !== 'off'}>{t('订阅晨报通知')}</Button>}
    </div>
    {status === 'unsupported' && <p className="text-sm text-muted-foreground">{t('此浏览器不支持 Web Push。iPhone 需要 iOS 16.4+，并从主屏幕打开 Weave。')}</p>}
    {status === 'denied' && <p className="text-sm text-muted-foreground">{t('通知权限已被拒绝，请在浏览器或系统设置里允许本站通知。')}</p>}
    {message && <p className="text-sm text-muted-foreground" aria-live="polite">{t(message)}</p>}
  </div>;
}
