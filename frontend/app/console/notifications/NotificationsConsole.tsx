'use client';
import { useLanguage } from '../../../shared/i18n/LanguageProvider';

import { useEffect, useState } from 'react';
import { Send } from 'lucide-react';
import { Badge } from '../../../components/ui/badge';
import { Button } from '../../../components/ui/button';
import { Input } from '../../../components/ui/input';
import { Textarea } from '../../../components/ui/textarea';
import ActivityNotificationSettings from '../../../features/push/ui/ActivityNotificationSettings';

type Status = 'Unsupported' | 'Not enabled' | 'Enabled' | 'Denied';
type SendResult = { accepted?: number; rejected?: number; invalidated?: number; skipped?: boolean; error?: string };
const toBytes = (value: string) => Uint8Array.from(atob(value.replaceAll('-', '+').replaceAll('_', '/').padEnd(Math.ceil(value.length / 4) * 4, '=')), char => char.charCodeAt(0));

export default function NotificationsConsole() {
  const { t } = useLanguage();

  const [status, setStatus] = useState<Status>('Unsupported');
  const [subscription, setSubscription] = useState<PushSubscription | null>(null);
  const [message, setMessage] = useState('');
  const [provider, setProvider] = useState<number | null>(null);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [url, setUrl] = useState('/console');
  const [sending, setSending] = useState(false);
  const [sendMessage, setSendMessage] = useState('');
  const [testingEmail, setTestingEmail] = useState(false);
  const [emailMessage, setEmailMessage] = useState('');

  useEffect(() => {
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return;
    navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' }).then(async registration => {
      const current = await registration.pushManager.getSubscription();
      setSubscription(current);
      setStatus(Notification.permission === 'denied' ? 'Denied' : current ? 'Enabled' : 'Not enabled');
    }).catch(() => setStatus('Unsupported'));
  }, []);

  const testEmail = async () => {
    setTestingEmail(true);
    setEmailMessage('');
    try {
      const response = await fetch('/api/internal/alerts/test', { method: 'POST' });
      const result = await response.json() as { sent?: boolean; error?: string; errorKey?: string; detail?: string };
      setEmailMessage(response.ok && result.sent ? t("测试邮件已发送。") : result.errorKey ? t(result.errorKey, result.detail) : t(result.error || "测试邮件发送失败。"));
    } catch { setEmailMessage(t("测试邮件发送失败。")); }
    finally { setTestingEmail(false); }
  };

  const enable = async () => {
    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') return setStatus(permission === 'denied' ? 'Denied' : 'Not enabled');
      const { publicKey } = await (await fetch('/api/push/vapid-public-key')).json();
      const registration = await navigator.serviceWorker.ready;
      const current = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toBytes(publicKey) });
      const response = await fetch('/api/push/subscribe', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(current) });
      if (!response.ok) throw new Error((await response.json()).error || t("无法保存订阅"));
      setSubscription(current);
      setStatus('Enabled');
      setMessage(t("通知已开启。"));
    } catch (error) { setMessage(error instanceof Error ? error.message : t("无法开启通知。")); }
  };

  const test = async () => {
    if (!subscription) return;
    const result = await (await fetch('/api/push/test', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ endpoint: subscription.endpoint }) })).json();
    setProvider(result.providerStatus ?? null);
    setMessage(result.accepted ? t("测试通知已发出。") : result.error || t("发送失败。"));
  };

  const send = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSending(true);
    setSendMessage('');
    try {
      const path = url.trim() || '/console';
      if (!path.startsWith('/') || path.startsWith('//') || new URL(path, window.location.origin).origin !== window.location.origin) throw new Error(t("打开页面请填写本站路径，例如 /console。"));
      const response = await fetch('/api/internal/recipes/notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: title.trim(), body: body.trim(), url: path }),
      });
      const result = await response.json() as SendResult;
      if (!response.ok) throw new Error(result.error || t("发送失败。"));
      setSendMessage(result.accepted ? t("已交给推送服务：成功 {0} 台，失败 {1} 台。", result.accepted, result.rejected || 0) : t("没有设备收到通知，请检查设备订阅。"));
    } catch (error) { setSendMessage(error instanceof Error ? error.message : t("发送失败。")); }
    finally { setSending(false); }
  };

  return <>
    <SettingsSection title={t("每日功能")} note={t("停止后不再自动或手动生成，也不再发送通知和调用 AI。已有内容仍可查看，随时可以重新开启。已发出的请求无法撤回。")}><ActivityNotificationSettings /></SettingsSection>
    <SettingsSection title="Web Push" note={t("每天 09:50（日本时间）生成晨报后，自动通知已订阅的设备。")}>
      <div className="flex flex-wrap items-center gap-2.5"><Badge variant="outline">{status === 'Enabled' ? t("已开启") : status === 'Not enabled' ? t("未开启") : status === 'Denied' ? t("浏览器已拒绝") : t("不可用")}</Badge><Button onClick={enable} disabled={status === 'Unsupported' || status === 'Enabled'}>{t("开启通知")}</Button><Button variant="outline" onClick={test} disabled={!subscription}><Send size={15}/>{t("发送测试")}</Button></div>
      <p className="mt-3 text-[13px] text-muted-foreground">{status === 'Unsupported' ? t("此浏览器不支持 Web Push。iPhone 请从主屏幕打开。") : t("浏览器会记住这个设备的订阅。")}</p>
      {message && <p className="mt-2 text-sm" aria-live="polite">{t(message)}</p>}{provider !== null && <p className="mt-1 text-[13px] text-muted-foreground">{t("推送服务商状态：{0}", provider)}</p>}
    </SettingsSection>
    <SettingsSection title={t("失败邮件提醒")} note={t("定时任务或推送失败时发送邮件，每个任务每天最多提醒一次。")}>
      <Button variant="outline" onClick={testEmail} disabled={testingEmail}><Send size={15}/>{testingEmail ? t("发送中…") : t("发送测试邮件")}</Button>
      {emailMessage && <p className="mt-2 break-words text-sm" role="status">{emailMessage}</p>}
    </SettingsSection>
    <SettingsSection title={t("自定义推送")} note={t("发送给所有已订阅的设备，下方可以预览。")}>
      <form className="space-y-4" onSubmit={send}>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="grid gap-1.5 text-sm">{t("标题")}<Input value={title} onChange={event => setTitle(event.target.value)} placeholder={t("今天有件有趣的事")} maxLength={80} required /></label>
          <label className="grid gap-1.5 text-sm">{t("点击后打开")}<Input value={url} onChange={event => setUrl(event.target.value)} placeholder="/console" maxLength={200} /></label>
        </div>
        <label className="grid gap-1.5 text-sm">{t("内容")}<Textarea value={body} onChange={event => setBody(event.target.value)} placeholder={t("想告诉自己的话写在这里……")} maxLength={300} required /></label>
        <div><p className="mb-2 text-[13px] text-muted-foreground">{t("通知预览 · 实际显示以设备系统为准")}</p>
          <div className="max-w-md rounded-xl border bg-muted p-4" aria-live="polite">
            <div className="mb-2 flex items-center gap-2 text-[13px] text-muted-foreground"><span className="grid size-5 place-items-center rounded bg-primary text-[11px] font-bold text-primary-foreground">W</span><span>WEAVE</span><span className="ml-auto">{t("现在")}</span></div>
            <p className="break-words font-semibold">{title.trim() || t("通知标题")}</p>
            <p className="mt-0.5 whitespace-pre-wrap break-words text-sm text-muted-foreground">{body.trim() || t("你填写的内容会显示在这里。")}</p>
          </div></div>
        <Button type="submit" variant="outline" disabled={sending || !title.trim() || !body.trim()}><Send size={15}/>{sending ? t("发送中…") : t("发送到所有设备")}</Button>
        {sendMessage && <p className="text-sm" role="status">{t(sendMessage)}</p>}
      </form>
    </SettingsSection>
  </>;
}

/** One setting: what it is on the left, its controls on the right, a line above. */
export function SettingsSection({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return <section className="grid gap-x-10 gap-y-4 border-t px-4 py-7 sm:px-8 lg:grid-cols-[15rem_minmax(0,1fr)]"><div><h2 className="font-semibold">{title}</h2>{note && <p className="mt-1.5 text-[13px] leading-5 text-muted-foreground">{note}</p>}</div><div className="min-w-0">{children}</div></section>;
}
/** The frame both settings pages share. */
export function SettingsPageFrame({ title, children }: { title: string; children: React.ReactNode }) {
  return <div className="mx-auto w-full max-w-5xl pb-16"><h1 className="m-0 px-4 pb-6 pt-8 font-sans text-[28px] font-semibold leading-tight tracking-tight sm:px-8 sm:pt-12">{title}</h1>{children}</div>;
}
