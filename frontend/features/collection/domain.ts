// Things found elsewhere: projects, ideas, design references, prompts. Filed in a folder tree, mostly by AI through the connector.
import { PracticeError, referenceUrl, text } from '../practice/domain.ts';

export type Folder = { id: string; parent_id: string | null; name: string; note: string; position: number; archived: number; revision: number };
export type CollectionImage = { id: string; type: string; bytes: number };
/** An item as lists show it. `folder_id` is null until it is filed. */
export type Item = {
  number: number; folder_id: string | null; title: string; summary: string; url: string; source: 'me' | 'ai';
  collected_on: string; archived: number; revision: number; tags: string[]; images: CollectionImage[];
  /** The start of the text, for things that are not a link. */
  excerpt: string;
};
export type FullItem = Item & { body: string; picture: string; liked: string; origin: string; indexed: boolean; near: number[] };
export type Link = { from_number: number; to_number: number; kind: 'near' | 'manual' };
export type Hit = { number: number; words: string[]; meaning: boolean };

export const MAX_BODY = 100_000, MAX_IMAGES = 10, MAX_IMAGE_BYTES = 10_000_000;
/** Measured with bge-m3 on 24 real queries: unrelated ones scored 0.40 at most, wanted items 0.45 and up. */
export const MIN_SCORE = 0.44;
/** Two items count as similar from here. */
export const NEAR_SCORE = 0.58;
/** What a tag can be about, in the order the filters show them. */
export const tagKinds = { style: '画风', subject: '题材', colour: '色彩光线', time: '时节', form: '类型' } as const;
export type TagKind = keyof typeof tagKinds;
/** By tag in lower case. */
export type TagKinds = Record<string, TagKind>;
export const kindOf = (kinds: TagKinds, tag: string): TagKind | undefined => Object.hasOwn(kinds, tag.toLowerCase()) ? kinds[tag.toLowerCase()] : undefined;
/** Tags in groups, the ones that are not sorted yet last. Empty groups are left out. */
export function groupTags(kinds: TagKinds, tags: string[]): { kind: TagKind | null; tags: string[] }[] {
  return [...Object.keys(tagKinds) as TagKind[], null].map(kind => ({ kind, tags: tags.filter(tag => (kindOf(kinds, tag) ?? null) === kind) })).filter(group => group.tags.length);
}
export const itemCode = (number: number) => `C${String(number).padStart(4, '0')}`;
export const itemPath = (number: number) => `/console/collection/${itemCode(number)}`;
export function itemNumber(value: unknown) {
  const digits = /^C?0*([1-9]\d{0,8})$/iu.exec(typeof value === 'number' ? String(value) : typeof value === 'string' ? value.trim() : '')?.[1];
  if (!digits) throw new PracticeError('编号无效。');
  return Number(digits);
}

/** The name of an item until it gets a real one. */
export const roughTitle = (url: string, body: string) => (url ? new URL(url).hostname.replace(/^www\./u, '') : body.trim().split('\n')[0].slice(0, 40)) || '未命名图片';
/** Whether AI still has something to fill in. */
export const isRough = (item: Pick<Item, 'folder_id' | 'summary' | 'tags'>) => !item.summary || !item.folder_id || !item.tags.length;
export const shortText = (value: unknown, max: number) => text(value ?? '', max, false);
export function folderName(value: unknown) {
  const name = text(value, 60).replace(/\s+/gu, ' ');
  if (name.includes('/')) throw new PracticeError('分类名字里不能有“/”。');
  return name;
}
export function tagList(value: unknown): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 20) throw new PracticeError('标签最多 20 个。');
  const seen = new Map<string, string>();
  for (const entry of value) { const tag = text(entry, 40).replace(/\s+/gu, ' '); if (!seen.has(tag.toLowerCase())) seen.set(tag.toLowerCase(), tag); }
  return [...seen.values()];
}

const tracking = /^(utm_|fbclid$|gclid$|igshid$|si$|spm$|xsec_|share_|ref$|ref_src$)/iu;
/** Two copies of one link give the same key: no scheme, www, tracking parameters, fragment or last slash. */
export function urlKey(value: string) {
  const address = referenceUrl(value);
  if (!address) return '';
  const url = new URL(address);
  for (const name of [...url.searchParams.keys()]) if (tracking.test(name)) url.searchParams.delete(name);
  url.searchParams.sort();
  // A fragment that is a route (#/page) leads to another page.
  const route = /^#!?\//u.test(url.hash) ? url.hash : '';
  return `${url.host.toLowerCase().replace(/^www\./u, '')}${url.pathname.replace(/\/+$/u, '')}${url.search}${route}`;
}

