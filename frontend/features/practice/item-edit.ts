import { MAX_SCRIPT, referenceUrl, type PracticeItem } from './domain.ts';

export const fieldLimits = { prompt: 4000, group_id: 100, question_type: 40, code: 40, outline: 200000, script: MAX_SCRIPT, reference_url: 2000 };
export type ItemField = keyof typeof fieldLimits;
export type ItemChanges = Partial<Pick<PracticeItem, ItemField>>;

export function validateField(field: ItemField, value: string) {
  if (value.length > fieldLimits[field] || (field === 'prompt' && !value.trim())) throw new Error('文本为空或超出长度限制。');
  if (field === 'reference_url') referenceUrl(value);
}

/** Item writes replace content, so every unchanged field and the original revision must travel too. */
export function itemBody(item: PracticeItem) {
  return { action: 'item', id: item.id, groupId: item.group_id, prompt: item.prompt, outline: item.outline, question_type: item.question_type, code: item.code, script: item.script, reference_url: item.reference_url, sortOrder: item.sort_order, revision: item.revision, starred: !!item.starred, archived: !!item.archived };
}

/** A queued save/retry may rebase over other fields, but must never overwrite a changed field. */
export function itemUpdateBody(base: PracticeItem, current: PracticeItem, changes: ItemChanges) {
  for (const field of Object.keys(changes) as ItemField[]) {
    if (current[field] !== base[field]) throw new Error('此字段已在别处修改。请保留草稿或放弃后重新编辑。');
  }
  return { ...itemBody(current), ...changes, groupId: changes.group_id ?? current.group_id };
}
