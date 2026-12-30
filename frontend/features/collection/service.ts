import { identifier, PracticeError, referenceUrl, revision, text } from '../practice/domain.ts';
import type { PracticeDatabase } from '../practice/service.ts';
import { NEAR_SCORE, fuse, isRough, folderName, imageType, itemNumber, MAX_BODY, MAX_IMAGE_BYTES, MAX_IMAGES, pathName, rankByWords, roughTitle, shortText, subtree, tagKinds, tagList, urlKey, type CollectionImage, type Folder, type FullItem, type Hit, type Item, type Link, type Searchable, type TagKind, type TagKinds } from './domain.ts';
import { previewLink } from './link-preview.ts';
import type { Filing, Organizer } from './organize.ts';
import type { SearchIndex } from './search-index.ts';

type Input = Record<string, unknown>;
/** The part of an R2 bucket this uses. */
export type ImageStore = {
  put(key: string, value: Uint8Array, options: { httpMetadata: { contentType: string } }): Promise<unknown>;
  get(key: string): Promise<{ body: ReadableStream } | null>;
  delete(key: string): Promise<unknown>;
};
/** Makes a small version of a picture for lists. */
export type Shrink = (file: ReadableStream) => Promise<Uint8Array>;
type Row = Omit<Item, 'tags' | 'images' | 'excerpt'> & { body: string; picture: string; liked: string; origin: string; indexed_revision: number; vectors: number };
const smallKey = (key: string) => `${key}/small`;
const conflict = () => new PracticeError('这一条刚在别处改过，请刷新后再改。', 409);
const UPLOAD_MINUTES = 30, NEAR = 3, MAX_BULK = 100;
const EXCERPT = 240, MIN_PAGE_TEXT = 200, LOOK = 3;
const light = `number,folder_id,title,summary,url,source,collected_on,archived,revision,CASE WHEN url='' THEN substr(body,1,${EXCERPT}) ELSE '' END excerpt`;
const digest = async (value: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)))].map(byte => byte.toString(16).padStart(2, '0')).join('');

export class CollectionService {
  db: PracticeDatabase;
  index: SearchIndex | null;
  images: ImageStore | null;
  clock: () => Date;
  shrink: Shrink | null;
  organizer: Organizer | null;
  constructor(db: PracticeDatabase, index: SearchIndex | null = null, images: ImageStore | null = null, clock = () => new Date(), shrink: Shrink | null = null, organizer: Organizer | null = null) { this.organizer = organizer; this.shrink = shrink; this.db = db; this.index = index; this.images = images; this.clock = clock; }
  private sql(query: string, ...values: unknown[]) { return this.db.prepare(query).bind(...values); }
  private now() { return this.clock().toISOString(); }

  // Reading

