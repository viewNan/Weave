/** The Console's colour choices. The colours themselves are in app/console/console.css, one block for each id. */
export const paletteGroups = [
  { name: '主题', palettes: [{ id: 'paper', name: '手账纸感' }, { id: 'planet', name: '深空星球' }] },
  { name: '通用', palettes: [{ id: 'ocean', name: '海蓝' }, { id: 'clay', name: '暖米' }, { id: 'wine', name: '酒红' }, { id: 'navy', name: '藏青珊瑚' }, { id: 'pine', name: '墨绿琥珀' }, { id: 'classic', name: '原来的黑白' }] },
  { name: '莫兰迪', palettes: [{ id: 'dusk', name: '雾蓝陶土' }, { id: 'sage', name: '鼠尾草' }, { id: 'rose', name: '豆沙' }, { id: 'mauve', name: '灰紫' }, { id: 'tea', name: '奶茶青黛' }, { id: 'celadon', name: '青瓷茜红' }] },
] as const;
export type Palette = (typeof paletteGroups)[number]['palettes'][number]['id'];
export const palettes: Palette[] = paletteGroups.flatMap(group => group.palettes.map(palette => palette.id));
export const defaultPalette: Palette = 'ocean';
export const paletteKey = 'weave-palette';
export const isPalette = (value: unknown): value is Palette => palettes.includes(value as Palette);

/** Runs before the first paint, so a saved choice never flashes the default colours. */
export const paletteScript = `try{var p=localStorage.getItem('${paletteKey}');document.documentElement.dataset.palette=${JSON.stringify(palettes)}.includes(p)?p:'${defaultPalette}'}catch(e){}`;
