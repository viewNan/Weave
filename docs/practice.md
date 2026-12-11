# Practice / 练习清单

## Quick-Response Drill / 快反模式

In focus practice, expand **快反 ▸** inside the card. The bar starts collapsed
when FocusMode opens unless **自动 / Auto** is enabled. Expansion lives in FocusMode and persists across card
changes for continuous practice. Ratings remain the main actions. A single rounded, bordered muted tray groups the controls. Its header pairs
快反 with Auto and settings; the action row keeps Japanese Play/Stop, Record/Stop,
manual countdown/skip, and accessible Pause/Reset icons on one line at 375px.
Phase announcements are screen-reader-only inside the tray, avoiding a duplicate
visible phase label. Recording playback uses compact browser audio controls at
the bottom of the tray. Nothing is uploaded.

Settings are local to this browser under `practice-drill`:
`{"auto":false,"blind":false,"oneShot":false,"rate":1,"preset":"5+30"}`. Corrupt or partial
values safely default. Preferences load lazily on the first card render so blind
listening cannot briefly reveal the prompt on card changes. Blind listening only
hides the prompt while the drill bar is expanded, behind a native button
(click, Enter or Space; `aria-expanded`). One-shot blocks replay for this card
only when blind listening is enabled. Rates: 1.0 / 1.2 / 1.35. Countdown: off,
5s preparation + 30s speaking, or 5s + 60s. Settings do not alter saved questions.
The UI and drill copy use Chinese/English; the unused Japanese translation map
was removed. Japanese speech remains available independently of UI language.

Enable **自动 / Auto** beside 快反 to expand the panel and start one pipeline per
card visit: Japanese speech → preparation countdown → speaking (automatically
start recording) → done (automatically stop recording and keep the playback).
Manual skip triggers the same recording transitions. With countdown off,
recording starts immediately after speech finishes; use **暂停 / Pause** to stop.
Auto waits for an installed Japanese voice if voices are still loading.

**暂停 / Pause** stops speech, resets the countdown, and stops recording while
keeping the finalized clip or existing playback. Turning Auto off immediately
does the same, including cancelling a pending microphone request. Pausing,
stopping, finishing, changing settings, hiding the tab, or leaving the card
cancels that run; it never restarts automatically on the same visit. Toggle Auto
off and on while idle to start again. Collapsing the panel also turns Auto off.
Auto is persisted for subsequent cards; recording clips stay in memory only.
Manual Play cancels the automatic pipeline and retains the manual controls.

The countdown starts after speech finishes or via the manual button (useful for
visually reading GD material). It replaces the existing upper-right elapsed timer,
uses absolute `Date.now()` deadlines, and offers skip and reset. Its numeral is
the drill's sole bold element and turns red in the final five seconds. A translated
phase label (准备 / 作答 / 完成) sits beside it in muted, normal-weight text; the
header stays on one line at 375px with metadata truncated as needed. Phase changes
announce accessible status. Both timer transitions and manual skip play a soft
880Hz single beep (0.12s) for preparation → speaking, and a lower 520Hz double
beep (0.10s pulses, starts 0.16s apart) for speaking → done. Each pulse disconnects
its audio nodes when it ends. Unavailable or suspended Web Audio leaves the
countdown working silently. There is no ambient audio or paid API.

Only an installed `ja-JP` voice is used (case-insensitive, accepting `ja_JP` too).
Names matching premium / enhanced / natural / neural / Siri / Google rank first,
then default voices, then local voices; ties keep browser order. Other locales
are never selected. Windows without a Japanese voice pack and
some Firefox installations may have none: Play is disabled with an inline notice;
recording and manual countdown still work. The voice list refreshes on
`voiceschanged`. Japanese punctuation (`。？！`, also `?!`) and newlines split
speech. Sentences up to 90 characters stay intact; longer sentences split at
the comma (`、`) nearest 90 characters, falling back to a hard split only when
no comma is available. Each chunk has a character/rate watchdog so a
missing `onend` cannot stall the countdown. Voice speeds vary, so the watchdog is
an estimate and may truncate an unusually slow voice. On iOS Safari, speech,
playback and microphone can compete for the audio session; use one at a time and
retry after a user gesture if the OS suspends audio.