/** The folders from the top down to `id`. Stops at a missing parent or a loop. */
export function trail(folders: Folder[], id: string | null): Folder[] {
  const path: Folder[] = [];
  for (let next = id; next;) {
    const folder = folders.find(entry => entry.id === next);
    if (!folder || path.includes(folder)) break;
    path.unshift(folder); next = folder.parent_id;
  }
  return path;
}
export const pathName = (folders: Folder[], id: string | null) => trail(folders, id).map(folder => folder.name).join(' / ');
export const childFolders = (folders: Folder[], parent: string | null) =>
  folders.filter(folder => folder.parent_id === parent && !folder.archived).sort((a, b) => a.position - b.position || a.name.localeCompare(b.name));
/** `id` and every folder below it. */
export function subtree(folders: Folder[], id: string): Set<string> {
  const found = new Set([id]);
  for (let size = 0; size !== found.size;) { size = found.size; for (const folder of folders) if (folder.parent_id && found.has(folder.parent_id)) found.add(folder.id); }
  return found;
}

const cjk = /[぀-ヿ㐀-鿿々]/u, particles = /[的了吗呢啊吧和与の]/u;
/** What to look for: the words of a query, and for Chinese and Japanese, which have no spaces, also each pair of characters. */
export function searchWords(query: string): { words: string[]; pairs: string[] } {
  const words = new Set<string>(), pairs = new Set<string>();
  for (const word of query.normalize('NFKC').toLowerCase().split(/[^\p{L}\p{N}.#+-]+/u)) {
    if (word.length > 1 || cjk.test(word)) words.add(word);
    for (const run of word.match(/[぀-ヿ㐀-鿿々]+/gu) ?? [])
      for (let index = 0; index + 2 <= run.length; index++) { const pair = run.slice(index, index + 2); if (pair !== word && !particles.test(pair)) pairs.add(pair); }
  }
  return { words: [...words].slice(0, 20), pairs: [...pairs].slice(0, 40) };
}
export type Searchable = { number: number; folder_id: string | null; title: string; summary: string; picture: string; liked: string; url: string; origin: string; tags: string; path: string };
/** Ranks by words: a title or tag counts more than the text, a long word more than a pair of characters.
 *  Pairs alone match loosely, so without a whole word at least a third of them has to be there. */
export function rankByWords(rows: Searchable[], query: string): { number: number; words: string[] }[] {
  const { words, pairs } = searchWords(query), whole = new Set(words);
  return rows.map(row => {
    const fields: [string, number][] = [[row.title, 5], [row.tags, 5], [row.path, 2], [row.summary, 2], [row.liked, 2], [row.picture, 1], [`${row.url} ${row.origin}`, 1]];
    const lower = fields.map(([value, weight]) => [value.normalize('NFKC').toLowerCase(), weight] as const);
    let score = 0; const matched: string[] = [];
    for (const word of [...words, ...pairs]) { const best = Math.max(0, ...lower.map(([value, weight]) => value.includes(word) ? weight : 0)); if (best) { score += best * word.length; matched.push(word); } }
    if (!matched.some(word => whole.has(word)) && matched.length * 3 < pairs.length) score = 0;
    return { number: row.number, score, words: matched.filter(word => !matched.some(other => other !== word && other.includes(word))) };
  }).filter(row => row.score).sort((a, b) => b.score - a.score || b.number - a.number);
}
/** Reciprocal rank fusion: an item high in either list comes out high, one in both higher still. Items in `preferred` move up but nothing is left out. */
export function fuse(lists: number[][], preferred: ReadonlySet<number> = new Set()): number[] {
  const scores = new Map<number, number>();
  for (const list of lists) list.forEach((number, rank) => scores.set(number, (scores.get(number) ?? 0) + 1 / (60 + rank)));
  for (const [number, score] of scores) if (preferred.has(number)) scores.set(number, score * 1.3);
  return [...scores].sort((a, b) => b[1] - a[1] || b[0] - a[0]).map(([number]) => number);
}

/** The type comes from the file itself; what the sender calls it does not count. SVG is left out because it can carry scripts. */
export function imageType(bytes: Uint8Array): string {
  const head = String.fromCharCode(...bytes.slice(0, 12));
  if (head.startsWith('\x89PNG\r\n\x1a\n')) return 'image/png';
  if (head.startsWith('\xff\xd8\xff')) return 'image/jpeg';
  if (head.startsWith('GIF8')) return 'image/gif';
  if (head.startsWith('RIFF') && head.slice(8) === 'WEBP') return 'image/webp';
  if (head.slice(4) === 'ftypavif') return 'image/avif';
  throw new PracticeError('只能存 PNG、JPG、GIF、WebP 或 AVIF 图片。', 415);
}
