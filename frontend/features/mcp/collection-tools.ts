// Tools for the owner's library (/console/collection). Items and folders can be added, changed and archived; nothing is deleted.
import { fetchPicture, previewLink } from '../collection/link-preview.ts';
import { groupTags, childFolders, itemCode, itemNumber, itemPath, pathName, subtree, type Folder, type FullItem, type Item } from '../collection/domain.ts';
import { createCollectionService } from '../collection/env.ts';
import type { CollectionService } from '../collection/service.ts';
import { PracticeError } from '../practice/domain.ts';
import { PictureAnswer, read, schema, str, write, type Tool, type ToolContext } from './tools.ts';

/** Followed by a one-time secret. */
export const UPLOAD_PATH = '/mcp/collection-upload/';
const folderHelp = 'A folder id, or its path as in collection_tree, for example 设计 / 设计风格 / 插画.';
const code = str('The code of the item, for example C0010.');
const open = (context: ToolContext, clock?: () => Date) => createCollectionService(context.env, clock);

/** Long texts come in parts, so one item cannot fill the whole conversation. */
const PART = 20_000, LOOK = 4, MAX_LOOK_BYTES = 3_000_000;
function findFolder(folders: Folder[], value: unknown): Folder {
  const wanted = String(value).trim(), plain = (path: string) => path.split('/').map(part => part.trim().toLowerCase()).join('/');
  const found = folders.find(folder => folder.id === wanted) ?? folders.find(folder => plain(pathName(folders, folder.id)) === plain(wanted));
  if (!found) throw new PracticeError('找不到这个文件夹，请先用 collection_tree 查看目录。', 404);
  return found;
}
const short = (item: Item, folders: Folder[], origin: string) => ({ code: itemCode(item.number), title: item.title, summary: item.summary.length > 160 ? `${item.summary.slice(0, 160)}…` : item.summary,
  folder: pathName(folders, item.folder_id) || null, tags: item.tags, images: item.images.length, ...(item.url ? { url: item.url } : {}), page: `${origin}${itemPath(item.number)}` });
const folderPage = (origin: string, folder: Folder) => `${origin}/console/collection?folder=${encodeURIComponent(folder.id)}`;
async function full(service: CollectionService, item: FullItem, origin: string, from = 0) {
  const folders = await service.folders(), near = await Promise.all(item.near.map(number => service.get(number)));
  return { ...short(item, folders, origin), summary: item.summary, body: item.body.slice(from, from + PART), ...(item.body.length > from + PART ? { body_continues_at: from + PART, body_length: item.body.length } : {}), picture: item.picture, liked: item.liked, origin: item.origin, collected_on: item.collected_on,
    archived: !!item.archived, added_by: item.source === 'ai' ? 'ai' : 'owner', similar: near.map(other => ({ code: itemCode(other.number), title: other.title })) };
}
/** What was saved, without repeating a long text back. */
async function receipt(service: CollectionService, item: FullItem, origin: string) {
  const { body: _body, body_continues_at: _next, body_length: _length, ...rest } = await full(service, item, origin);
  return { ...rest, ...(item.images.length ? {} : { add_picture: `${origin}${itemPath(item.number)}?edit` }) };
}
/** Small versions, so they can be looked at in a chat. Formats a model cannot read are left out. */
async function look(service: CollectionService, items: FullItem[]) {
  const wanted = items.flatMap(item => item.images.map(image => ({ code: itemCode(item.number), id: image.id }))), shown: string[] = [], pictures: { type: string; data: string }[] = [];
  for (const { code, id } of wanted.slice(0, LOOK)) {
    const { type, body } = await service.image(id, true), bytes = new Uint8Array(await new Response(body as BodyInit).arrayBuffer());
    if (type === 'image/avif' || bytes.length > MAX_LOOK_BYTES) continue;
    pictures.push({ type, data: Buffer.from(bytes).toString('base64') }); shown.push(code);
  }
  return { pictures, shown, missing: wanted.length - shown.length };
}
const kindHelp = 'style = how it is made or drawn (丝网印刷, 水彩, 像素, 3D), subject = what it shows or is about (猫, 烟花, 房子), colour = colours and light (撞色, 暖光), time = time of day, season, weather or festival (夜景, 秋天, 雪, 新年), form = what sort of thing it is (游戏, 提示词, 界面规范)';
/** What the library already has that is close to a new item. By meaning when that works: a long description shares single words with almost anything. */
async function alike(service: CollectionService, about: unknown[], origin: string) {
  const query = about.flat().filter(part => typeof part === 'string' && part.trim()).join(' ').slice(0, 500);
  const { hits, meaning } = await service.search({ query, limit: 5 }), { folders, items } = await service.list();
  return hits.filter(hit => !meaning || hit.meaning).flatMap(hit => items.filter(item => item.number === hit.number).map(item => short(item, folders, origin)));
}
/** Reminds the model of new tags, which would otherwise pile up in one mixed row on the page. */
async function unsorted(service: CollectionService, tags: string[]) {
  const left = tags.length ? groupTags(await service.kinds(), tags).find(group => group.kind === null)?.tags ?? [] : [];
  return left.length ? { tags_to_sort: left, next: 'Call collection_tags once to say what these tags are about.' } : {};
}
const count = (value: unknown, fallback: number, max: number) => {
  if (value === undefined) return fallback;
  if (!Number.isInteger(value) || Number(value) < 1 || Number(value) > max) throw new PracticeError(`limit 需为 1–${max} 的整数。`);
  return Number(value);
};
const agreed = (args: Record<string, unknown>, what: string) => { if (args.owner_agreed !== true) throw new PracticeError(`${what}要先问用户，用户同意后带上 owner_agreed=true 再试。`, 409); };

