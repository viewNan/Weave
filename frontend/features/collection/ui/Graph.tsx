'use client';
import cytoscape from 'cytoscape';
import Link from 'next/link';
import { useContext, useEffect, useRef, useState } from 'react';
import { List, Maximize, X } from 'lucide-react';
import { Button } from '../../../components/ui/button';
import { useLanguage } from '../../../shared/i18n/LanguageProvider';
import { itemCode, trail, type Folder, type Item, type Link as Tie } from '../domain';
import { smallImageUrl } from './client';
import { focus, home, ListContext, Picture } from './lists';

const UNFILED = 'unfiled', MOVE = 350, short = (value: string) => value.length > 10 ? `${value.slice(0, 10)}…` : value;
const nodeId = (number: number) => `item-${number}`;
/** The canvas cannot read CSS variables by itself, so the palette's colours are handed over: `240 10% 11%` becomes `hsl(240, 10%, 11%)`. */
const paletteColour = (element: Element) => { const values = getComputedStyle(element); return (name: string) => `hsl(${values.getPropertyValue(`--${name}`).trim().split(/\s+/u).join(', ')})`; };
const styled = (colour: (name: string) => string): cytoscape.StylesheetStyle[] => [
  { selector: 'node', style: { label: 'data(label)', 'font-size': 13, color: colour('foreground'), 'text-valign': 'bottom', 'text-margin-y': 5, 'background-color': colour('input'), width: 16, height: 16, 'text-background-color': colour('background'), 'text-background-opacity': 0.85, 'text-background-padding': '2px' } },
  { selector: '.folder[level<=1]', style: { width: 24, height: 24, 'background-color': colour('primary'), 'font-size': 16, 'font-weight': 600 } },
  { selector: '.folder[level=0]', style: { width: 32, height: 32 } },
  { selector: '.more', style: { 'border-width': 4, 'border-color': colour('border') } },
  { selector: '.item', style: { width: 20, height: 20, shape: 'round-rectangle', 'background-color': colour('background'), 'border-width': 2, 'border-color': colour('muted-foreground'), 'font-size': 12 } },
  { selector: '.picture', style: { width: 52, height: 52, 'background-image': 'data(image)', 'background-fit': 'cover', 'background-color': colour('muted'), 'border-width': 0 } },
  { selector: 'edge', style: { width: 1.5, 'line-color': colour('input'), 'curve-style': 'straight' } },
  { selector: '.near', style: { 'line-color': '#d97706', 'line-style': 'dashed', 'curve-style': 'unbundled-bezier', 'control-point-distances': 24, 'control-point-weights': 0.5 } },
  { selector: '.away', style: { opacity: 0.15 } },
  { selector: '.chosen', style: { 'border-width': 4, 'border-color': colour('foreground') } },
];
/** Fades everything that has nothing to do with `node`. */
function spotlight(graph: cytoscape.Core, node?: cytoscape.NodeSingular) {
  graph.batch(() => { graph.elements().removeClass('away'); if (node?.nonempty()) graph.elements().difference(node.closedNeighborhood()).addClass('away'); });
}

/** Moves the map up when the preview card would cover the chosen item or what belongs to it. */
function clearCard(graph: cytoscape.Core, node: cytoscape.NodeSingular, card: HTMLElement | null) {
  if (!card || node.empty()) return;
  const area = node.closedNeighborhood().renderedBoundingBox(), top = card.offsetTop - 12, hidden = area.y2 - top;
  if (hidden > 0 && area.x1 < card.offsetLeft + card.offsetWidth) graph.animate({ panBy: { x: 0, y: -Math.min(hidden, Math.max(0, area.y1 - 12)) } }, { duration: MOVE });
}

