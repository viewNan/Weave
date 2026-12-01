import { codeCategory, normalized, questionCode, type Dashboard, type ImportChange, type ImportFields, type PracticeItem } from './domain.ts';
import type { ImportItem, ImportResult } from './import-format.ts';

/** One row to insert (`revision` null) or to update. */
export type ImportWrite = ImportFields & { id: string; revision: number | null; group_id: string; prompt_key: string; sort: number };
const optional = ['outline', 'question_type', 'code', 'script', 'reference_url'] as const;

/** Decides what an import would do to one practice set. Nothing is written here. */
export function planImport(parsed: ImportResult, existing: Dashboard) {
  const errors: ImportResult['errors'] = [], changes: ImportChange[] = [], writes: ImportWrite[] = [];
  const archive: { position: number; item_id: string; kind: ImportChange['kind']; before: string | null; after: string }[] = [];
  const newGroups: { id: string; name: string; key: string; sort: number }[] = [];
  let added = 0, updated = 0, unchanged = 0;
  const fail = (line: number, message: string) => errors.push({ line, message });
  const groupName = new Map(existing.groups.map(group => [group.id, group.name]));
  const nextSort = new Map<string, number>();
  const takeSort = (groupId: string) => {
    const sort = nextSort.get(groupId) ?? Math.max(-1, ...existing.items.filter(item => item.group_id === groupId).map(item => item.sort_order)) + 1;
    nextSort.set(groupId, sort + 1);
    return sort;
  };
  // Final state per question, used to reject duplicate texts and codes after the whole import.
  const result = new Map(existing.items.map(item => [item.id, { group_id: item.group_id, prompt_key: normalized(item.prompt), code: item.code }]));
  const touched = new Map<string, number>();

  for (const group of parsed.groups) {
    let candidates = group.prefix ? existing.groups.filter(value => value.name.toUpperCase().startsWith(`${group.prefix}.`)) : [];
    if (group.prefix && !candidates.length) candidates = existing.groups.filter(value => !value.archived && existing.items.some(item => item.group_id === value.id && codeCategory(item.code) === group.prefix));
    if (group.prefix && candidates.length !== 1) { for (const item of group.items) fail(item.line, '编号字母没有唯一对应的大分类，请添加字母加点的分类定义。'); continue; }
    const exact = existing.groups.find(value => normalized(value.name) === normalized(group.name));
    const bareName = (name: string) => normalized(name).replace(/^[A-Za-z]\.\s*/u, '');
    const aliases = !group.prefix && !exact ? existing.groups.filter(value => bareName(value.name) === bareName(group.name)) : [];
    if (aliases.length > 1) { fail(group.line, '去掉字母前缀后有多个同名分类，请使用完整分类名。'); continue; }
    const current = group.prefix ? candidates[0] : exact ?? aliases[0];
    if (current?.archived) { fail(group.line, '同名分类已归档，请在管理中明确恢复后再导入。'); continue; }
    let groupId = current?.id;
    if (!groupId) {
      groupId = crypto.randomUUID();
      newGroups.push({ id: groupId, name: group.name, key: normalized(group.name), sort: Math.max(-1, ...existing.groups.map(value => value.sort_order)) + 1 + newGroups.length });
    }
    const name = current?.name ?? group.name;
    for (const entry of group.items) {
      const match = findMatch(entry, groupId, existing.items);
      if (typeof match === 'string') { fail(entry.line, match); continue; }
      if (!match) {
        const id = crypto.randomUUID(), fields = { group: name, prompt: entry.prompt, outline: entry.outline, question_type: entry.question_type, code: entry.code, script: entry.script, reference_url: entry.reference_url };
        writes.push({ ...fields, id, revision: null, group_id: groupId, prompt_key: normalized(entry.prompt), sort: takeSort(groupId) });
        result.set(id, { group_id: groupId, prompt_key: normalized(entry.prompt), code: entry.code });
        touched.set(id, entry.line);
        archive.push({ position: changes.length, item_id: id, kind: 'added', before: null, after: JSON.stringify(fields) });
        changes.push({ kind: 'added', item_id: null, question_number: null, before: null, after: fields });
        added++; continue;
      }
      if (touched.has(match.id)) { fail(entry.line, '导入内容中有多题指向同一道已有题目。'); continue; }
      touched.set(match.id, entry.line);
      const old: ImportFields = { group: groupName.get(match.group_id) ?? '', prompt: match.prompt, outline: match.outline, question_type: match.question_type, code: match.code, script: match.script, reference_url: match.reference_url };
      const next: ImportFields = { ...old, group: name, prompt: entry.prompt };
      // Omitted or empty optional fields keep what is stored.
      for (const key of optional) if (entry[key]) next[key] = entry[key];
      const changed = (Object.keys(next) as (keyof ImportFields)[]).filter(key => key === 'group' ? groupId !== match.group_id : next[key] !== old[key]);
      if (!changed.length) { unchanged++; continue; }
      if (match.archived) { fail(entry.line, '匹配到的题目已归档，请先恢复再更新。'); continue; }
      const pick = (source: ImportFields) => Object.fromEntries(changed.map(key => [key, source[key]])) as Partial<ImportFields>;
      writes.push({ ...next, id: match.id, revision: match.revision, group_id: groupId, prompt_key: normalized(next.prompt), sort: groupId === match.group_id ? match.sort_order : takeSort(groupId) });
      result.set(match.id, { group_id: groupId, prompt_key: normalized(next.prompt), code: next.code });
      // The question text is always listed so an entry can be recognised, even when only another field changed.
      const before = { prompt: old.prompt, ...pick(old) }, after = { prompt: next.prompt, ...pick(next) };
      archive.push({ position: changes.length, item_id: match.id, kind: 'updated', before: JSON.stringify(before), after: JSON.stringify(after) });
      changes.push({ kind: 'updated', item_id: match.id, question_number: match.question_number, before, after });
      updated++;
    }
  }
  for (const [id, line] of touched) {
    const value = result.get(id)!;
    for (const [otherId, other] of result) {
      if (otherId === id) continue;
      if (other.group_id === value.group_id && other.prompt_key === value.prompt_key) { fail(line, '分类中已有相同题目（包含已归档题目）。'); break; }
      if (value.code && other.code === value.code) { fail(line, '练习集中已有相同编号 code。'); break; }
    }
  }
  return { errors, changes, writes, archive, newGroups, added, updated, unchanged };
}

/** Match order: ID/UUID or question number, then code, then the same question text in the same category. */
function findMatch(entry: ImportItem, groupId: string, items: Dashboard['items']): PracticeItem | string | undefined {
  if (entry.ref) {
    const reference = entry.ref.toLowerCase();
    // A wrong reference must not silently create a second copy.
    return items.find(item => item.id.toLowerCase() === reference || questionCode(item).toLowerCase() === reference)
      ?? '目标练习集中找不到这个 ID 或题号；新题请删除 ID。';
  }
  if (entry.code) {
    const matches = items.filter(item => item.code === entry.code);
    if (matches.length > 1) return '多道题使用同一编号 code，请改用 ID。';
    if (matches.length) return matches[0];
  }
  const key = normalized(entry.prompt);
  return items.find(item => item.group_id === groupId && normalized(item.prompt) === key);
}