Microphone use needs permission and a supported secure-context MediaRecorder.
The browser chooses its codec; playback blobs use `recorder.mimeType`. All tracks
stop immediately on recording stop/cancel, and recording URLs are revoked on
replacement or cleanup. Replaying the prompt stops active speech, recording and
countdown while preserving an already-recorded playback clip. Explicit Stop/reset
and starting a new recording revoke and clear the clip. Leaving a card, actually exiting the focus dialog,
editing or rating flash clears speech, countdown, watchdogs and recording. Busy
state (including Star and note saves) only disables drill controls and preserves
media and countdown state. Hiding the tab stops speech, countdown and active
recording, but preserves an already-recorded playback URL until cleanup. Escape
that only closes StrategyDrawer does not interrupt drill media. A microphone
permission request resolved after cleanup has its returned tracks stopped too.
The drill controls follow rating disable rules.
Recording can run alongside the countdown in either starting order; stopping a
recording keeps the countdown running.

## MCP drill handoff / 免手动复制工作流

完整的 MCP 端点、OAuth 认证、Prompts 与全部 Tools 参考见 [MCP 接口文档](mcp.md)。

`initialize.instructions` directs agents to call the read-only
`practice_drill_guide` for quick-response and GD requests. The guide provides
面接快反 (60–150-character realistic follow-ups, first outline line
`質問の核心：...`, active vocabulary and conclusion-first 一文一義 polite scripts),
資料読み取り型GD (material bullets + teammate question, first outline line
`議論の核心・局面：...`, summary/confirmation/progression phrases and 30–45s
scripts), weak-item calibration and the exact import template. Both use
`TYPE: 快反` / JSON `question_type: "快反"`.

1. Call `practice_overview`; choose the existing primary set with the most visible
   questions (`sets[].questions`), or ask once if ambiguous/no set exists. Never
   create a new drill set. Agents cannot infer the browser's selected set; if the
   primary set is not selected, select it in the existing set picker.
2. Read `practice_list_questions(status="weak")` and full details as needed;
   calibrate using actual shaky/unknown answers, never invented experience.
3. Generate material in the dedicated `# 快反` category and call
   `practice_import(preview=true)`. Only when there are zero errors and
   `updated=0` may AI-generated additions immediately use the identical text with
   `preview=false`. Unchanged questions can be reused. Any edit/overwrite of an
   existing question or archive still requires user confirmation. Existing atomic
   import, revision, conflict and archive protections apply unchanged.
4. Refresh overview for the category ID. In `overview.plans`, check for an existing
   non-archived plan on `overview.study_day` (Tokyo 04:00 boundary) that already
   covers the drill category (`group_ids` includes the drill group ID) or has title
   `"快反"`. Reuse that plan; only call `practice_add_plan` with the drill group ID
   if none exists, avoiding duplicate plans for the same day.
5. Report additions, reused questions, category and today's plan afterwards.

The MCP server advertises `capabilities.prompts = { listChanged: false }`.
`prompts/list` exposes `quick_drill_generate` and `quick_drill_coach`.
`prompts/get` accepts `{ "name": "quick_drill_generate" }` or the coach name
(no arguments); each returns a user message with the appropriate tool workflow.
Both the drill guide and `quick_drill_generate` explicitly require the same
today-plan reuse check before creating a plan.
Unknown names and invalid parameters return JSON-RPC `-32602`. The coach waits
for a real answer before recording feedback. No new database migrations or npm
dependencies are required for this feature.

The personal Console feature lives at `/console/practice`. It uses the existing
`PUSH_SUBSCRIPTIONS_DB` Cloudflare D1 binding and the same-origin write protection
already used by the single-user Console. It does not add accounts or sharing.
The existing Console is directly accessible; same-origin validation is not a
login system. Any deployment-level Cloudflare Access policy must cover both the
Console page and `/api/internal/practice`.

