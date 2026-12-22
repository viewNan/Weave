import { todayJst } from '../morning-brief/server/jst-date.ts';
import { sendGmail, type GmailConfig } from './gmail.ts';

const variables = ['GMAIL_CLIENT_ID', 'GMAIL_CLIENT_SECRET', 'GMAIL_REFRESH_TOKEN', 'ALERT_EMAIL_TO'] as const;
export function missingAlertConfig(env: CloudflareEnv) { return variables.filter(name => !env[name]?.trim()); }
export const jobLabels = { morning_brief: '晨报定时任务', daily_recipe: '每日食谱定时任务',
  morning_brief_push: '晨报推送', daily_recipe_push: '每日食谱推送', demo_reset: '演示数据重置' };
type Failure = { job: keyof typeof jobLabels; error: unknown; detail?: string };
type Options = { fetcher?: typeof fetch; now?: Date };

function redact(env: CloudflareEnv, text: string) {
  const secrets = [env.OPENAI_API_KEY, env.GMAIL_CLIENT_SECRET, env.GMAIL_REFRESH_TOKEN, env.VAPID_PRIVATE_KEY, env.INTERNAL_API_TOKEN]
    .filter((value): value is string => !!value).sort((a, b) => b.length - a.length);
  for (const secret of secrets) text = text.replaceAll(secret, '[REDACTED]');
  return text;
}

export async function sendTestAlert(env: CloudflareEnv, fetcher: typeof fetch = fetch) {
  await sendGmail(env as GmailConfig, redact(env, '[Weave] 失败邮件提醒测试'), redact(env, '这是一封 Weave 测试邮件，Gmail 提醒已连接。'), fetcher);
}

export async function alertFailure(env: CloudflareEnv, failure: Failure, { fetcher = fetch, now = new Date() }: Options = {}) {
  try {
    const missing = missingAlertConfig(env);
    if (missing.length) {
      console.warn('Failure email not configured:', missing.join(', '));
      return { sent: false, reason: 'not_configured' };
    }
    const db = env.PUSH_SUBSCRIPTIONS_DB;
    if (!db) throw new Error('database');
    const day = todayJst(now);
    const errorName = redact(env, failure.error instanceof Error ? failure.error.name : 'Error');
    const claim = await db.prepare('INSERT INTO alert_deliveries (job,alert_day,status,created_at,error_name) VALUES (?,?,\'sending\',?,?) ON CONFLICT DO NOTHING')
      .bind(failure.job, day, now.toISOString(), errorName).run() as { meta?: { changes?: number } };
    if (claim.meta?.changes !== 1) return { sent: false, reason: 'duplicate' };
    try {
      const message = redact(env, failure.error instanceof Error ? failure.error.message : String(failure.error));
      const body = redact(env, [`任务：${jobLabels[failure.job]}`, `JST 时间：${now.toLocaleString('sv-SE', { timeZone: 'Asia/Tokyo' })}`,
        `错误类型：${errorName}`, `错误信息：${Array.from(message).slice(0, 300).join('')}`, failure.detail ?? '',
        '今天此任务的后续失败不再发送邮件。'].filter(Boolean).join('\n'));
      await sendGmail(env as GmailConfig, redact(env, `[Weave] ${jobLabels[failure.job]}失败 · ${day}`), body, fetcher);
    } catch (error) {
      console.error('Failure email:', safeGmailError(error));
      await db.prepare("UPDATE alert_deliveries SET status='failed' WHERE job=? AND alert_day=?").bind(failure.job, day).run();
      return { sent: false, reason: 'failed' };
    }
    await db.prepare("UPDATE alert_deliveries SET status='sent' WHERE job=? AND alert_day=?").bind(failure.job, day).run();
    return { sent: true };
  } catch {
    console.error('Failure email: storage 0');
    return { sent: false, reason: 'failed' };
  }
}

export function safeGmailError(error: unknown) {
  return error instanceof Error && /^(token|send|message) \d{1,3}$/u.test(error.message) ? error.message : 'send 0';
}