  async folders(): Promise<Folder[]> { return (await this.sql('SELECT id,parent_id,name,note,position,archived,revision FROM collection_folders WHERE archived=0').all<Folder>()).results; }
  async list(): Promise<{ folders: Folder[]; items: Item[]; links: Link[]; kinds: TagKinds }> {
    const [folders, rows, tags, images, links, kinds] = await Promise.all([
      this.folders(),
      this.sql(`SELECT ${light} FROM collection_items ORDER BY number DESC`).all<Omit<Item, 'tags' | 'images'>>(),
      this.sql('SELECT item_number,tag FROM collection_tags ORDER BY rowid').all<{ item_number: number; tag: string }>(),
      this.sql('SELECT item_number,id,type,bytes FROM collection_images ORDER BY rowid').all<CollectionImage & { item_number: number }>(),
      this.sql('SELECT from_number,to_number,kind FROM collection_links').all<Link>(),
      this.kinds(),
    ]);
    const tagged = Map.groupBy(tags.results, row => row.item_number), pictured = Map.groupBy(images.results, row => row.item_number);
    return { folders, links: links.results, kinds, items: rows.results.map(row => ({ ...row, tags: (tagged.get(row.number) ?? []).map(entry => entry.tag),
      images: (pictured.get(row.number) ?? []).map(({ id, type, bytes }) => ({ id, type, bytes })) })) };
  }
  async kinds(): Promise<TagKinds> {
    return Object.fromEntries((await this.sql('SELECT tag,kind FROM collection_tag_kinds').all<{ tag: string; kind: TagKind }>()).results.map(row => [row.tag.toLowerCase(), row.kind]));
  }
  private async row(number: number) {
    const row = await this.sql('SELECT * FROM collection_items WHERE number=?', number).first<Row>();
    if (!row) throw new PracticeError('没有这个编号的内容。', 404);
    return row;
  }
  async get(code: unknown): Promise<FullItem> {
    const number = itemNumber(code), row = await this.row(number);
    const [tags, images, links] = await Promise.all([
      this.sql('SELECT tag FROM collection_tags WHERE item_number=? ORDER BY rowid', number).all<{ tag: string }>(),
      this.sql('SELECT id,type,bytes FROM collection_images WHERE item_number=? ORDER BY rowid', number).all<CollectionImage>(),
      // Links the owner asked for come first, then the closest.
      this.sql(`SELECT other FROM (SELECT CASE WHEN from_number=?1 THEN to_number ELSE from_number END other,MIN(kind) kind,MAX(score) score FROM collection_links WHERE from_number=?1 OR to_number=?1 GROUP BY other)
        JOIN collection_items ON number=other AND archived=0 ORDER BY kind,score DESC LIMIT 6`, number).all<{ other: number }>(),
    ]);
    const { indexed_revision: held, vectors: _vectors, number: _number, ...item } = row;
    return { number, folder_id: item.folder_id, title: item.title, summary: item.summary, url: item.url, source: item.source, collected_on: item.collected_on, archived: item.archived, revision: item.revision,
      excerpt: item.url ? '' : item.body.slice(0, EXCERPT), body: item.body, picture: item.picture, liked: item.liked, origin: item.origin, indexed: held === item.revision,
      tags: tags.results.map(entry => entry.tag), images: images.results, near: links.results.map(entry => entry.other) };
  }

  /** By words and by meaning together. A folder moves its items up, it does not hide the others. When search by meaning fails, words still work. */
  async search(input: { query: string; folder_id?: string | null; tag?: string; limit?: number }): Promise<{ hits: Hit[]; meaning: boolean }> {
    const query = text(input.query, 500), limit = input.limit ?? 20, folders = await this.folders();
    const rows = (await this.sql(`SELECT number,folder_id,title,summary,picture,liked,url,origin,COALESCE((SELECT group_concat(tag,' ') FROM collection_tags WHERE item_number=number),'') tags
      FROM collection_items WHERE archived=0 AND (?1='' OR EXISTS (SELECT 1 FROM collection_tags WHERE item_number=number AND tag=?1))`, input.tag ?? '').all<Omit<Searchable, 'path'>>()).results
      .map(row => ({ ...row, path: pathName(folders, row.folder_id) }));
    const allowed = new Set(rows.map(row => row.number)), words = rankByWords(rows, query);
    // Long texts are not loaded for ranking; the whole phrase is looked up in them instead.
    const inBody = (await this.sql("SELECT number FROM collection_items WHERE archived=0 AND body<>'' AND instr(lower(body),lower(?))>0 LIMIT 50", query).all<{ number: number }>()).results.map(row => row.number);
    let near: number[] = [], meaning = false;
    if (this.index) try { near = (await this.index.find(query, 30)).map(found => found.number); meaning = true; } catch (error) { this.report('search', error); }
    const inside = input.folder_id ? subtree(folders, input.folder_id) : null;
    const preferred = new Set(inside ? rows.filter(row => row.folder_id && inside.has(row.folder_id)).map(row => row.number) : []);
    const matched = new Map(words.map(row => [row.number, row.words]));
    for (const number of inBody) if (!matched.has(number)) matched.set(number, [query]);
    const byWords = [...matched.keys()], byMeaning = new Set(near);
    return { meaning, hits: fuse([byWords, near], preferred).filter(number => allowed.has(number)).slice(0, limit).map(number => ({ number, words: matched.get(number) ?? [], meaning: byMeaning.has(number) })) };
  }

  // Writing

