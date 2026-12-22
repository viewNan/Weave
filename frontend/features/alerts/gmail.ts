import { fetchWithRetry } from '../../shared/fetch-retry.ts';

export type GmailConfig = { GMAIL_CLIENT_ID: string; GMAIL_CLIENT_SECRET: string; GMAIL_REFRESH_TOKEN: string; ALERT_EMAIL_TO: string };

const base64 = (text: string) => btoa(Array.from(new TextEncoder().encode(text), byte => String.fromCharCode(byte)).join(''));

export function rawMessage(to: string, subject: string, body: string) {
  if (/[\r\n]/u.test(to)) throw new Error('message 0');
  // RFC 2047 limits each encoded word to 75 characters; split only between Unicode code points.
  const words: string[] = [];
  let chunk = '';
  for (const character of subject) {
    if (new TextEncoder().encode(chunk + character).length > 42) {
      words.push(`=?UTF-8?B?${base64(chunk)}?=`);
      chunk = '';
    }
    chunk += character;
  }
  words.push(`=?UTF-8?B?${base64(chunk)}?=`);
  const encoded = base64(body).match(/.{1,76}/g)?.join('\r\n') ?? '';
  const message = `To: ${to}\r\nSubject: ${words.join('\r\n ')}\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${encoded}\r\n`;
  return base64(message).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/u, '');
}

export async function sendGmail(config: GmailConfig, subject: string, body: string, fetcher: typeof fetch = fetch) {
  // Provider/network exceptions and response bodies can echo credentials; expose only step and status.
  async function request(step: string, url: string, init: RequestInit) {
    try {
      const response = await fetchWithRetry(step, url, init, { fetcher: async (input, options) => {
        const result = await fetcher(input, options);
        // Do not allow an untrusted request ID to put credentials in retry logs.
        const headers = new Headers(result.headers);
        headers.delete('x-request-id');
        return new Response(result.body, { status: result.status, statusText: result.statusText, headers });
      } });
      if (!response.ok) throw new Error(`${step} ${response.status}`);
      return response;
    } catch (error) {
      if (error instanceof Error && new RegExp(`^${step} \\d{3}$`, 'u').test(error.message)) throw new Error(error.message);
      throw new Error(`${step} 0`);
    }
  }
  const tokenResponse = await request('token', 'https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: config.GMAIL_CLIENT_ID, client_secret: config.GMAIL_CLIENT_SECRET,
      refresh_token: config.GMAIL_REFRESH_TOKEN, grant_type: 'refresh_token' }).toString(),
  });
  let token: unknown;
  try { token = (await tokenResponse.json() as { access_token?: unknown }).access_token; }
  catch { throw new Error(`token ${tokenResponse.status}`); }
  if (typeof token !== 'string' || !token || /[\r\n]/u.test(token)) throw new Error(`token ${tokenResponse.status}`);
  await request('send', 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ raw: rawMessage(config.ALERT_EMAIL_TO, subject, body) }),
  });
}
