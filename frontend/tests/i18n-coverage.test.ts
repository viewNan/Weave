import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { messages } from '../shared/i18n/messages.ts';
import { japanese } from '../shared/i18n/messages-ja.ts';

// Scans the interface source for text that would not reach Japanese (or would show the Chinese source in English):
// literal t() keys missing from messages, raw text in JSX, raw text in visible attributes, and Chinese server errors
// that the pages pass through t() but that have no translation.

const root = fileURLToPath(new URL('..', import.meta.url));
const english = new Set(Object.values(messages));
const known = (text: string) => text in messages || english.has(text);
const cjk = /[぀-ヿ㐀-鿿]/u;
const words = /[A-Za-z]{2,}|[぀-ヿ㐀-鿿]/u;

// Brand and product names that stay as they are in every language.
const names = new Set(['Weave', 'weave', 'Weave /', 'W', 'WEAVE', 'Web Push', 'Atlas']);
// Files whose text never reaches a visitor in another language: unused code, and the owner-only OAuth approval page
// (a server component without the language switch). Model prompts and the AI export format are content, not interface.
const skipped = [
  'features/files/components/FilesWorkspace.tsx',
  'app/console/connect/page.tsx',
  'features/mcp/',
  'features/demo/seed.ts',
  'features/demo/evaluation.ts',
  'features/atlas/examples.ts',
];
// Server errors that only the AI connector or the OAuth page shows; they are not passed through t().
const untranslatedErrors = new Set(['找不到这个客户端，请在 AI 应用里重新连接。', '回调地址与注册的不一致。', '只支持 code 授权。', '缺少 PKCE（S256）。', '暂时无法完成连接，请稍后重试。']);
const visibleAttributes = new Set(['title', 'aria-label', 'placeholder', 'alt', 'label']);

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return ['node_modules', '.next', '.open-next', 'tests'].includes(entry.name) ? [] : sourceFiles(path);
    return /\.tsx?$/u.test(entry.name) && !entry.name.endsWith('.d.ts') ? [path] : [];
  });
}

test('interface text in the source has translations in every language', async () => {
  const ts = await import('typescript');
  const problems: string[] = [];
  const files = ['app', 'components', 'features', 'lib', 'shared'].flatMap(directory => sourceFiles(join(root, directory)));
  for (const file of files) {
    const path = relative(root, file).replaceAll('\\', '/');
    if (path.startsWith('shared/i18n/messages') || skipped.some(prefix => path.startsWith(prefix))) continue;
    const source = ts.createSourceFile(path, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, path.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const report = (node: import('typescript').Node, kind: string, text: string) => problems.push(`${path}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1} ${kind}: ${text.slice(0, 80)}`);
    const visit = (node: import('typescript').Node): void => {
      const parent = node.parent;
      if (ts.isJsxText(node)) {
        const text = node.text.trim();
        if (words.test(text) && !names.has(text)) report(node, 'raw JSX text', text);
      } else if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
        const text = node.text;
        const call = parent && ts.isCallExpression(parent) ? parent : undefined;
        const callee = call && (ts.isIdentifier(call.expression) ? call.expression.text : ts.isPropertyAccessExpression(call.expression) ? call.expression.name.text : '');
        if (call && ((callee === 't' && call.arguments[0] === node) || (callee === 'translate' && call.arguments[1] === node))) {
          if (!known(text)) report(node, 'missing message', text);
        } else if (parent && ts.isJsxAttribute(parent) && visibleAttributes.has(parent.name.getText()) && words.test(text) && !names.has(text) && !/^(\/|https?:)/u.test(text)) {
          report(node, `raw ${parent.name.getText()}`, text);
        } else if (cjk.test(text) && !known(text) && !untranslatedErrors.has(text)) {
          const thrown = parent && ts.isNewExpression(parent) && /Error$/u.test(parent.expression.getText());
          const field = parent && ts.isPropertyAssignment(parent) && parent.name.getText() === 'error';
          if (thrown || field) report(node, 'untranslated error', text);
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  assert.deepEqual(problems, []);
});

test('English-keyed labels keep their English outside Japanese', () => {
  for (const key of ['WEAVE / FOCUS', 'PERSONAL PLANET', 'Delivery']) {
    assert.equal(messages[key], key);
    assert.ok(japanese[key] && japanese[key] !== key, key);
  }
});