The current score, count display and **Start practice** rules are documented in
[练习积分、统计与随机练习规则](practice-scoring.md). The bank keeps its original
category order; only a focus practice session can be shuffled.

## Storage and release

Apply `frontend/migrations/0021_practice_templates.sql` **before deploying** the
custom practice template feature. It only adds `practice_templates`; existing
tables and data are unchanged. Templates are global to this personal Console,
independent of the selected practice sets, and sync through D1 across devices.
Rows are never deleted: archive hides a template and restore brings it back.

In the custom dialog, **存为模板** reveals a name input with 保存 / 取消. Click a
saved name to load its original pasted text into the existing preview; small row
buttons rename or archive it. Archived templates appear in a collapsed
**已归档模板（N）** section with 恢复. Enter saves names unless an IME composition
is active; template actions keep the dialog open and failures keep the drafts.
The existing local `practice-custom` textarea draft remains a device-local
convenience; saved templates live in D1, not localStorage.

`POST /api/internal/practice` uses `action: 'template'`, a client-generated `id`,
and `mode: 'create' | 'rename' | 'archive' | 'restore'`. Create requires a name
(1–100 characters) and source (1–10,000 characters); whitespace-only values are
rejected and the pasted source is stored verbatim. Reusing a creation ID with
the same name/source is safe to retry; conflicting content is rejected. Rename
only updates the name; archive/restore only change archived state (all update
`updated_at`). Unknown IDs are errors. The dashboard includes active and archived
templates for every set selection. Existing same-origin and deployment-level
access protection applies. Practice export remains unchanged and omits templates.

Apply `frontend/migrations/0013_practice.sql`, `0014_practice_question_numbers.sql`
and `0018_practice_upgrade.sql` to the existing D1 database before releasing. 0018 only
adds columns and tables; it must run once, before the new code is deployed. For local
development, from `frontend`:

```sh
npx wrangler d1 execute PUSH_SUBSCRIPTIONS_DB --local --file migrations/0018_practice_upgrade.sql
```

Remote migration and deployment are separate release operations. No production
data or configuration is included here. Practice data is server-side; refreshing
or opening another device reads the same database. Offline writes are not queued.

## Import format / 导入格式

```text
# 大分类名称
Q: 题目内容
ID: Q0001
CODE: A01
URL: https://example.com/doc
A:
关键词提示整块
S:
参考口语稿整块
```

| Marker | Meaning |
| --- | --- |
| `# ` + text | Category, 1–100 characters |
| `Q:` + text | Question; may continue on following lines |
| `ID:` | Optional. Existing question number (`Q0001`) or UUID, for updates only |
| `CODE:` | Optional display code, up to 40 characters |
| `URL:` | Optional `http`/`https` reference link |
| `A:` on its own line | Optional answer outline block |
| `S:` on its own line | Optional reference script block, after `A:` |

`ID:`, `CODE:` and `URL:` are recognised only before `A:`/`S:`; inside those blocks
they are ordinary text. Block content keeps paragraphs, indentation and lists. To
include a literal line starting with a marker (`#`, `Q:`, `A:`, `S:`, `ID:`, `CODE:`,
`URL:`, three backticks) put a backslash before it. One outer code fence is accepted.

JSON is accepted too: an array, or `{"items": [...]}`, of objects with `category`,
`question`, and optionally `id` or `question_number`, `code`, `outline`, `script`,
`reference_url`. Unknown fields are errors. Error positions are entry numbers.

### Matching and updating

Import targets one practice set. Each entry is matched in this order:

1. `ID:` (UUID or question number). A reference that is not found is an error, so a
   typo never creates a copy.
2. `CODE:`. Several questions with that code is an error. An unused code falls through.
3. The same question text in the same category (NFC, collapsed whitespace).

A match updates category, question, code, outline, script and link. **Omitted or empty
optional fields keep the stored value**; clearing a field is done in the editor. UUID,
question number, star, order within an unchanged category and all attempts are kept. A
moved question goes to the end of its new category. Unmatched entries are appended.

