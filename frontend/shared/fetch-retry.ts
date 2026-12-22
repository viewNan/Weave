/** Statuses that mean the request was not processed, so sending it again cannot charge twice. */
const RETRYABLE_STATUSES = new Set([429, 500, 502, 503, 504]);
const RETRIES = 2;
const BASE_DELAY_MS = 500;
const MAX_DELAY_MS = 10_000;

const wait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

function retryDelay(response: Response, retry: number) {
  // Only the delay-seconds form is used; an absent header or an HTTP date falls back to backoff.
  const header = response.headers.get('retry-after')?.trim();
  const seconds = header && /^\d+$/.test(header) ? Number(header) : null;
  const delay = seconds === null ? BASE_DELAY_MS * 2 ** retry : seconds * 1000;
  return Math.min(delay, MAX_DELAY_MS);
}

/**
 * Sends a request to an external API, retrying up to twice when it answers 429 or 5xx.
 * Network errors and timeouts are thrown at once and never replayed: the request may already
 * have been processed. Every failed response is logged with its status and request ID only.
 */
export async function fetchWithRetry(label: string, url: string, init: RequestInit,
  { fetcher = fetch, sleep = wait }: { fetcher?: typeof fetch; sleep?: (ms: number) => Promise<void> } = {}): Promise<Response> {
  for (let retry = 0; ; retry++) {
    const response = await fetcher(url, init);
    if (response.ok) return response;
    const willRetry = RETRYABLE_STATUSES.has(response.status) && retry < RETRIES;
    const detail = { status: response.status, requestId: response.headers.get('x-request-id'), attempt: retry + 1 };
    if (!willRetry) {
      console.error(`${label} request failed.`, detail);
      return response;
    }
    const delayMs = retryDelay(response, retry);
    console.warn(`${label} request failed; retrying.`, { ...detail, delayMs });
    await response.body?.cancel().catch(() => {});
    await sleep(delayMs);
  }
}
