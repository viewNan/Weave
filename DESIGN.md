# Console UI rules

Read before changing any Console page. These sit on top of the shadcn component language required by `AGENTS.md`; the Personal Planet homepage follows its own skill instead, and `/console/moments` keeps its own look (see the end). Use the Console tokens in `frontend/app/console/console.css` (`background`, `muted`, `border`, `foreground`, `muted-foreground`, `primary`) rather than raw hex values.

## Frame

- The menu sits on the `sidebar` colour; the page is one sheet beside it with a 1px edge and an 8px radius. Phones have no inset. `<main>` is the scroll container.
- The bar on top holds the page's name on the left and its actions on the right, only those used often; appearance and language sit at the foot of the menu. A page puts its own actions there with `PageActions` (`frontend/components/PageActions.tsx`); they leave the page's `<fieldset>`, so pass `disabled` yourself.
- Everything above the page content is exactly 57px high at every width, because Moments and the full-height pages use `calc(100svh - 57px)`. Anything sticky below the bar uses `top-[57px] md:top-[43px]`.

## Surfaces

- Depth comes from lines and columns, not from cards: no shadows on the page, no box inside a box. Sections are divided by 1px lines that run the full width of the sheet; a second topic goes in a side column behind a vertical line.
- Lists run edge to edge with 1px row dividers. Group headings are a `muted` strip.
- Reading and editing pages (brief, recipe, settings) are a centred column with one large title.
- Tell kinds apart by shape rather than labels: interviews have a large days-left numeral in a fixed left column, plans are a checklist.
- Never stack grey on grey. Dashed borders only for empty states or drop zones.
- Tabs are an underline bar: the active tab in `foreground` with a 2px `primary` underline, inactive tabs in `muted-foreground`. On narrow screens they scroll sideways instead of wrapping.
- Buttons and inputs are 32px high from `md` up and 40px on phones.

## Palettes

- Fourteen palettes: two themes, six general and six Morandi, in `frontend/features/appearance/palettes.ts` and `console.css`; the choice is kept in the browser and `ocean` is the default. Page code only uses the tokens, so every palette works everywhere. `classic` is the black and white used before December 2026.
- A palette is a pair of colours that differ clearly: one for the menu, one for buttons and marks. Grey with a slight tint was tried and found dull. A dark menu sets its own text colours on `.console-sidebar`.
- The themes `paper` (light) and `planet` (dark, never the default) have a canvas, a menu and cards at three depths, a faint texture on the canvas, and buttons as a soft patch with coloured words. They are on trial: to drop one, remove its blocks in `console.css`, its entry in `palettes.ts` and its two names in the messages.
- `planet` is the only palette with a dark page. A fixed colour such as `text-red-600` needs its counterpart in the `planet` block; a token does not.
- A new palette needs a block in `console.css`, a name in all languages, and must pass the contrast check in `frontend/tests/appearance.test.ts`.
- Colour with a fixed meaning stays the same in every palette: red for urgent, amber for overdue, the three kinds on the activity wheel.

## Text and weight

- Body text in `foreground`; secondary text in `muted-foreground`, never lighter.
- One primary (filled) button per area. Row actions are outline buttons; on phone width a row's routine action may shrink to its icon.
- Spend boldness in one place per area (in 「今日安排」, the countdown numeral); everything else stays outline or muted. Do not put a second filled button next to the page's main one.
- Status that needs action is a small tinted badge (amber for overdue, clickable); deadline urgency is red text on the numeral (≤2 days); plain dates stay muted text. Join summary parts with 「、」, not middle dots.

- Pages are written with the Latin sizes; `console.css` makes Chinese and Japanese one step smaller and lighter for the classes `text-sm`, `text-[13px]`, `text-base`, `font-medium` and `font-semibold`. Use those classes rather than new sizes, and look at a page in Chinese before finishing.

## Wording

- Chinese interface text is short written Chinese (「最近收藏」「批量整理」「返回列表」), not a spoken phrase (「最近收的」「选几条来整理」). Name the thing or the action, and no English word where a common Chinese one exists.

## Density

- Main pages show a name, one status word and the actions; counts and breakdowns belong in dialogs.
- The collection has two rows above its cards and no side column: categories, then tags, each on one line. An item opens in a drawer on the right, so the list stays in place. Pictures keep their shapes in equal columns, and links in lists are not underlined.
- Rows stay on one line and truncate; check phone width (about 375px) for wrapping before finishing.

## Exception: 闪光点 (`/console/moments`)

A private notebook used mostly on a phone, so it is warmer than the rest of the Console: flat illustration, large rounded cards, its own light palette in `frontend/features/moments/ui/moments.module.css`. Do not copy that palette to other pages, and do not restyle this page to the rules above.

- The writing page only holds writing, and fits one phone screen without scrolling.
- Charts show what was written, never a target: no streaks, scores, reminders or automatic praise. "想不起来", "这个月没遇到" and an unanswered question stay different from "没有".
- Shapes and icons carry the kind of a note as well as colour.