The whole import is rejected for any format error, an archived target category, a
change to an archived question, two entries matching one question, or a resulting
duplicate text in a category or duplicate code in the set. Writes are one atomic D1
batch; a question edited between reading and writing cancels it with a conflict.

The dialog requires **预览改动** (added/updated/unchanged, with before and after) before
**确认导入**. Limits per import: 1 MB, 100 categories, 1,000 questions, 4,000 characters
per question, 200,000 per outline, 100,000 per script.

### Import history / 导入记录

Every import that adds or updates something stores its time, set, counts and one row
per changed question with the changed fields before and after (`practice_imports`,
`practice_import_changes`). The `⋯` menu lists the latest 100. There is no one-click
revert: restore old text by copying it into the editor or a new import. Manual edits
in the editor are not archived.

## Practice semantics

Focus practice can end early from the header after pending field edits are saved.
The round summary counts only successfully rated questions and lists them in first-rating
order with their latest rating; skipped and untouched questions appear only as a remaining
count. Continuing resumes the first unrated question in the same queue and keeps visits.
Weak-question retries start a new round; once every question is rated, another full round
uses the current shuffle preference (or preserves pasted order in custom sessions).

### 自定义练习 / Custom practice

「开始练习」旁的「自定义」可粘贴 AI 返回的题号清单，每行一题；支持列表标记、代码围栏、
编号后的说明文字，以及不区分大小写的展示编号或固定 Q 编号。实时预览识别结果和未识别行，
有未识别行时仍可开始已匹配的题目。重复题目只保留一次，同名展示编号采用题库顺序中的第一题。
候选范围是所选练习集的全部有效题目，含深挖题，不受分类、状态、搜索或深挖开关影响。
弹窗里的复制图标一键复制当前语言的完整出题 Prompt（默认 10 题、只回复题号）与可用题目清单；用户自行交给 AI。
粘贴内容保存在本机 `practice-custom`。自定义会话及弱项重练均保持粘贴顺序，隐藏随机开关，
不改变已保存的随机偏好；评级沿用现有 FocusMode 记录流程，无需迁移或接口改动。

- Study day: **Asia/Tokyo, 04:00** to the next 04:00. Server time is authoritative.
  Midnight does not reset the day. Old-page requests after 04:00 are rejected and
  refreshed, rather than editing the previous day's latest record.
- Focus practice creates one attempt per question visit. Rating again within the same
  visit (via 上一题) corrects that attempt; a new session creates new attempts. Skipping
  creates nothing. A note typed before rating is saved with the rating.
- History supports individual soft deletion, restoration and notes. Recent
  attempt changes offer an eight-second undo. Historical deleted rows remain
  recoverable in history after this window.
- Practice writes use item revisions and atomic conditional batches. A stale
  device cannot overwrite a newer item revision. Retrying the same creation ID
  cannot create a duplicate attempt. Item edits also check the current revision.
- The daily goal (default 5, stored in `practice_settings`) counts distinct active
  questions practiced today in the selected sets.
- Per-question counts derive from non-deleted history. Fluent progress is 20 points per
  fluent attempt, capped at 100 (5 dots), with no daily cap.
- Focus practice uses the filtered list. In order keeps category and question order;
  shuffled puts unable, hesitant, unrated, then fluent, random within each tier.

## Verification

`npm test` includes real SQLite tests of the migration and service SQL, atomic
rollback, duplicate imports, archive conflicts, revision conflicts, history,
undo, 04:00 boundaries and existing same-origin validation. Run `npm run
typecheck` and `npm run build` before release. Local tests do not prove a remote
migration or Cloudflare Access policy has been applied.

## 固定编号与完整导出

每题有全题库唯一的固定编号（Q0001、Q0002……），用于给 AI 对应题目。
编号与排序无关，编辑、随机练习、移动分类和归档都不会改变编号。
0014 迁移按现有题库/分类顺序分配首批编号，新题由数据库触发器分配；
保留历史编号映射，即使以后永久删除题目，也不复用编号。UUID 仍是内部标识。

