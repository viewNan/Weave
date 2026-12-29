// The page's drawings: flat shapes only. The signs say what kind of thing it was, never how it felt.
import type { Kind, Moment } from '../domain';

export const INK = '#4B3425', UP = '#EE8B45', DOWN = '#B9A9F2', PALE = '#DCD0C8';
export const kindColors: Record<Kind, string> = { rough: '#B9A9F2', decision: '#9BB068', surprise: '#F7C64A', told: '#F0A06A', curious: '#86C5D8', other: '#F2AEB8' };
const signs: Record<Kind, React.ReactNode> = {
  rough: <path d="M9 23l5.5-7 5.5 8 5.5-8 5.5 7" />,
  decision: <path d="M20 31v-8L12 13M20 23l8-10M22.5 12H28.5v6" />,
  surprise: <path d="M20 10v12.5M20 29v.1" />,
  told: <path d="M13 11h14a4 4 0 0 1 4 4v6a4 4 0 0 1-4 4h-7l-6 5v-5h-1a4 4 0 0 1-4-4v-6a4 4 0 0 1 4-4z" />,
  curious: <path d="M14.5 15.5a5.5 5.5 0 1 1 8.2 4.8c-1.8 1-2.7 2-2.7 4M20 30v.1" />,
  other: <><path d="M15.5 14.2A4.9 4.9 0 0 1 24.5 14.2A4.9 4.9 0 0 1 27.2 22.6A4.9 4.9 0 0 1 20 27.9A4.9 4.9 0 0 1 12.8 22.6A4.9 4.9 0 0 1 15.5 14.2z" /><path d="M20 20.3v.1" strokeWidth="5" /></>,
};
/** Cat ears mean the note also says what mattered most. */
export function Sign({ kind, size, ears = false, bare = false }: { kind: Kind; size: number; ears?: boolean; bare?: boolean }) {
  const color = kindColors[kind];
  return <svg viewBox={`0 ${ears ? -3 : 0} 40 ${ears ? 43 : 40}`} width={size} height={ears ? size * 43 / 40 : size} aria-hidden="true">
    {ears && <path d="M3.5 14L6.5-1 16.5 4zM36.5 14L33.5-1 23.5 4z" fill={color} stroke={color} strokeWidth="2" strokeLinejoin="round" />}
    <circle cx="20" cy="20" r="19" fill={bare ? '#FFFFFF99' : color} />
    <g fill="none" stroke={INK} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">{signs[kind]}</g>
  </svg>;
}

/** Makes an SVG group work like a button for the mouse, the finger and the keyboard. */
export const press = (label: string, run: () => void, pressed?: boolean) => ({
  role: 'button', tabIndex: 0, 'aria-label': label, 'aria-pressed': pressed, onClick: run,
  onKeyDown: (event: React.KeyboardEvent) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); run(); } },
});

const walls = ['#EE8B45', '#7D5AC2', '#F5F0EB', '#5F7F4A', '#D9654B'], roofs = ['#7B4A2C', '#4B3425', '#EE8B45', '#4B3425', '#7B4A2C'];
export type House = { key: string; label: string; notes: Moment[] };
/** At most five rows of windows, so a full month grows wider instead of out of the picture. */
const columns = (count: number) => count > 8 ? Math.max(3, Math.ceil(count / 5)) : 2;
const width = (house: House) => columns(house.notes.length) * 21 + 7;

function Building({ house, index, x, scale, pick, onPick }: { house: House; index: number; x: number; scale: number; pick?: string; onPick?: (key: string) => void }) {
  const { notes } = house, cols = columns(notes.length), wide = width(house), high = 11 + Math.ceil(notes.length / cols) * 24, roof = roofs[index % 5], style = index % 3;
  return <g transform={`translate(${x} 0) scale(${scale})`} opacity={pick && pick !== house.key ? .35 : 1} {...(onPick ? { ...press(house.label, () => onPick(house.key), pick === house.key), style: { cursor: 'pointer' } } : {})}>
    <rect x="-3" y={-high - 24} width={wide + 6} height={high + 46} fill="transparent" />
    {style === 1 ? <path d={`M0 ${-high + 2}a${wide / 2} ${wide / 2.6} 0 0 1 ${wide} 0z`} fill={roof} />
      : style === 2 ? <rect x="-3" y={-high - 9} width={wide + 6} height="12" rx="6" fill={roof} />
      : <path d={`M-1 ${-high}L${wide / 2} ${-high - 17}L${wide + 1} ${-high}z`} fill={roof} stroke={roof} strokeWidth="5" strokeLinejoin="round" />}
    <rect y={-high} width={wide} height={high} fill={walls[index % 5]} />
    {notes.map((note, i) => {
      const left = notes.length === 1 ? wide / 2 - 7 : 7 + (i % cols) * 20.5, top = -(Math.floor(i / cols) + 1) * 24;
      return <g key={note.id}><rect x={left} y={top} width="14" height="17" rx="4" fill={index % 5 === 2 ? '#F7C64A' : '#FFE9A8'} />
        {note.care && <path d={`M${left + 2.5} ${top + 17}v-5q0-2 .6-3.4l.2-4.6 3 2.2h1.4l3-2.2.2 4.6q.6 1.4.6 3.4v5z`} fill={INK} />}</g>;
    })}
    {onPick && <text x={wide / 2} y={17 / scale} textAnchor="middle" fontSize={12.5 / scale} fontWeight={pick === house.key ? 800 : 600} fill={INK}>{house.label}</text>}
  </g>;
}
/** One house per week or month that has notes, oldest on the left. The latest ones stand in front; some older ones behind. */
export function Town({ houses, pick, onPick, wide }: { houses: House[]; pick: string; onPick: (key: string) => void; wide: boolean }) {
  const W = wide ? 760 : 375, near = wide ? 12 : 6, far = wide ? 28 : 14;
  const row = (list: House[], from: number, scale: number, gap: number, front: boolean) => {
    let x = (W - list.reduce((sum, house) => sum + width(house) * scale + gap, -gap)) / 2;
    return list.map((house, i) => { const left = x; x += width(house) * scale + gap; return <Building key={house.key} house={house} index={from + i} x={left} scale={scale} {...(front ? { pick, onPick } : {})} />; });
  };
  const sum = (list: House[], extra = 0) => list.reduce((total, house) => total + width(house) + extra, 0);
  const front = houses.slice(-near), split = houses.length - front.length, back = houses.slice(Math.max(0, split - far), split);
  return <svg viewBox={`0 0 ${W} 216`} preserveAspectRatio="xMidYMax slice">
    <rect width={W} height="216" fill="#D6CCF8" /><circle cx={W / 2} cy="46" r="19" fill="#F7C64A" />
    <path d={`M0 150Q${W * .19} 78 ${W * .43} 132T${W} 104V216H0z`} fill="#C3B5F3" /><path d={`M0 172Q${W / 2} 150 ${W} 172V216H0z`} fill="#9BB068" />
    {back.length > 0 && <g opacity=".55" transform="translate(0 164)" aria-hidden="true">{row(back, split - back.length, Math.min(.62, (W - 25) / sum(back, 6)), 4, false)}</g>}
    <g transform="translate(0 190)">{row(front, split, Math.min(1, (W - 40 - 9 * front.length) / sum(front)), 9, true)}</g>
  </svg>;
}
