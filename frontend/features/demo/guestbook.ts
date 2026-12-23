// Rules of the demo guestbook shared by the page and the server: what a letter may contain and where its pin sits.
import { regions } from '../../lib/world.ts';
import { hiddenInDemo } from './pages.ts';

export const MESSAGE_MAX = 300, NAME_MAX = 20;
export type Letter = { id: string; page: string; x: number; y: number; name: string; message: string; created_at: string };
export type LetterDraft = Omit<Letter, 'id' | 'created_at'>;

const links = /https?:|www\.|[\p{L}\p{N}-]+\.(?:com|net|org|info|biz|io|co|jp|cn|ru|xyz|top|site|online|shop|store|club|app|dev|link|click|vip|fyi|cc|tk)(?![\p{L}\p{N}])/iu;
const blocked = /viagra|casino|porn|fuck|n[i1]gg|カジノ|出会い系|アダルト|死ね|殺すぞ|赌博|博彩|裸聊|代开发票|加微信|去死|操你/iu;
// Control, zero-width and text-direction characters, except the line break.
const invisible = /[\p{Cc}\u200B\u200E\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/gu;

const clean = (value: string) => value.replace(/\r\n?/gu, '\n').replace(invisible, character => character === '\n' ? '\n' : '');
const allowed = (text: string) => { const plain = text.normalize('NFKC'); return !links.test(plain) && !blocked.test(plain); };

/** A page visitors can open in the demo: a path, or an island on the homepage. */
export function validPage(page: string) {
  return page.length <= 120 && /^\/(?:#island-[a-z]+|(?:[\w-]+\/)*[\w-]*)$/u.test(page) && !hiddenInDemo(page);
}

/** The letter as it will be stored, or null when it must be refused. `website` is the trap field people never see. */
export function readDraft(body: unknown): LetterDraft | null {
  if (!body || typeof body !== 'object') return null;
  const { page, x, y, name, message, website } = body as Record<string, unknown>;
  if (website || typeof page !== 'string' || typeof message !== 'string' || typeof name !== 'string' || !validPage(page)) return null;
  if (typeof x !== 'number' || typeof y !== 'number' || !(x >= -1 && x <= 1) || !(y >= 0 && y <= 50_000)) return null;
  const text = clean(message).replace(/\n{3,}/gu, '\n\n').trim(), signature = clean(name).replace(/\n/gu, ' ').trim();
  if (!text || Array.from(text).length > MESSAGE_MAX || Array.from(signature).length > NAME_MAX) return null;
  if (!allowed(text) || !allowed(signature)) return null;
  return { page, x, y: Math.round(y), name: signature, message: text };
}

const pageNames: Record<string, string> = {
  '/': '织界', '/console': 'Overview', '/console/practice': '练习清单', '/console/study': '活动转盘', '/console/eat': 'Eat',
  '/console/eat/daily': '每日食谱', '/console/eat/my-recipes': '我的食谱', '/console/files': 'Files', '/console/atlas': 'Atlas',
};
/** Name of a letter's page, to be passed through t(). */
export function pageName(page: string) {
  return pageNames[page] ?? regions.find(region => page === `/#island-${region.id}`)?.name ?? page;
}

/** The scrolling area letters are pinned to, in screen coordinates: `top` is where its content starts, scrolled or not. */
export type Surface = { left: number; top: number; width: number; height: number };
/** Letters stay clear of the edges, and of the Console's sticky header (`inset`). */
export function toPin(screen: { x: number; y: number }, surface: Surface, inset: number) {
  return { x: (screen.x - surface.left) / surface.width, y: Math.max(inset, screen.y - surface.top) };
}
export function toScreen(pin: { x: number; y: number }, surface: Surface, screenWidth: number, margin = 22) {
  return {
    left: Math.max(margin, Math.min(surface.left + pin.x * surface.width, screenWidth - margin)),
    top: surface.top + Math.max(margin, Math.min(pin.y, surface.height - margin)),
  };
}