`⋯` 菜单里的“导出”可选择当前或全部题库，一次显示可复制的整合文字，也可下载
UTF-8 Markdown。包括分类、题目、要点、编号、UUID、星标、顺序、归档、
逐次练习评级、备注、时间、学习日及删除标记；统计和分数按有效历史重新计算。
导出使用一次数据库查询读取一致快照，接口禁止缓存，不会发送给外部 AI。

保留逐次记录可以在以后修改加分和排序规则时重新计算。仅有累计次数无法
重建练习顺序、时间或备注；从未保存的信息以及评级纠正前的旧值无法恢复。
导出 Markdown 适合阅读、保存及给 AI 整理，不是现有内容导入格式，目前
没有一键恢复全部历史的功能。实际数据和本地测试数据都不得提交到 Git。

题库按分类标题分区，每行只有展示编号、题干、5 格进度和星标；点击整行打开详情。
专注练习模式是全屏单卡视图。“回答思路”通过列表和练习界面右下角的浮动球打开，
是无背景遮罩的非模态面板，页面仍可点击和滚动。面板内部滚动，点击浮动球、× 或 Escape
关闭；Escape 优先关闭面板，不退出练习。开关状态跨卡片和进入/退出练习保留，
速查卡的编辑、新增和删除仍保存在本机浏览器 `practice-strategies`。

详情中的题干、展示编号、要点、参考稿和链接可就地编辑，空字段可直接添加。
文字可选中复制，每个字段也有键盘可达的编辑按钮；链接与编辑操作分开。
保存后保持详情打开；完整“编辑”表单仍用于分类与排序。专注卡片也提供相同的字段编辑器，
编辑期间禁用评级、跳过和上一题，保存后返回原卡片，保留会话、备注、计时和已显示的提示。
关闭详情、开始练习、进入完整表单或退出练习前，未保存的改动需要确认放弃。
保存沿用带版本检查的 item 请求；失败（含版本冲突）保留输入并显示错误。
内容限制：题干 4,000 字、展示编号 40 字、要点 200,000 字、参考稿 100,000 字，
参考链接最多 2,000 字且只接受 http/https。

## 多选练习集

练习集选择是可多选的下拉框，至少保留一个。
题库列表、今日目标、筛选和练习都作用于所选练习集的合集；分类按练习集顺序再按分类顺序排列。
选择保存在网址 `setIds`（逗号分隔，兼容旧的 `setId`）和本机浏览器中。接口 `GET /api/internal/practice?setIds=a,b`
返回合并后的分类与题目，`setId` 为第一个所选练习集。导入、重命名和新增分类只作用于一个练习集，
对话框中的“目标练习集”默认是第一个所选练习集。导出的“所选题库”包含全部所选练习集。


## 2026-12-01：快捷记录、原位编辑与题目分类

新增迁移 `0019_practice_question_type.sql`，只添加 `question_type TEXT NOT NULL DEFAULT ''`；不修改 0018。本次未在应用数据库执行迁移。题目分类独立于大分类，最多 40 字；建议经历行动型、判断选择型、质询压力型、观点假设型，也接受自由文字。服务保存时省略该字段保留原值，显式空字符串清空；导入中省略或留空则沿用已有可选字段规则，保留原值。仪表盘、搜索、预览、导入变更档案和完整 Markdown 导出均包含此字段。

指针设备上，列表行悬停或键盘聚焦时在固定宽度的进度位置显示 ○ △ × 与星标；触屏与批量管理保留简洁行。快捷记录使用客户端 attempt UUID，防止双击重复创建；提示约 8 秒，可撤销为软删除。提示仍有效时，同题换评级修正同一记录。详情的 `记录本次` 在同一次访问内复用记录；学习日改变后使用新 UUID。学习日仍按东京时间 04:00 切换。

