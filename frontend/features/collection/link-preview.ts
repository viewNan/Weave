// Reads the title, the description and the cover picture of a page the owner is about to save.
import { PracticeError, referenceUrl } from '../practice/domain.ts';
import { imageType } from './domain.ts';

/** `text`: what the page says, without menus. */
export type LinkPreview = { title: string; summary: string; text: string; image: { type: string; data: string } | null };
type Fetcher = (url: string, init: RequestInit) => Promise<Response>;
const MAX_PAGE = 1_000_000, MAX_COVER = 5_000_000, MAX_TEXT = 20_000, REDIRECTS = 5, TIMEOUT = 8000;

/** Only public web sites: no addresses inside a network, whether named or as numbers. */
export function isPublicAddress(value: string) {
  let url: URL;
  try { url = new URL(value); } catch { return false; }
  const host = url.hostname.toLowerCase().replace(/\.$/u, '');
  return ['http:', 'https:'].includes(url.protocol) && !url.port && !url.username && !url.password && host.includes('.')
    && !/^[\d.]+$/u.test(host) && !host.startsWith('[') && !/(^|\.)(localhost|local|internal|lan|home|test|home\.arpa)$/u.test(host);
}
/** Follows redirects itself, so each address on the way is checked too. */
async function open(address: string, accept: string, fetcher: Fetcher) {
  let url = address;
  for (let hop = 0; hop <= REDIRECTS; hop++) {
    if (!isPublicAddress(url)) break;
    const response = await fetcher(url, { redirect: 'manual', headers: { Accept: accept, 'User-Agent': 'Mozilla/5.0 (compatible; LinkPreview/1.0)' }, signal: AbortSignal.timeout(TIMEOUT) });
    const next = response.status >= 300 && response.status < 400 && response.headers.get('location');
    if (!next) { if (response.ok) return { response, url }; await response.body?.cancel(); break; }
    await response.body?.cancel();
    url = new URL(next, url).href;
  }
  throw new PracticeError('这个网页读不到，请自己填。', 422);
}
/** The first `max` bytes, or null for a longer file when `whole` is needed. */
async function bytes(response: Response, max: number, whole: boolean): Promise<Uint8Array | null> {
  const reader = response.body?.getReader(), parts: Uint8Array[] = [];
  let size = 0;
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value); size += value.length;
    if (size > max) { await reader.cancel(); if (whole) return null; break; }
  }
  const joined = new Uint8Array(size); let at = 0;
  for (const part of parts) { joined.set(part, at); at += part.length; }
  return joined.subarray(0, max);
}
const named: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '…', mdash: '—', ndash: '–', middot: '·', laquo: '«', raquo: '»' };
const plain = (value: string) => value.replace(/&(#x[\da-f]+|#\d+|\w+);/giu, (whole, code: string) => {
  if (code[0] !== '#') return named[code.toLowerCase()] ?? whole;
  const point = /^#x/iu.test(code) ? parseInt(code.slice(2), 16) : Number(code.slice(1));
  return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : '';
}).replace(/\s+/gu, ' ').trim();
export function readPage(html: string): { title: string; summary: string; cover: string } {
  const meta = new Map<string, string>();
  for (const [tag] of html.matchAll(/<meta\b(?:[^>"']|"[^"]*"|'[^']*')*>/giu)) {
    const attributes = new Map([...tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/gu)].map(found => [found[1].toLowerCase(), found[2] ?? found[3] ?? found[4]]));
    const name = (attributes.get('property') ?? attributes.get('name'))?.toLowerCase(), content = plain(attributes.get('content') ?? '');
    if (name && content && !meta.has(name)) meta.set(name, content);
  }
  const first = (...names: string[]) => names.map(name => meta.get(name)).find(Boolean) ?? '';
  return { title: (first('og:title', 'twitter:title') || plain(/<title\b[^>]*>([\s\S]*?)<\/title>/iu.exec(html)?.[1] ?? '')).slice(0, 200),
    summary: first('og:description', 'twitter:description', 'description').slice(0, 1000), cover: first('og:image:secure_url', 'og:image', 'twitter:image', 'twitter:image:src') };
}
const raw = new Set(['title', 'script', 'style', 'noscript', 'svg', 'template', 'textarea', 'select', 'iframe']), aside = new Set(['nav', 'header', 'footer', 'aside', 'form', 'button']);
const inline = new Set(['a', 'abbr', 'b', 'code', 'em', 'font', 'i', 'kbd', 'mark', 's', 'small', 'span', 'strong', 'sub', 'sup', 'time', 'u']);
/** The words of a page, one line for each block. Reads the page once from front to back, so a broken one costs no more than a good one. */
export function readText(html: string): string {
  const once = (name: string) => html.match(new RegExp(`<${name}\\b`, 'giu'))?.length === 1, main = once('article') ? 'article' : once('main') ? 'main' : 'body';
  const lower = html.toLowerCase(), tags = /<!--|<(\/?)([a-z][\w-]*)[^<>]*>/giu;
  let text = '', at = 0, depth = 0;
  for (let found = tags.exec(html); found; found = tags.exec(html)) {
    if (!depth) text += html.slice(at, found.index);
    const name = found[2]?.toLowerCase(), closing = !!found[1];
    if (!name || !closing && raw.has(name)) {
      const end = lower.indexOf(name ? `</${name}` : '-->', tags.lastIndex);
      if (end < 0) { at = html.length; break; }
      at = tags.lastIndex = name ? end : end + 3;
      continue;
    }
    at = tags.lastIndex;
    if (aside.has(name)) depth = Math.max(0, depth + (closing ? -1 : 1));
    if (name === main) { if (closing) { at = html.length; break; } text = ''; depth = 0; }
    if (!inline.has(name)) text += '\n';
  }
  if (!depth) text += html.slice(at);
  return text.split('\n').map(plain).filter(Boolean).join('\n').slice(0, MAX_TEXT);
}
function decode(page: Uint8Array, type: string) {
  const charset = /charset=["']?([\w-]+)/iu.exec(type)?.[1] ?? /<meta[^>]+charset=["']?([\w-]+)/iu.exec(new TextDecoder('latin1').decode(page.subarray(0, 2048)))?.[1] ?? 'utf-8';
  try { return new TextDecoder(charset).decode(page); } catch { return new TextDecoder().decode(page); }
}
/** A picture at a public address on the web. */
export async function fetchPicture(value: unknown, fetcher: Fetcher = fetch): Promise<Uint8Array> {
  const failed = () => new PracticeError('这个地址的图片取不到。', 422);
  try {
    const file = await bytes((await open(referenceUrl(value), 'image/*', fetcher)).response, MAX_COVER, true);
    if (!file) throw new PracticeError('这张图超过 5 MB，取不了。', 413);
    imageType(file);
    return file;
  } catch (error) { throw error instanceof PracticeError && error.status === 413 ? error : failed(); }
}
export async function previewLink(value: unknown, fetcher: Fetcher = fetch): Promise<LinkPreview> {
  const failed = () => new PracticeError('这个网页读不到，请自己填。', 422);
  try {
    const { response, url } = await open(referenceUrl(value), 'text/html,application/xhtml+xml', fetcher), type = response.headers.get('content-type') ?? '';
    if (!/html/iu.test(type)) { await response.body?.cancel(); throw failed(); }
    const html = decode((await bytes(response, MAX_PAGE, false))!, type), { title, summary, cover } = readPage(html);
    if (!title && !summary) throw failed();
    let image: LinkPreview['image'] = null;
    // A page without a usable picture still gives its text.
    if (cover) try {
      const file = await bytes((await open(new URL(cover, url).href, 'image/*', fetcher)).response, MAX_COVER, true);
      if (file) image = { type: imageType(file), data: Buffer.from(file).toString('base64') };
    } catch { /* No cover then. */ }
    return { title, summary, text: readText(html), image };
  } catch (error) { throw error instanceof PracticeError ? error : failed(); }
}
