export type BriefPrompts = { editorialRules: string; runtimePrompt: string };
type Database = { prepare(query: string): { bind(...values: string[]): { all<T>(): Promise<{ results: T[] }> } } };

/** Returns the uploaded private prompts, or null so the public demonstration prompts are used. */
export async function readBriefPrompts(db: Database): Promise<BriefPrompts | null> {
  const { results } = await db.prepare('SELECT name, content FROM private_prompts WHERE name IN (?, ?)')
    .bind('morning_brief_rules', 'morning_brief_runtime').all<{ name: string; content: string }>();
  const find = (name: string) => results.find(row => row.name === name)?.content.trim();
  const editorialRules = find('morning_brief_rules'), runtimePrompt = find('morning_brief_runtime');
  if (!editorialRules && !runtimePrompt) {
    console.warn('Morning brief is using the public demonstration prompts.');
    return null;
  }
  if (!editorialRules || !runtimePrompt) throw new Error('晨报编辑规则不完整，请重新上传。');
  return { editorialRules, runtimePrompt };
}
