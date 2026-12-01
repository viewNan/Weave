import { codeCategory, isWebUrl, MAX_SCRIPT, normalized } from './domain.ts';

export const importInstructions = `请把材料整理成 Weave 导入格式，只输出文本：
# 大分类名称
Q: 题目内容
ID: Q0001
CODE: A01
TYPE: 经历行动型
URL: https://example.com/doc
A:
关键词提示整块写在这里，可以有任意段落、换行和列表。
S:
参考口语稿整块写在这里。

每个分类以半角 # 和空格开头，每题以大写 Q: 开头。题目可续行。
ID:、CODE:、TYPE:、URL: 都是选填，各占一行，写在 A: 和 S: 之前。ID: 只在更新已有题目时填写固定编号或 UUID，不要自行编造。
A:（关键词提示）和 S:（参考稿）都是选填，各自独占一行；S: 写在 A: 之后。
更新已有题目时，没写或留空的字段保留原值。
正文若有行以 #、Q:、A:、S:、ID:、CODE:、TYPE:、URL:、三个反引号开头，在行首加一个反斜杠，导入时会去掉它。
TYPE: 是独立于大分类的题目分类（最多 40 字），建议经历行动型、判断选择型、质询压力型、观点假设型，也可自由填写。JSON 题目使用 question_type 字段。也可直接粘贴编号、题目、以型结尾的题目分类、关键词提示的逐行模板或四列制表符表格；用 A. 示例大类声明字母对应的大分类。
不要添加其他字段或解释，不要编造材料中没有的个人经历和事实。`;

export type ImportItem = { prompt: string; outline: string; script: string; code: string; question_type: string; reference_url: string; ref: string; line: number };
export type ImportGroup = { name: string; items: ImportItem[]; line: number; prefix?: string };
export type ImportResult = { groups: ImportGroup[]; errors: { line: number; message: string }[]; count: number };

const emptyItem = (prompt: string, line: number): ImportItem => ({ prompt, outline: '', script: '', code: '', question_type: '', reference_url: '', ref: '', line });
const metadata = { ID: 'ref', CODE: 'code', URL: 'reference_url', TYPE: 'question_type' } as const;

