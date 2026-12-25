# Console UI rules

Read before changing any Console page. These sit on top of the shadcn component language required by `AGENTS.md`; the Personal Planet homepage follows its own skill instead, and `/console/moments` keeps its own look (see the end). Use the Console tokens in `frontend/app/console/console.css` (`background`, `muted`, `border`, `foreground`, `muted-foreground`, `primary`) rather than raw hex values.

## Surfaces

- Reference content (the question bank, lists) is a white card with solid `border` and 1px row dividers.
- An action area that sits beside it (for example 「今日安排」) must look different: a `muted` tray with a solid, slightly darker edge (`border-slate-300`), rounded `xl`, at least 24px from the list. Inside, tell kinds apart by shape rather than labels: deadlines (interviews) share one white block with dividers and a large days-left numeral in a fixed left column; routine items (plans) are a plain checklist on the tray with their checkbox in the same column. Avoid identical cards for everything.
- Never stack grey on grey: a tinted block must not sit directly against another tinted block without a solid edge or 24px of space.
- Dashed borders only for empty states or drop zones, never for a permanent area.
- Filter tabs are an underline bar: transparent background, a 1px bottom border, the active tab in `foreground` semibold with a 2px underline, inactive tabs in `muted-foreground`. On narrow screens they scroll sideways instead of wrapping.

## Text and weight

- Body text in `foreground`; secondary text in `muted-foreground`, never lighter.
- One primary (filled) button per area. Row actions are outline buttons; on phone width a row's routine action may shrink to its icon.
- Spend boldness in one place per area (in 「今日安排」, the countdown numeral); everything else stays outline or muted. Do not put a second filled button next to the page's main one.
- Status that needs action is a small tinted badge (amber for overdue, clickable); deadline urgency is red text on the numeral (≤2 days); plain dates stay muted text. Join summary parts with 「、」, not middle dots.

## Density

- Main pages show a name, one status word and the actions; counts and breakdowns belong in dialogs.
- Rows stay on one line and truncate; check phone width (about 375px) for wrapping before finishing.

## Exception: 闪光点 (`/console/moments`)

A private notebook used mostly on a phone, so it is warmer than the rest of the Console: flat illustration, large rounded cards, its own light palette in `frontend/features/moments/ui/moments.module.css`. Do not copy that palette to other pages, and do not restyle this page to the rules above.

- The writing page only holds writing, and fits one phone screen without scrolling.
- Charts show what was written, never a target: no streaks, scores, reminders or automatic praise. "想不起来", "这个月没遇到" and an unanswered question stay different from "没有".
- Shapes and icons carry the kind of a note as well as colour.
