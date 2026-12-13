// The demo's walk from the planet to the first quiz question. Each step points at the element marked with
// data-tour="<id>"; {0} in the text is that element's own label.
export const tourSteps = [
  { id: 'region', text: '先点「{0}」，星球会转向这座岛。' },
  { id: 'enter', text: '点「{0}」，镜头会飞进岛里。' },
  { id: 'quiz', text: '点「{0}」，进入控制台里的练习页面。' },
  { id: 'start', text: '点这里开始，试着答一道题。' },
] as const;

type Box = { left: number; top: number; right: number; bottom: number };
type Size = { width: number; height: number };

/** Where the hint goes: beside its target when there is room, otherwise above or below it, always inside the screen. */
export function placeHint(target: Box, hint: Size, screen: Size, gap = 16, margin = 12) {
  const clamp = (value: number, max: number) => Math.max(margin, Math.min(value, max - margin));
  const middle = (target.top + target.bottom) / 2;
  if (target.right + gap + hint.width + margin <= screen.width) return { left: target.right + gap, top: clamp(middle - hint.height / 2, screen.height - hint.height) };
  const above = target.top - gap - hint.height;
  return { left: clamp((target.left + target.right - hint.width) / 2, screen.width - hint.width), top: above >= margin ? above : clamp(target.bottom + gap, screen.height - hint.height) };
}