/** Folders first; the items of a folder appear when it is clicked. The list holds the same things as links. `at`: the code of an item to start from. */
export default function Graph({ folders, items, links, at }: { folders: Folder[]; items: Item[]; links: Tie[]; at: string }) {
  const { t } = useLanguage(), { href } = useContext(ListContext), box = useRef<HTMLDivElement>(null), card = useRef<HTMLDivElement>(null), map = useRef<cytoscape.Core | null>(null), places = useRef(new Map<string, cytoscape.Position>());
  const [palette, setPalette] = useState<string>();
  const place = (item: Item) => item.folder_id ?? UNFILED, filled = [...new Set(items.map(place))], first = items.find(item => itemCode(item.number) === at);
  // The fullest folder starts open, so the first look already shows some items and what they have in common.
  const [open, setOpen] = useState<ReadonlySet<string>>(() => {
    if (first) { const near = links.flatMap(link => link.from_number === first.number ? link.to_number : link.to_number === first.number ? link.from_number : []); return new Set([first, ...items.filter(item => near.includes(item.number))].map(place)); }
    const size = (id: string) => items.filter(item => place(item) === id).length;
    return new Set(filled.toSorted((a, b) => size(b) - size(a)).slice(0, 1));
  });
  const [chosen, setChosen] = useState<number | null>(first?.number ?? null), latest = useRef(chosen), shownItem = items.find(item => item.number === chosen);
  latest.current = chosen;
  useEffect(() => {
    if (!box.current) return;
    const shown = new Set(items.filter(item => open.has(place(item))).map(item => item.number)), pairs = new Set<string>();
    const folderClass = (id: string) => `folder${filled.includes(id) && !open.has(id) ? ' more' : ''}`;
    const elements: cytoscape.ElementDefinition[] = [{ data: { id: 'root', label: t('收集'), level: 0 }, classes: 'folder' }];
    for (const folder of folders) elements.push({ data: { id: folder.id, label: folder.name, level: trail(folders, folder.id).length }, classes: folderClass(folder.id) }, { data: { source: folder.parent_id ?? 'root', target: folder.id } });
    if (filled.includes(UNFILED)) elements.push({ data: { id: UNFILED, label: t('待整理'), level: 1 }, classes: folderClass(UNFILED) }, { data: { source: 'root', target: UNFILED } });
    for (const item of items) if (shown.has(item.number)) elements.push({ data: { id: nodeId(item.number), label: short(item.title), number: item.number, parentFolder: place(item), ...(item.images[0] ? { image: smallImageUrl(item.images[0].id) } : {}) }, classes: `item${item.images[0] ? ' picture' : ''}` }, { data: { source: place(item), target: nodeId(item.number) } });
    for (const { from_number: from, to_number: to, kind } of links) {
      const pair = [from, to].sort((a, b) => a - b).join('-');
      if (!shown.has(from) || !shown.has(to) || pairs.has(pair)) continue;
      pairs.add(pair); elements.push({ data: { source: nodeId(from), target: nodeId(to) }, classes: kind === 'near' ? 'near' : '' });
    }
    const layout = { name: 'cose', animate: false, randomize: false, nodeRepulsion: () => 9000, idealEdgeLength: (edge: cytoscape.EdgeSingular) => edge.hasClass('near') ? 95 : 48, nodeOverlap: 12, padding: 28, numIter: 1500, nodeDimensionsIncludeLabels: true } as cytoscape.LayoutOptions;
    const graph = cytoscape({ container: box.current, elements, minZoom: 0.3, maxZoom: 2.5, style: styled(paletteColour(box.current)), layout });
    map.current = graph;
    // A wide box gets a wide graph; then labels grow so they stay readable at the zoom that fits everything.
    if (box.current.clientWidth > 700) graph.nodes().positions(node => ({ x: node.position('x') * 1.7, y: node.position('y') }));
    graph.fit(undefined, 28);
    const larger = Math.max(1, Math.min(2.2, 0.95 / graph.zoom()));
    graph.style().selector('node').style('font-size', 13 * larger).selector('.folder[level<=1]').style('font-size', 16 * larger).selector('.item').style('font-size', 12 * larger).update();
    graph.fit(undefined, 28);
    // Nodes move from where they were, new ones out of their folder, so opening a folder does not lose the reader.
    const before = places.current, after = new Map(graph.nodes().map(node => [node.id(), { ...node.position() }]));
    if (before.size && !matchMedia('(prefers-reduced-motion: reduce)').matches) graph.nodes().forEach(node => {
      const from = before.get(node.id()) ?? before.get(node.data('parentFolder'));
      if (from) { node.position({ ...from }); node.animate({ position: after.get(node.id())! }, { duration: MOVE }); }
    });
    places.current = after;
    const settled = () => { const node = latest.current === null ? undefined : graph.getElementById(nodeId(latest.current)); spotlight(graph, node); };
    if (latest.current !== null) graph.getElementById(nodeId(latest.current)).addClass('chosen');
    settled();
    graph.on('mouseover', 'node', event => { spotlight(graph, event.target); box.current!.style.cursor = 'pointer'; });
    graph.on('mouseout', 'node', () => { settled(); box.current!.style.cursor = ''; });
    graph.on('tap', '.item', event => setChosen(event.target.data('number')));
    graph.on('tap', '.folder', event => { const id: string = event.target.id(); if (filled.includes(id)) setOpen(value => { const next = new Set(value); if (!next.delete(id)) next.add(id); return next; }); });
    graph.on('tap', event => { if (event.target === graph) setChosen(null); });
    const timer = setTimeout(() => { if (latest.current !== null) clearCard(graph, graph.getElementById(nodeId(latest.current)), card.current); }, MOVE + 50);
    return () => { clearTimeout(timer); map.current = null; graph.destroy(); };
    // `filled` and `place` come from the items.
  }, [folders, items, links, open, palette, t]);
  useEffect(() => {
    const watch = new MutationObserver(() => setPalette(document.documentElement.dataset.palette));
    watch.observe(document.documentElement, { attributeFilter: ['data-palette'] }); return () => watch.disconnect();
  }, []);
  useEffect(() => {
    const graph = map.current;
    if (!graph) return;
    graph.nodes().removeClass('chosen');
    const node = chosen === null ? undefined : graph.getElementById(nodeId(chosen));
    node?.addClass('chosen'); spotlight(graph, node);
    if (node && !graph.nodes().is(':animated')) clearCard(graph, node, card.current);
  }, [chosen]);
  const all = open.size === filled.length, line = 'mr-2 inline-block w-7 border-t-2 align-middle';
  return <><div className="flex items-center gap-2"><h2 className="mr-auto text-xl font-semibold tracking-tight">{t('关系图')}</h2><Link href={home} className={`inline-flex h-10 items-center gap-1.5 rounded-md px-2.5 text-sm hover:bg-accent md:h-8 ${focus}`}><List size={16} aria-hidden="true" />{t('返回列表')}</Link>{!!filled.length && <Button type="button" variant="outline" size="sm" onClick={() => setOpen(new Set(all ? [] : filled))}>{all ? t('全部收起') : t('全部展开')}</Button>}<Button type="button" variant="outline" size="icon" aria-label={t('显示全图')} title={t('显示全图')} onClick={() => map.current?.animate({ fit: { eles: map.current.elements(), padding: 28 } }, { duration: MOVE })}><Maximize size={18} /></Button></div>
    <div className="relative mt-3"><div ref={box} role="img" aria-label={t('收集的关系图，列表里有同样的内容')} className="h-[calc(100svh-19rem)] min-h-96 lg:h-[calc(100svh-16rem)] overflow-hidden rounded-md border bg-card" />
      {shownItem && <div ref={card} className="absolute inset-x-3 bottom-3 z-10 flex items-start gap-3 rounded-lg border border-input bg-background p-3 sm:right-auto sm:w-80">
        <Link href={href(shownItem.number)} scroll={false} className={`flex min-w-0 flex-1 gap-3 rounded-md ${focus}`}><Picture item={shownItem} className="h-20 w-20 shrink-0" /><span className="min-w-0"><span className="line-clamp-2 text-sm font-semibold underline underline-offset-4">{shownItem.title}</span><span className="mt-1 line-clamp-2 text-sm text-muted-foreground">{shownItem.summary}</span></span></Link>
        <button type="button" aria-label={t('关闭')} title={t('关闭')} className={`grid h-8 w-8 shrink-0 place-items-center rounded-md hover:bg-accent ${focus}`} onClick={() => setChosen(null)}><X size={16} /></button></div>}</div>
    <p className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-sm text-muted-foreground"><span><i className={`${line} border-input`} />{t('所属分类')}</span><span><i className={`${line} border-dashed border-amber-600`} />{t('内容相似')}</span><span>{t('带浅色圈的分类可以点击展开')}</span></p></>;
}