详情的编号、题目、关键词提示、参考稿、参考链接均可点击或通过键盘激活编辑，失焦保存；Escape 还原当前字段。参考稿默认折叠，链接通过独立图标打开。编号为空时显示固定 Q 编号，自定义编号存在时仍保留小号固定 Q 编号。大分类与题目分类在原位更改。编辑字段排队保存并使用最新 revision；失败保留草稿，提供重试和放弃。重试仅允许在原字段未被其他设备改变时重新提交。关闭详情或离开专注练习前等待保存，失败时保持打开。完整表单只用于新增和管理中的编辑。

分类标题可折叠；首个标题旁提供全部折叠/展开。状态存在当前浏览器 localStorage，搜索期间临时展开匹配分类，不覆盖保存状态；练习队列始终包含所有筛选结果。回答思路面板在外部 pointerdown 时关闭，不阻止原点击，面板内编辑与删除确认保持打开。

### 导入格式补充（以下均为虚构示例）

Markdown 在 `A:`/`S:` 前可选填 `TYPE: 经历行动型`；JSON 使用 `question_type`。正文中行首的 `TYPE:` 与其他保留标记一样用反斜杠转义，导入后去掉反斜杠。

支持直接粘贴逐行模板：

```text
A. 示例大类甲
标号
题目
题目分类
关键词提示（日语版）
A01
サンプルの質問です。
经历行动型
キーワード一 / キーワード二
A02
別の架空質問ですか。
判断选择型
```

也支持四列制表符行：编号、题目、题目分类、关键词提示（最后一列可空）。忽略可选表头：标号、题目、题目分类、关键词提示…、对应主干大类、深挖新编号。编号支持 A01、S1-01，以及深挖 SA01、sf3、SA01-2（不区分大小写）。深挖按第二个字母归类，SA01 属于 A；S1-01 仍属于 S。每条逐行记录依次包含编号、单行题目、以「型」结尾的分类，后续所有行直到下一个编号或大分类声明均为提示。

`A. 名称` 声明字母的大分类，可出现在记录前或记录间。未声明的字母优先匹配目标练习集中同字母加点的分类；无此前缀分类时，寻找已持有该字母常规或深挖编号的唯一未归档分类。不唯一或不存在时报告原始行号，归档分类保护仍然适用。所有格式先精确匹配分类名称，否则去掉两侧开头的 `X.` 前缀后，唯一同名则复用（`A. 示例` 不会重复创建已有的 `示例`）；有歧义时报错，需使用完整名称。沿用原有 ID/编号/同分类同题目的匹配、预览、归档保护和导入档案规则。解析格式错误会带行号返回，不猜测缺失内容。

### 深挖列表开关

所选练习集有深挖题（编号匹配 `^S[A-Za-z]\d`，不区分大小写）时，第二行工具栏显示「深挖」开关。默认关闭，偏好保存在本机 `practice-deep`。关闭时，列表、分类计数、搜索、筛选和从列表开始的练习均排除深挖题，只有隐藏题目的分类不显示。开启后深挖题出现在原有大分类中；分类内常规题在前、深挖题在后，各自保持原顺序，顺序练习沿用此顺序。

开关不修改题目、导出、管理、导入匹配或每日目标等统计。已打开的详情和进行中的会话保留题目，即使编辑编号后它会被列表隐藏；详情中的「练这一题」仍可使用。

### 内容修改存档

迁移 `0020_practice_content_history.sql` 用数据库触发器记录题目和大分类的每一次内容修改（新增、改前改后、归档与恢复），启用时先保存一份当时内容的基线。星标、排序和练习记录不计入。目前没有页面入口，需要时用 SQL 查询 `practice_content_history`。

## 今日安排、复习规划与面试

迁移 `0022_practice_planner.sql` 新增 `practice_interviews` 与 `practice_plans` 两张表，只做添加；**部署前先执行**。两者都只归档、不删除。

