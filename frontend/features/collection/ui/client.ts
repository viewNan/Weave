import { unreachable } from '../../../shared/network';
import type { LinkPreview } from '../link-preview';
import type { CollectionImage, Folder, FullItem, Hit, Item, Link } from '../domain';

const url = '/api/internal/collection', failed = '数据服务暂不可用，请稍后重试。';
export type Library = { folders: Folder[]; items: Item[]; links: Link[]; pictures: boolean };
async function read(response: Response) {
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) throw new Error(result?.error ?? failed);
  return result;
}
const load = async (query = '') => read(await fetch(`${url}${query}`, { cache: 'no-store' }).catch(unreachable));
const send = async (body: object) => read(await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(unreachable));

export const getLibrary = (): Promise<Library> => load();
export const getItem = async (code: string): Promise<FullItem> => (await load(`?item=${encodeURIComponent(code)}`)).item;
export const search = (query: string): Promise<{ hits: Hit[]; meaning: boolean }> => load(`?q=${encodeURIComponent(query)}`);
export const addItem = async (fields: object): Promise<FullItem> => (await send({ action: 'add', ...fields })).item;
export const updateItem = async (item: { number: number; revision: number }, fields: object): Promise<FullItem> => (await send({ action: 'update', number: item.number, revision: item.revision, ...fields })).item;
export const saveFolder = async (fields: object): Promise<Folder> => (await send({ action: 'folder', ...fields })).folder;
export const archiveFolder = (folder: Folder) => send({ action: 'archive-folder', id: folder.id, revision: folder.revision });
export const removeImage = (id: string) => send({ action: 'remove-image', id });
export const addImage = async (number: number, file: Blob): Promise<CollectionImage> =>
  (await read(await fetch(`${url}/images?item=${number}`, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: file }).catch(unreachable))).image;
export const imageUrl = (id: string) => `${url}/images/${id}`;
/** 640 pixels wide, for lists. */
export const smallImageUrl = (id: string) => `${imageUrl(id)}?size=small`;
type Change = { folder_id?: string | null; archived?: boolean; add_tags?: string[] };
/** Changes up to 100 items per request and gives the numbers that were changed; the others had been edited elsewhere. */
export async function changeMany(items: { number: number; revision: number }[], change: Change): Promise<number[]> {
  const changed: number[] = [];
  for (let start = 0; start < items.length; start += 100) changed.push(...(await send({ action: 'bulk', items: items.slice(start, start + 100).map(({ number, revision }) => ({ number, revision })), ...change })).changed);
  return changed;
}
/** AI fills in what the item still lacks. */
export const organizeItem = async (number: number): Promise<FullItem> => (await send({ action: 'organize', number })).item;
export const readLink = (link: string): Promise<{ known: number | null; page: LinkPreview | null }> => send({ action: 'read-link', url: link });

const openedKey = 'weave-collection-opened';
/** The items this browser opened last, newest first. */
export function openedItems(): number[] {
  try { const saved = JSON.parse(localStorage.getItem(openedKey) ?? '[]'); return Array.isArray(saved) ? saved.filter(Number.isInteger) : []; } catch { return []; }
}
export function rememberOpened(number: number) {
  try { localStorage.setItem(openedKey, JSON.stringify([number, ...openedItems().filter(other => other !== number)].slice(0, 8))); } catch { /* No storage: nothing to remember. */ }
}
export const message = (failure: unknown) => failure instanceof Error ? failure.message : failed;