export const collectionTools: Tool[] = [
  {
    name: 'collection_tree', title: '查看收集目录', annotations: read,
    description: 'The folders of the owner\'s library as an outline, with what belongs in each and how many items it holds, and the tags in use, grouped by what they are about. Read it before saving, and to choose where to search.',
    inputSchema: schema({}),
    async run(service, _args, context) {
      const { folders, items, kinds } = await (await open(context, service.clock)).list(), live = items.filter(item => !item.archived);
      const tags = new Map<string, number>();
      for (const item of live) for (const tag of item.tags) tags.set(tag, (tags.get(tag) ?? 0) + 1);
      const branch = (parent: string | null): unknown[] => childFolders(folders, parent).map(folder => ({ id: folder.id, name: folder.name, ...(folder.note ? { note: folder.note } : {}), items: live.filter(item => item.folder_id === folder.id).length, folders: branch(folder.id) }));
      return { folders: branch(null), not_filed: live.filter(item => !item.folder_id).length, tags: Object.fromEntries(groupTags(kinds, [...tags].sort((a, b) => b[1] - a[1]).slice(0, 150).map(([tag]) => tag)).map(group => [group.kind ?? 'not_sorted', Object.fromEntries(group.tags.map(tag => [tag, tags.get(tag)]))])) };
    },
  },
  {
    name: 'collection_search', title: '搜索收集', annotations: read,
    description: 'Finds items by meaning and by words. The query can be vague, a phrase or a full sentence, in Chinese, Japanese or English. Returns short hits with the page link of each, best first; give the owner that link. folder puts its items higher without hiding others. Without a query it lists items, newest first: all, or those of a folder or tag, or with only the unfiled or archived ones.',
    inputSchema: schema({ query: str('What to look for, in the owner\'s own words.', { maxLength: 500 }), folder: str(folderHelp), tag: str('Only items with this tag.'),
      only: { type: 'string', enum: ['unfiled', 'archived'], description: 'For listing without a query: items that wait to be filed, or archived items.' },
      limit: { type: 'integer', minimum: 1, maximum: 30, description: 'Default 8.' }, offset: { type: 'integer', minimum: 0, description: 'For listing without a query.' } }),
    async run(service, args, context) {
      const collection = await open(context, service.clock), { folders, items } = await collection.list(), limit = count(args.limit, 8, 30);
      const folder = args.folder ? findFolder(folders, args.folder) : null, tag = typeof args.tag === 'string' ? args.tag.trim() : '', query = String(args.query ?? '').trim();
      if (args.only !== undefined && (query || args.only !== 'unfiled' && args.only !== 'archived')) throw new PracticeError('only 只能是 unfiled 或 archived，而且不能和 query 一起用。');
      if (!query) {
        const inside = folder && subtree(folders, folder.id), skip = Number.isInteger(args.offset) ? Math.max(0, Number(args.offset)) : 0;
        const found = items.filter(item => !!item.archived === (args.only === 'archived') && (args.only !== 'unfiled' || !item.folder_id) && (!inside || item.folder_id !== null && inside.has(item.folder_id)) && (!tag || item.tags.some(own => own.toLowerCase() === tag.toLowerCase())));
        return { total: found.length, ...(folder ? { folder_page: folderPage(context.origin, folder) } : {}), items: found.slice(skip, skip + limit).map(item => short(item, folders, context.origin)) };
      }
      const { hits, meaning } = await collection.search({ query, folder_id: folder?.id, tag, limit }), byNumber = new Map(items.map(item => [item.number, item]));
      return { ...(meaning ? {} : { note: 'Search by meaning is not available right now; these are matches by words only. Try other words for the same thing.' }),
        items: hits.flatMap(hit => { const item = byNumber.get(hit.number); return item ? [{ ...short(item, folders, context.origin), found_by: [...(hit.meaning ? ['meaning'] : []), ...(hit.words.length ? [`words: ${hit.words.join(', ')}`] : [])] }] : []; }) };
    },
  },
  {
    name: 'collection_get', title: '查看收集内容', annotations: read,
    description: `The full text and details of up to 3 items, with similar items. pictures=true also shows you the pictures themselves, ${LOOK} at most: use it to judge or describe how something looks. A text longer than ${PART} characters comes in parts: ask again with body_from set to body_continues_at.`,
    inputSchema: schema({ codes: { type: 'array', items: code, minItems: 1, maxItems: 3 }, pictures: { type: 'boolean' }, body_from: { type: 'integer', minimum: 0, description: 'Where in the text to start.' } }, ['codes']),
    async run(service, args, context) {
      if (!Array.isArray(args.codes) || !args.codes.length || args.codes.length > 3) throw new PracticeError('一次最多看 3 条。');
      const from = args.body_from === undefined ? 0 : args.body_from;
      if (!Number.isInteger(from) || Number(from) < 0) throw new PracticeError('body_from 需为非负整数。');
      const collection = await open(context, service.clock), items = await Promise.all(args.codes.map(value => collection.get(value)));
      const answer = { items: await Promise.all(items.map(item => full(collection, item, context.origin, Number(from)))) };
      if (args.pictures !== true) return answer;
      const { pictures, shown, missing } = await look(collection, items);
      return new PictureAnswer({ ...answer, pictures_shown: shown, ...(missing ? { pictures_not_shown: missing } : {}) }, pictures);
    },
  },
  {
    name: 'collection_save', title: '收一条或修改', annotations: write,
    description: 'Adds an item, or with code changes only the fields that are sent. Only when the owner asks. You do the filing yourself. A new item is first compared with what is there: when something is close, nothing is saved yet and you get the list. Then decide. The same thing or the same set of material: add to that item with its code, using add_body, image_url or collection_upload. Close to it: save again with compared=true into the same folder. Nothing fits: make a subfolder with collection_folder and save there. A link that is already saved is not added again: the existing item comes back with already_saved. For a new link the page\'s cover picture is added, and its title and description are used where you send none; some sites cannot be read, then send at least a title. archived=true hides an item, false brings it back. Moving an item that is already filed needs the owner\'s agreement.',
    inputSchema: schema({ code, title: str('A short name the owner would recognise. Needed for a new item without a link.', { maxLength: 200 }), summary: str('What it is, in one to three plain sentences, from the source itself. Do not guess.', { maxLength: 2000 }),
      folder: str(`${folderHelp} Choose it yourself. Leave out only when nothing fits and a new top-level folder would be needed: the item then waits to be filed.`),
      compared: { type: 'boolean', description: 'True after you looked at the similar items this tool listed and decided on a new item.' }, tags: { type: 'array', items: { type: 'string', maxLength: 40 }, maxItems: 20, description: 'At most 3, reusing tags from collection_tree. Only: what kind of thing it is (教程, 攻略, 开源项目, 设计规范, 模板, 工具资源), technology or medium (TypeScript, 3D, CSS), or overall visual style (像素风, 撞色, 极简). Never things, animals, people, places or seasons in the picture (they go in picture, with season, time of day, festival and everyday synonyms when visible, so search finds them), names of products, or the folder said again. Replaces all tags of an existing item.' },
      picture: str('What the picture shows: subject, setting, colours, style, mood, and when visible the season, time of day and festival, with everyday synonyms (木屋、房子). Search relies on it.', { maxLength: 2000 }), liked: str('What the owner said they like about it, in their words. Never guess.', { maxLength: 2000 }),
      url: str('The http(s) link.', { maxLength: 2000 }), image_url: str('The public web address of a picture file to add, used instead of the page\'s cover.', { maxLength: 2000 }), origin: str('Where it is from when there is no link, for example the post title and author.', { maxLength: 500 }), body: str('A long text worth keeping whole, such as a prompt the owner gave you.', { maxLength: 100000 }), add_body: str('Text to put after the text an existing item already has, such as a second prompt or another link of the same set.', { maxLength: 100000 }),
      collected_on: str('YYYY-MM-DD, only for things collected on an earlier day. For new items.'), related: { type: 'array', items: code, maxItems: 20, description: 'Codes of items the owner wants linked to an existing item. Replaces earlier ones.' },
      archived: { type: 'boolean' }, owner_agreed: { type: 'boolean', description: 'True only after the owner agreed to move a filed item.' } }),
    async run(service, args, context) {
      const collection = await open(context, service.clock);
      // The item is safe before its picture is tried; a picture that fails is reported, not lost in silence.
      const withPicture = async (number: number, load: () => Promise<Uint8Array | null>) => {
        let problem = '';
        try { const file = await load(); if (file) await collection.addImage(number, file); } catch (error) { if (!(error instanceof PracticeError)) throw error; problem = error.message; }
        const saved = await collection.get(number);
        return { item: await receipt(collection, saved, context.origin), ...await unsorted(collection, saved.tags), ...(problem ? { picture_problem: problem } : {}) };
      };
      const { code: which, folder, owner_agreed: _agreed, image_url: imageUrl, compared, add_body: more, ...fields } = args;
      if (more !== undefined && (which === undefined || fields.body !== undefined || typeof more !== 'string' || !more.trim())) throw new PracticeError('add_body 只能用来给已有的内容加文字，而且不能和 body 一起用。');
      const target = folder === undefined ? undefined : folder === '' ? null : findFolder(await collection.folders(), folder).id;
      if (which === undefined) {
        const same = await collection.sameLink(fields.url);
        if (same) return { already_saved: true, item: await receipt(collection, await collection.get(same), context.origin) };
        const page = fields.url ? await previewLink(fields.url).catch(() => null) : null;
        if (!fields.title && !page?.title) throw new PracticeError(fields.url ? '这个网页读不到标题，请写上 title 再存一次。' : '请写标题。');
        if (compared !== true) {
          const similar = await alike(collection, [fields.title || page?.title, fields.tags, fields.summary || page?.summary, fields.picture], context.origin);
          if (similar.length) return { saved: false, similar, next: 'Nothing is saved yet. Same thing or same set: add to that item with its code. Otherwise save again with compared=true, in the folder of the closest one if it belongs there, or in a new subfolder.' };
        }
        const added = await collection.add({ ...fields, title: fields.title || page?.title, summary: fields.summary || page?.summary, folder_id: target, id: crypto.randomUUID() }, 'ai');
        return withPicture(added.number, async () => imageUrl ? fetchPicture(imageUrl) : page?.image ? new Uint8Array(Buffer.from(page.image.data, 'base64')) : null);
      }
      const current = await collection.get(which);
      if (target !== undefined && current.folder_id && target !== current.folder_id) agreed(args, '移动已经放好的内容');
      if (more !== undefined) fields.body = [current.body, (more as string).trim()].filter(Boolean).join('\n\n');
      if (Object.keys(fields).length || target !== undefined || !imageUrl) await collection.update({ ...fields, ...(target === undefined ? {} : { folder_id: target }), number: current.number, revision: current.revision });
      return withPicture(current.number, async () => imageUrl ? fetchPicture(imageUrl) : null);
    },
  },
  {
    name: 'collection_tidy', title: '批量整理收集', annotations: write,
    description: 'The same change for up to 100 items: move them to a folder, add tags (the ones they have stay), or archive and restore them. Filing items that have no folder yet is fine when the owner asked you to tidy; moving filed items or archiving needs the owner\'s agreement to the exact list first.',
    inputSchema: schema({ codes: { type: 'array', items: code, minItems: 1, maxItems: 100 }, folder: str(folderHelp), add_tags: { type: 'array', items: { type: 'string', maxLength: 40 }, maxItems: 20 },
      archived: { type: 'boolean' }, owner_agreed: { type: 'boolean', description: 'True only after the owner agreed.' } }, ['codes']),
    async run(service, args, context) {
      if (!Array.isArray(args.codes) || !args.codes.length || args.codes.length > 100) throw new PracticeError('一次最多整理 100 条。');
      const collection = await open(context, service.clock), { folders, items } = await collection.list(), numbers = [...new Set(args.codes.map(itemNumber))];
      const chosen = numbers.map(number => items.find(item => item.number === number) ?? number), unknown = chosen.filter(entry => typeof entry === 'number');
      if (unknown.length) throw new PracticeError(`没有这些编号：${unknown.map(itemCode).join('、')}。什么都没有改。`, 404);
      const found = chosen as Item[], target = args.folder === undefined ? undefined : args.folder === '' ? null : findFolder(folders, args.folder).id;
      if (target !== undefined && found.some(item => item.folder_id && item.folder_id !== target)) agreed(args, '移动已经放好的内容');
      if (args.archived === true) agreed(args, '归档');
      const changed = new Set(await collection.bulk({ items: found.map(({ number, revision }) => ({ number, revision })), folder_id: target, archived: args.archived, add_tags: args.add_tags })), skipped = numbers.filter(number => !changed.has(number));
      return { changed: numbers.filter(number => changed.has(number)).map(itemCode), ...(skipped.length ? { changed_elsewhere_and_skipped: skipped.map(itemCode) } : {}), ...(target ? { folder_page: folderPage(context.origin, folders.find(folder => folder.id === target)!) } : {}), ...await unsorted(collection, Array.isArray(args.add_tags) ? args.add_tags.map(String) : []) };
    },
  },
  {
    name: 'collection_tags', title: '给收集的标签分类', annotations: write,
    description: `Says what tags are about, so the page can show them in groups. Do it for every new tag. ${kindHelp}.`,
    inputSchema: schema({ tags: { type: 'array', minItems: 1, maxItems: 100, items: schema({ tag: str('The tag.', { maxLength: 40 }), kind: { type: 'string', enum: ['style', 'subject', 'colour', 'time', 'form'] } }, ['tag', 'kind']) } }, ['tags']),
    async run(service, args, context) {
      const collection = await open(context, service.clock);
      await collection.sortTags({ tags: args.tags });
      return { sorted: (args.tags as unknown[]).length };
    },
  },
  {
    name: 'collection_folder', title: '新建或修改收集文件夹', annotations: write,
    description: 'Adds a folder, or with folder renames, describes or moves one. Add a subfolder yourself when a new item has nothing similar and no folder fits; tell the owner afterwards. A new top-level folder, or moving, renaming or removing a folder, needs the owner\'s agreement first. archived=true removes an empty folder.',
    inputSchema: schema({ folder: str(`The folder to change. ${folderHelp}`), name: str('Its name, without a slash.', { maxLength: 60 }), parent: str(`Where it goes. ${folderHelp} Empty for the top level.`),
      note: str('What belongs here and what does not, in one line.', { maxLength: 300 }), archived: { type: 'boolean', enum: [true], description: 'Removes the folder. It has to be empty.' }, owner_agreed: { type: 'boolean', description: 'True only after the owner agreed.' } }),
    async run(service, args, context) {
      const collection = await open(context, service.clock), folders = await collection.folders(), current = args.folder ? findFolder(folders, args.folder) : null;
      if (args.archived !== undefined) {
        if (args.archived !== true || !current) throw new PracticeError('收起文件夹时要写 folder 和 archived=true。');
        agreed(args, '收起文件夹');
        await collection.archiveFolder({ id: current.id, revision: current.revision });
        return { removed: pathName(folders, current.id) };
      }
      const parent = args.parent === undefined ? current?.parent_id ?? null : args.parent === '' ? null : findFolder(folders, args.parent).id;
      if (!current && !parent) agreed(args, '新建最上层的文件夹');
      if (current && (parent !== current.parent_id || args.name !== undefined && args.name !== current.name)) agreed(args, '移动或改名文件夹');
      const saved = await collection.saveFolder({ id: current?.id ?? crypto.randomUUID(), parent_id: parent, revision: current?.revision, ...(args.name === undefined ? {} : { name: args.name }), ...(args.note === undefined ? {} : { note: args.note }) });
      return { folder: { id: saved.id, path: pathName(await collection.folders(), saved.id), note: saved.note, page: folderPage(context.origin, saved) } };
    },
  },
  {
    name: 'collection_upload', title: '给收集内容传图', annotations: write,
    description: 'Gives a one-time address for adding one picture (PNG, JPG, GIF, WebP or AVIF, 10 MB at most) to an item. Send the file itself, for example: curl -T picture.png "<upload_url>". Only for files you can reach; for a picture you only see in the chat, give the owner the add_picture link instead. The address works once, for 30 minutes; do not show it to anyone.',
    inputSchema: schema({ code }, ['code']),
    async run(service, args, context) {
      const { number, token, expires_at } = await (await open(context, service.clock)).allowUpload(args.code);
      return { upload_url: `${context.origin}${UPLOAD_PATH}${token}`, method: 'PUT', expires_at, page: `${context.origin}${itemPath(number)}`, add_picture: `${context.origin}${itemPath(number)}?edit` };
    },
  },
];