  private async folder(id: unknown): Promise<string | null> {
    if (id === null || id === undefined || id === '') return null;
    const found = await this.sql('SELECT id FROM collection_folders WHERE id=? AND archived=0', identifier(id)).first<{ id: string }>();
    if (!found) throw new PracticeError('找不到这个分类。', 404);
    return found.id;
  }
  /** The item that already holds this link, archived or not. */
  async sameLink(url: unknown): Promise<number | null> {
    const key = urlKey(shortText(url, 2000));
    return key ? (await this.sql('SELECT number FROM collection_items WHERE url_key=?', key).first<{ number: number }>())?.number ?? null : null;
  }
  private tagStatements(number: number | string, tags: string[]) {
    // A string is the id of an item that is being added in the same batch, before its number is known.
    const item = typeof number === 'string' ? '(SELECT number FROM collection_items WHERE id=?)' : '?';
    return tags.map(tag => this.sql(`INSERT OR IGNORE INTO collection_tags (item_number,tag) VALUES (${item},?)`, number, tag));
  }
  /** The sender picks the id, so sending the same item again after a lost connection does not add a copy. */
  async add(input: Input, source: Item['source'] = 'me'): Promise<FullItem> {
    const id = identifier(input.id), url = referenceUrl(shortText(input.url, 2000)), now = this.now(), tags = tagList(input.tags);
    const known = await this.sql('SELECT number FROM collection_items WHERE id=?', id).first<{ number: number }>();
    if (known) return this.get(known.number);
    if (await this.sameLink(url)) throw new PracticeError('这个链接已经收过了。', 409);
    const body = shortText(input.body, MAX_BODY), day = new Date(this.clock().getTime() + 9 * 3_600_000).toISOString().slice(0, 10);
    const values = [id, await this.folder(input.folder_id), shortText(input.title, 200) || (url || body ? roughTitle(url, body) : text(input.title, 200)), shortText(input.summary, 2000), body, shortText(input.picture, 2000), shortText(input.liked, 2000), url, urlKey(url), shortText(input.origin, 500), source, this.day(input.collected_on, day), now, now];
    await this.db.batch([this.sql(`INSERT INTO collection_items (id,folder_id,title,summary,body,picture,liked,url,url_key,origin,source,collected_on,created_at,updated_at) VALUES (${values.map(() => '?').join(',')})`, ...values), ...this.tagStatements(id, tags)]);
    const { number } = (await this.sql('SELECT number FROM collection_items WHERE id=?', id).first<{ number: number }>())!;
    await this.sync();
    return this.get(number);
  }
  private day(value: unknown, today: string) {
    if (value === undefined || value === '') return today;
    const day = text(value, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/u.test(day) || Number.isNaN(Date.parse(day)) || new Date(day).toISOString().slice(0, 10) !== day || day > today) throw new PracticeError('日期无效。');
    return day;
  }
  /** Changes only the fields that are sent, and only when the sender had the latest version. */
  async update(input: Input): Promise<FullItem> {
    const number = itemNumber(input.number), expected = revision(input.revision), changes: Record<string, unknown> = {};
    await this.row(number);
    if (input.title !== undefined) changes.title = text(input.title, 200);
    for (const [key, max] of [['summary', 2000], ['body', MAX_BODY], ['picture', 2000], ['liked', 2000], ['origin', 500]] as const) if (input[key] !== undefined) changes[key] = shortText(input[key], max);
    if (input.url !== undefined) {
      const url = referenceUrl(shortText(input.url, 2000)), same = await this.sameLink(url);
      if (same && same !== number) throw new PracticeError('这个链接已经收过了。', 409);
      changes.url = url; changes.url_key = urlKey(url);
    }
    if (input.folder_id !== undefined) changes.folder_id = await this.folder(input.folder_id);
    if (input.archived !== undefined) { if (typeof input.archived !== 'boolean') throw new PracticeError('请求格式无效。'); changes.archived = Number(input.archived); }
    const tags = input.tags === undefined ? null : tagList(input.tags), related = input.related === undefined ? null : await this.related(number, input.related);
    if (!Object.keys(changes).length && !tags && !related) throw new PracticeError('请求格式无效。');
    const keys = Object.keys(changes);
    // One transaction. Tags and links go first, while the revision still shows whether the sender had the latest version.
    const mine = 'EXISTS (SELECT 1 FROM collection_items WHERE number=? AND revision=?)', proof = [number, expected];
    const results = await this.db.batch([
      ...(tags ? [this.sql(`DELETE FROM collection_tags WHERE item_number=? AND ${mine}`, number, ...proof), ...tags.map(tag => this.sql(`INSERT OR IGNORE INTO collection_tags (item_number,tag) SELECT ?,? WHERE ${mine}`, number, tag, ...proof))] : []),
      ...(related ? [this.sql(`DELETE FROM collection_links WHERE (from_number=? OR to_number=?) AND kind='manual' AND ${mine}`, number, number, ...proof), ...related.map(other => this.sql(`INSERT OR IGNORE INTO collection_links (from_number,to_number,kind) SELECT ?,?,'manual' WHERE ${mine}`, number, other, ...proof))] : []),
      this.sql(`UPDATE collection_items SET ${keys.map(key => `${key}=?,`).join('')}revision=revision+1,updated_at=? WHERE number=? AND revision=?`, ...Object.values(changes), this.now(), number, expected),
    ]);
    if (!results.at(-1)!.meta.changes) throw conflict();
    await this.sync();
    return this.get(number);
  }
  /** Lets AI fill in what is still missing. What the owner wrote stays, also when it was written while the AI was reading. */
  async organize(code: unknown): Promise<FullItem> {
    const item = await this.get(code);
    if (!isRough(item)) return item;
    if (!this.organizer) throw new PracticeError('AI 整理尚未开通。', 503);
    let page = null;
    if (item.url && !item.body) try { page = await previewLink(item.url); } catch (error) { if (!item.images.length) throw error; }
    if (page?.image && this.images && !item.images.length) try { item.images.push(await this.addImage(item.number, new Uint8Array(Buffer.from(page.image.data, 'base64')))); } catch (error) { this.report('cover', error); }
    const { folders, items } = await this.list(), counts = new Map<string, number>();
    for (const { tags } of items) for (const tag of tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
    const text = item.body || [page?.summary, page?.text].filter(Boolean).join('\n');
    const filing = await this.organizer({ title: page?.title ?? item.title, url: item.url, text, images: await this.look(item.images),
      folders: folders.map(folder => ({ id: folder.id, path: pathName(folders, folder.id), note: folder.note })), tags: [...counts].sort((a, b) => b[1] - a[1]).slice(0, 100).map(([tag]) => tag) });
    const now = await this.get(item.number), changes: Partial<Filing & { body: string }> = {};
    if (now.title === roughTitle(now.url, now.body)) changes.title = filing.title;
    if (!now.summary) changes.summary = filing.summary;
    if (!now.picture && now.images.length) changes.picture = filing.picture;
    if (!now.folder_id && filing.folder_id) changes.folder_id = filing.folder_id;
    if (!now.tags.length) changes.tags = filing.tags;
    if (!now.body && page && page.text.length >= MIN_PAGE_TEXT) changes.body = page.text;
    return Object.keys(changes).length ? this.update({ ...changes, number: now.number, revision: now.revision }) : now;
  }
  /** The first pictures as the AI gets them. One that cannot be read is left out. */
  private async look(images: CollectionImage[]) {
    const seen = await Promise.all(images.slice(0, LOOK).map(async image => {
      try { const { type, body } = await this.image(image.id, true); return type === 'image/avif' ? [] : [{ type, data: Buffer.from(await new Response(body as BodyInit).arrayBuffer()).toString('base64') }]; } catch (error) { this.report('picture reading', error); return []; }
    }));
    return seen.flat();
  }
  private async related(number: number, value: unknown) {
    if (!Array.isArray(value) || value.length > 20) throw new PracticeError('请求格式无效。');
    const others = [...new Set(value.map(itemNumber))].filter(other => other !== number);
    for (const other of others) await this.row(other);
    return others;
  }

  /** The same change for many items: a folder, extra tags, or archived. Items that changed since the sender read them are left alone; the answer names the ones that were changed. */
  async bulk(input: Input): Promise<number[]> {
    if (!Array.isArray(input.items) || !input.items.length || input.items.length > MAX_BULK) throw new PracticeError('一次最多整理 100 条。');
    const items = JSON.stringify(input.items.map((item: Input | null) => ({ number: itemNumber(item?.number), revision: revision(item?.revision) }))), changes: Record<string, unknown> = {};
    if (input.folder_id !== undefined) changes.folder_id = await this.folder(input.folder_id);
    if (input.archived !== undefined) { if (typeof input.archived !== 'boolean') throw new PracticeError('请求格式无效。'); changes.archived = Number(input.archived); }
    const tags = tagList(input.add_tags), now = this.now();
    if (!Object.keys(changes).length && !tags.length) throw new PracticeError('请求格式无效。');
    const sent = `EXISTS (SELECT 1 FROM json_each(?) sent WHERE json_extract(sent.value,'$.number')=collection_items.number AND json_extract(sent.value,'$.revision')=collection_items.revision)`;
    const results = await this.db.batch([
      ...(tags.length ? [this.sql(`INSERT OR IGNORE INTO collection_tags (item_number,tag) SELECT collection_items.number,added.value FROM collection_items,json_each(?) added WHERE ${sent}`, JSON.stringify(tags), items)] : []),
      this.sql(`UPDATE collection_items SET ${Object.keys(changes).map(key => `${key}=?,`).join('')}revision=revision+1,updated_at=? WHERE ${sent} RETURNING number`, ...Object.values(changes), now, items),
    ]) as { results?: { number: number }[] }[];
    await this.sync(20);
    return (results.at(-1)?.results ?? []).map(row => row.number);
  }

  /** Says what tags are about. An empty kind takes it back. */
  async sortTags(input: Input): Promise<TagKinds> {
    if (!Array.isArray(input.tags) || !input.tags.length || input.tags.length > MAX_BULK) throw new PracticeError('请求格式无效。');
    const statements = input.tags.map((entry: Input | null) => {
      const [tag] = tagList([entry?.tag]), kind = entry?.kind;
      if (!tag || typeof kind !== 'string' || kind && !Object.hasOwn(tagKinds, kind)) throw new PracticeError('请求格式无效。');
      return kind ? this.sql('INSERT INTO collection_tag_kinds (tag,kind) VALUES (?,?) ON CONFLICT(tag) DO UPDATE SET kind=excluded.kind', tag, kind) : this.sql('DELETE FROM collection_tag_kinds WHERE tag=?', tag);
    });
    await this.db.batch(statements);
    return this.kinds();
  }

  async saveFolder(input: Input): Promise<Folder> {
    const now = this.now(), id = identifier(input.id), folders = await this.folders(), current = folders.find(folder => folder.id === id);
    const parent = input.parent_id === undefined ? current?.parent_id ?? null : await this.folder(input.parent_id);
    if (current && parent && subtree(folders, id).has(parent)) throw new PracticeError('不能把分类放进它自己里面。');
    const name = input.name === undefined && current ? current.name : folderName(input.name), note = input.note === undefined ? current?.note ?? '' : shortText(input.note, 300);
    if (folders.some(folder => folder.id !== id && folder.parent_id === parent && folder.name.toLowerCase() === name.toLowerCase())) throw new PracticeError('这里已经有同名的分类。', 409);
    if (!current) {
      const position = 1 + Math.max(-1, ...folders.filter(folder => folder.parent_id === parent).map(folder => folder.position));
      await this.sql('INSERT INTO collection_folders (id,parent_id,name,note,position,created_at,updated_at) VALUES (?,?,?,?,?,?,?)', id, parent, name, note, position, now, now).run();
    } else {
      const saved = await this.sql('UPDATE collection_folders SET parent_id=?,name=?,note=?,revision=revision+1,updated_at=? WHERE id=? AND revision=? AND archived=0', parent, name, note, now, id, revision(input.revision)).run();
      if (!saved.meta.changes) throw conflict();
      if (name !== current.name || parent !== current.parent_id) {
        // The index holds the folder path of every item below, so those items are due again.
        const below = [...subtree(folders, id)];
        await this.sql(`UPDATE collection_items SET indexed_revision=-1 WHERE folder_id IN (${below.map(() => '?').join(',')})`, ...below).run();
        await this.sync();
      }
    }
    return (await this.folders()).find(folder => folder.id === id)!;
  }
  /** Only an empty folder can go, so nothing in it is lost from view. */
  async archiveFolder(input: Input) {
    const id = identifier(input.id);
    const saved = await this.sql(`UPDATE collection_folders SET archived=1,revision=revision+1,updated_at=? WHERE id=? AND revision=? AND archived=0
      AND NOT EXISTS (SELECT 1 FROM collection_folders child WHERE child.parent_id=collection_folders.id AND child.archived=0)
      AND NOT EXISTS (SELECT 1 FROM collection_items WHERE folder_id=collection_folders.id AND collection_items.archived=0)`, this.now(), id, revision(input.revision)).run();
    if (!saved.meta.changes) throw new PracticeError('分类里还有内容，先移走再归档。', 409);
    return { id };
  }

  // Pictures

  async addImage(code: unknown, bytes: Uint8Array): Promise<CollectionImage> {
    const number = itemNumber(code);
    if (!this.images) throw new PracticeError('图片存储尚未开通。', 503);
    if (!bytes.length || bytes.length > MAX_IMAGE_BYTES) throw new PracticeError('图片不能超过 10 MB。', 413);
    const type = imageType(bytes), id = crypto.randomUUID(), key = `collection/${number}/${id}`;
    await this.row(number);
    await this.images.put(key, bytes, { httpMetadata: { contentType: type } });
    // The limit is checked in the same statement, so two uploads at once cannot both pass it.
    const saved = await this.sql(`INSERT INTO collection_images (id,item_number,storage_key,type,bytes,created_at) SELECT ?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM collection_images WHERE item_number=?)<?`, id, number, key, type, bytes.length, this.now(), number, MAX_IMAGES).run()
      .catch(async error => { await this.images!.delete(key).catch(() => {}); throw error; });
    if (!saved.meta.changes) { await this.images.delete(key).catch(() => {}); throw new PracticeError('每条最多 10 张图片。'); }
    return { id, type, bytes: bytes.length };
  }
  /** `small` gives the version for lists, made the first time it is asked for. Without one the original comes back, marked as not final. */
  async image(id: unknown, small = false): Promise<{ type: string; body: ReadableStream | Uint8Array; final: boolean }> {
    const row = await this.sql('SELECT storage_key,type FROM collection_images WHERE id=?', identifier(id)).first<{ storage_key: string; type: string }>();
    if (!row || !this.images) throw new PracticeError('找不到这张图。', 404);
    if (small) {
      const kept = await this.images.get(smallKey(row.storage_key));
      if (kept) return { type: 'image/webp', body: kept.body, final: true };
    }
    const file = await this.images.get(row.storage_key);
    if (!file) throw new PracticeError('找不到这张图。', 404);
    if (!small || !this.shrink) return { type: row.type, body: file.body, final: !small };
    try {
      const made = await this.shrink(file.body);
      await this.images.put(smallKey(row.storage_key), made, { httpMetadata: { contentType: 'image/webp' } });
      return { type: 'image/webp', body: made, final: true };
    } catch (error) {
      this.report('picture resizing', error);
      const original = await this.images.get(row.storage_key);
      if (!original) throw new PracticeError('找不到这张图。', 404);
      return { type: row.type, body: original.body, final: false };
    }
  }
  async removeImage(input: Input) {
    const id = identifier(input.id), row = await this.sql('SELECT storage_key FROM collection_images WHERE id=?', id).first<{ storage_key: string }>();
    if (!row) throw new PracticeError('找不到这张图。', 404);
    await this.sql('DELETE FROM collection_images WHERE id=?', id).run();
    for (const key of [row.storage_key, smallKey(row.storage_key)]) await this.images?.delete(key).catch(error => this.report('image removal', error));
    return { id };
  }
  /** A secret that lets one picture be sent to one item, once, within half an hour. */
  async allowUpload(code: unknown) {
    const number = itemNumber(code), token = `${crypto.randomUUID()}${crypto.randomUUID()}`.replaceAll('-', ''), expires = new Date(this.clock().getTime() + UPLOAD_MINUTES * 60_000).toISOString();
    await this.row(number);
    if (!this.images) throw new PracticeError('图片存储尚未开通。', 503);
    await this.db.batch([this.sql('DELETE FROM collection_uploads WHERE expires_at<?', this.now()), this.sql('INSERT INTO collection_uploads (token_hash,item_number,expires_at) VALUES (?,?,?)', await digest(token), number, expires)]);
    return { number, token, expires_at: expires };
  }
  async upload(token: string, bytes: Uint8Array) {
    // Checked first, so a wrong file does not use the address up.
    if (!bytes.length || bytes.length > MAX_IMAGE_BYTES) throw new PracticeError('图片不能超过 10 MB。', 413);
    imageType(bytes);
    const used = await this.sql('DELETE FROM collection_uploads WHERE token_hash=? AND expires_at>=? RETURNING item_number', await digest(token), this.now()).first<{ item_number: number }>();
    if (!used) throw new PracticeError('这个上传地址已经用过或过期了。', 403);
    return { number: used.item_number, image: await this.addImage(used.item_number, bytes) };
  }

  // Search index

  private report(what: string, error: unknown) { console.error(`Collection ${what} failed.`, error instanceof Error ? error.name : 'UnknownError'); }
  /** Brings the index up to date for items that changed. An item that fails keeps its old mark and is tried again after the next change and every day. */
  async sync(limit = 5): Promise<number> {
    if (!this.index) return 0;
    const rows = (await this.sql('SELECT * FROM collection_items WHERE indexed_revision<revision ORDER BY updated_at DESC LIMIT ?', limit).all<Row>()).results;
    const folders = rows.length ? await this.folders() : [];
    let done = 0;
    for (const row of rows) try {
      if (row.archived) { await this.index.remove(row.number, row.vectors); await this.mark(row, 0, []); done++; continue; }
      const described = await this.described(row, folders), vectors = await this.index.put(described, row.vectors);
      await this.mark(row, vectors, await this.similar(row.number, described.text)); done++;
    } catch (error) { this.report('indexing', error); }
    return done;
  }
  /** New vectors take a moment to show up in searches, so items added together may miss each other. The daily job looks again. */
  async refreshNear(days = 2, limit = 50) {
    if (!this.index) return;
    const since = new Date(this.clock().getTime() - days * 86_400_000).toISOString(), folders = await this.folders();
    const rows = (await this.sql('SELECT * FROM collection_items WHERE archived=0 AND indexed_revision=revision AND updated_at>=? ORDER BY updated_at DESC LIMIT ?', since, limit).all<Row>()).results;
    for (const row of rows) try { await this.mark(row, row.vectors, await this.similar(row.number, (await this.described(row, folders)).text)); } catch (error) { this.report('similar items', error); }
  }
  private async described(row: Row, folders: Folder[]) {
    const tags = (await this.sql('SELECT tag FROM collection_tags WHERE item_number=?', row.number).all<{ tag: string }>()).results.map(entry => entry.tag), path = pathName(folders, row.folder_id);
    return { number: row.number, heading: row.title, body: row.body, text: [row.title, path && `分类：${path}`, tags.length && `标签：${tags.join('、')}`, row.summary, row.picture, row.liked].filter(Boolean).join('\n') };
  }
  private async similar(number: number, description: string) { return (await this.index!.find(description, NEAR + 1, NEAR_SCORE)).filter(found => found.number !== number).slice(0, NEAR); }
  private async mark(row: Row, vectors: number, near: { number: number; score: number }[]) {
    await this.db.batch([
      this.sql('UPDATE collection_items SET indexed_revision=?,vectors=? WHERE number=?', row.revision, vectors, row.number),
      this.sql("DELETE FROM collection_links WHERE from_number=? AND kind='near'", row.number),
      ...near.map(found => this.sql("INSERT INTO collection_links (from_number,to_number,kind,score) SELECT ?,number,'near',? FROM collection_items WHERE number=?", row.number, found.score, found.number)),
    ]);
  }

  async execute(input: Input) {
    switch (input.action) {
      case 'add': return { item: await this.add(input) };
      case 'update': return { item: await this.update(input) };
      case 'organize': return { item: await this.organize(input.number) };
      case 'bulk': return { changed: await this.bulk(input) };
      case 'read-link': { const known = await this.sameLink(input.url); return { known, page: known ? null : await previewLink(input.url) }; }
      case 'sort-tags': return { kinds: await this.sortTags(input) };
      case 'folder': return { folder: await this.saveFolder(input) };
      case 'archive-folder': return { folder: await this.archiveFolder(input) };
      case 'remove-image': return { image: await this.removeImage(input) };
      default: throw new PracticeError('请求格式无效。');
    }
  }
}