- **今日安排**（搜索栏下方、题目列表上方；浅色底加实线边框；面试集中在一个白色块里，左侧大号数字显示还有几天，计划是托盘上的勾选清单，与白色题目列表区分；可折叠，折叠状态存本机 `practice-today-collapsed`）：每行一条。7 天内的未归档面试（名称、倒计时、冲刺，点名称编辑）和今天到期或逾期的计划（勾选即完成；点「逾期 N 天」顺延到今天；`···` 菜单可复制题单给 AI 对练、改期或删除）。更远的面试和之后的计划收在底部「之后还有…」，点开就地展开。
- **复习规划**：分「新建计划」「全部计划」两页。选日期（明天 / 3 天后 / 1 周后 / 指定），勾选模块（大分类，含其深挖题），计划名称与粘贴题号收在「更多选项」里。模块旁仅在有记录时显示上次练习的学习日和下一次已排日期。计划保存模块 ID，所以之后加进该模块的题也会被包含。已完成的计划保留 30 天。
- **面试**：公司、岗位/轮次、日期、题号清单（与自定义练习相同的解析）和备注。出题 Prompt 会带上这场面试的信息。公司特有的题放进普通大分类，面试结束后归档。
- **本轮结算**只有一个主按钮，下方是「继续剩余」和「安排复习」菜单（复习模块，或只排卡顿/不会）。

接口：`action: 'interview'` 的 `mode` 为 `create | update | archive | restore`；`action: 'plan'` 的 `mode` 为 `create | update | move | done | undone | archive`。创建使用客户端 ID，可安全重试。日期为 `YYYY-MM-DD` 学习日。

### 快反计时与反馈

录音按钮显示红点和实时用时；录音完成后使用紧凑播放器回放、暂停和拖动进度，
浏览器未提供有效音频时长时使用实际录音时长。本轮结算显示冻结的本轮用时，
有评级时同时显示平均每题用时；继续保留本轮起点，再练一轮重新计时。

MCP `practice_list_questions` 支持精确的 `question_type` 筛选（忽略大小写与两侧空白），
例如 `question_type="快反"` 可与 `status="weak"` 组合。
教练将实际观察到的反馈写入 `practice_record.note`，固定四行：
`要点：<是否抓住核心>`、`卡壳：<原话或卡顿处>`、
`替换：<更自然的商务日语短句>`、`下次：<1条可执行的改进点>`。
不得编造用户回答或经历；编辑或归档题目仍须确认。

## 可选 AI 快反点评

快反托盘的「AI点评」默认关闭，偏好仅存本机。开启后，每段新录音自动经
`gpt-4o-transcribe` 转写日语，再由 `gpt-4.1` 对照服务端题干、要点及参考稿评分。
需要服务器配置 `OPENAI_API_KEY`；未配置时仍可正常练习。单段录音上限 10 MB。

桌面右侧白色面板显示红黄绿评分（80 分起过关、60 分起待打磨，否则需重练）、
一句简短日语结论、最多两条日语漏点和两组日语局部表达修正；手机上排列在主卡片与评级下方。
漏点仅来自要点或参考稿中明确写出、转写中遗漏的内容；两者均为空或已全部覆盖时返回空数组，
不追加志望動機等未要求的内容。修正只针对措辞、语法或敬语，每项为短语或单个分句，
尽量不超过 35 字，不引用或改写整个回答段落；没有需要修正的表达时返回空数组。
原话与建议用平静的两行对照展示，不用删除线。评分数字是面板唯一的粗体视觉锚点；
「重新评测」「立即评测」及转写开关均用常规字重、次要文字颜色。
面板底部仅保留「查看转写 ▸ / 收起转写 ▾」，点评不写入个人备注。

音频只在浏览器及服务请求内存中短暂存在，不保存至 D1、R2 或磁盘。开启点评后，
录音发送给 OpenAI 转写，转写与题干/参考材料用于评分；Responses 请求使用 `store: false`。
应用不记录音频、转写或认证信息。点评与转写不自动保存；练习备注仍由用户自行填写并沿用已有保存与评级流程。
切题、清除或替换录音、重置及退出会中止浏览器中的在途请求并清除对应评测状态。