export function parseImport(source: string): ImportResult {
  const errors: ImportResult['errors'] = [];
  const fail = (line: number, message: string) => errors.push({ line, message });
  if (new TextEncoder().encode(source).length > 1_000_000) return { groups: [], count: 0, errors: [{ line: 1, message: '导入文本超过 1 MB。' }] };
  const lines = source.replace(/^\uFEFF/u, '').replace(/\r\n?/g, '\n').split('\n');
  let start = lines.findIndex(line => line.trim()), end = lines.length - 1;
  while (end >= 0 && !lines[end].trim()) end--;
  if (start >= 0 && /^```(?:text|markdown|md|json)?$/u.test(lines[start].trim())) {
    if (lines[end]?.trim() !== '```' || start === end) fail(start + 1, '代码块没有结束。');
    else { lines[start] = ''; lines[end] = ''; }
  }
  const body = lines.join('\n').trim();
  if (body.startsWith('[') || body.startsWith('{')) return validate(parseJson(body, fail), errors);

  if (!/^(?:#|＃|[QqＱｑ][:：])/u.test(body)) return validate(parsePlain(lines, fail), errors);

  const groups: ImportGroup[] = [];
  let group: ImportGroup | undefined, item: ImportItem | undefined, section: 'prompt' | 'outline' | 'script' = 'prompt';
  const finishItem = () => { item = undefined; };
  for (let index = 0; index < lines.length; index++) {
    const raw = lines[index], line = raw.trim(), number = index + 1;
    const field = /^(ID|CODE|URL|TYPE):(.*)$/u.exec(line);
    if (/^# /u.test(line)) {
      finishItem();
      const name = line.slice(2).trim();
      if (!name || name.length > 100) { fail(number, '分类名需为 1–100 字。'); group = undefined; continue; }
      group = findGroup(groups, name, number);
    } else if (/^Q:/u.test(line)) {
      finishItem(); section = 'prompt';
      if (!group) { fail(number, '请先填写大分类。'); continue; }
      item = emptyItem(line.slice(2).trim(), number); group.items.push(item);
      if (!item.prompt) fail(number, 'Q: 后需填写题目。');
    } else if (line === 'A:') {
      if (!item || section !== 'prompt') fail(number, 'A: 必须在题目之后、S: 之前，且每题只能出现一次。');
      else section = 'outline';
    } else if (line === 'S:') {
      if (!item || section === 'script') fail(number, 'S: 必须在题目之后，且每题只能出现一次。');
      else section = 'script';
    } else if (field && item && section === 'prompt') {
      const key = metadata[field[1] as keyof typeof metadata], value = field[2].trim();
      if (item[key]) fail(number, '同一题的字段只能填写一次。');
      item[key] = value;
    } else if (/^(?:#|＃|[qＱｑ][:：]|Q：|[aａＡ][:：]|A:|A：|s[:：]|S:|S：|[Ｓｓ][:：]|```)/u.test(line)) {
      fail(number, '标记格式不正确；正文中的保留标记请在行首加反斜杠。');
    } else if (item) {
      const content = raw.replace(/^(\s*)\\(?=#|＃|[QqAaSsＱｑＡａＳｓ][:：]|(?:ID|CODE|URL|TYPE):|```)/u, '$1');
      if (section === 'prompt') item.prompt += `\n${content}`;
      else item[section] += `${item[section] ? '\n' : ''}${content}`;
    } else if (line) fail(number, '内容必须属于某个分类中的题目。');
  }
  return validate(groups, errors);
}

function findGroup(groups: ImportGroup[], name: string, line: number) {
  let group = groups.find(value => normalized(value.name) === normalized(name));
  if (!group) { group = { name, items: [], line }; groups.push(group); }
  return group;
}

/** JSON input: an array (or {"items": [...]}) of objects. `line` reports the 1-based entry position. */
function parseJson(body: string, fail: (line: number, message: string) => void) {
  const groups: ImportGroup[] = [];
  let data: unknown;
  try { data = JSON.parse(body); } catch { fail(1, 'JSON 格式无效。'); return groups; }
  const entries = Array.isArray(data) ? data : (data as { items?: unknown } | null)?.items;
  if (!Array.isArray(entries)) { fail(1, 'JSON 需要是题目数组。'); return groups; }
  entries.forEach((entry: Record<string, unknown> | null, index) => {
    const position = index + 1;
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return fail(position, 'JSON 题目需要是对象。');
    const read = (...keys: string[]) => {
      const key = keys.find(key => entry[key] !== undefined && entry[key] !== null);
      if (!key) return '';
      const value = entry[key];
      if (key === 'question_number' && typeof value === 'number') return `Q${String(value).padStart(4, '0')}`;
      if (typeof value !== 'string') { fail(position, 'JSON 字段需要是文字。'); return ''; }
      return value.replace(/\r\n?/g, '\n');
    };
    const unknown = Object.keys(entry).filter(key => !['category', 'question', 'prompt', 'id', 'question_number', 'code', 'question_type', 'outline', 'script', 'reference_url'].includes(key));
    if (unknown.length) fail(position, 'JSON 含有不支持的字段。');
    const name = read('category').trim();
    if (!name || name.length > 100) return fail(position, '分类名需为 1–100 字。');
    findGroup(groups, name, position).items.push({ prompt: read('question', 'prompt'), outline: read('outline'), script: read('script'), code: read('code').trim(), question_type: read('question_type').trim(),
      reference_url: read('reference_url').trim(), ref: read('id', 'question_number').trim(), line: position });
  });
  return groups;
}

function validate(groups: ImportGroup[], errors: ImportResult['errors']): ImportResult {
  const fail = (line: number, message: string) => errors.push({ line, message });
  let count = 0;
  for (const entry of groups) {
    if (!entry.items.length) fail(entry.line, '分类下没有题目。');
    const seen = new Set<string>();
    for (const item of entry.items) {
      item.prompt = item.prompt.trim(); item.outline = item.outline.trim(); item.script = item.script.trim();
      if (!item.prompt) fail(item.line, '题目不能为空。');
      if (item.prompt.length > 4000 || item.outline.length > 200_000 || item.script.length > MAX_SCRIPT) fail(item.line, '题目或要点超出长度限制。');
      if (item.question_type.length > 40) fail(item.line, '题目分类最多 40 字。');
      if (item.code.length > 40) fail(item.line, '编号 code 最多 40 字。');
      if (item.reference_url && (item.reference_url.length > 2000 || !isWebUrl(item.reference_url))) fail(item.line, '参考链接需以 http:// 或 https:// 开头。');
      const key = normalized(item.prompt);
      if (seen.has(key)) fail(item.line, '同分类题目重复。');
      seen.add(key); count++;
    }
  }
  if (!count) fail(1, '没有可导入的题目。');
  if (count > 1000 || groups.length > 100) fail(1, '一次最多导入 100 个分类、1000 道题。');
  return { groups, errors, count };
}

/** Undefined letter categories are resolved by the database-aware planner. */
function parsePlain(lines: string[], fail: (line: number, message: string) => void) {
  const groups: ImportGroup[] = [], names = new Map<string, string>();
  const category = /^([A-Za-z])\.\s*(.+)$/u, code = /^(?:S[A-Za-z]|[A-Za-z])\d+(?:-\d+)?$/iu;
  const header = /^(?:标号|题目|题目分类|关键词提示.*|对应主干大类|深挖新编号)$/u;
  for (const raw of lines) { const match = category.exec(raw.trim()); if (match) { const prefix = match[1].toUpperCase(), previous = names.get(prefix); if (previous && normalized(previous) !== normalized(raw)) fail(lines.indexOf(raw) + 1, '同一字母的大分类定义不一致。'); names.set(prefix, raw.trim()); } }
  let item: ImportItem | undefined, stage = 0;
  const finish = () => { if (item && stage < 3) fail(item.line, '记录需要题目和以型结尾的题目分类。'); item = undefined; stage = 0; };
  for (let index = 0; index < lines.length; index++) {
    const raw = lines[index], line = raw.trim(), number = index + 1;
    if (header.test(line) || raw.includes('\t') && raw.split('\t').every(cell => header.test(cell.trim()))) continue;
    if (category.test(line)) { finish(); continue; }
    const cells = raw.split('\t'), isRow = cells.length > 1 && code.test(cells[0].trim());
    if (code.test(line) || isRow) {
      finish(); const value = isRow ? cells[0].trim() : line, prefix = codeCategory(value);
      const group = findGroup(groups, names.get(prefix) ?? prefix, number); if (!names.has(prefix)) group.prefix = prefix;
      item = emptyItem('', number); item.code = value; group.items.push(item); stage = 1;
      if (isRow) {
        if (cells.length !== 4 || !cells[1].trim() || !cells[2].trim().endsWith('型')) fail(number, '表格行需要编号、题目、以型结尾的分类和提示四列。');
        item.prompt = cells[1]?.trim() ?? ''; item.question_type = cells[2]?.trim() ?? ''; item.outline = cells[3] ?? ''; stage = 3;
      }
    } else if (item) {
      if (stage === 1) { if (!line) { fail(number, '题目不能为空。'); continue; } item.prompt = line; stage = 2; }
      else if (stage === 2) { if (!line.endsWith('型')) fail(number, '题目分类必须以型结尾。'); item.question_type = line; stage = 3; }
      else item.outline += `${item.outline ? '\n' : ''}${raw}`;
    } else if (line) fail(number, '请用编号开始一条记录。');
  }
  finish(); return groups;
}
