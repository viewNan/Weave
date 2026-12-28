# Weave Practice MCP 接口文档

Weave 提供基于 **Streamable HTTP（无状态 JSON-RPC 2.0）** 的 MCP Server，用于让外部 AI 客户端（如 ChatGPT、Claude 等）直接读写个人面试练习题库、生成快反/GD 题目、安排今日复习计划并记录练习点评；也可以读取「闪光点」私人记录、按用户要求添加新的一条。

> **安全边界**：所有 MCP 工具只支持读取、新增、修改与归档（可恢复），**不提供任何永久删除操作**；「闪光点」只能读取和新增，不能修改或删除；所有响应均带 `Cache-Control: no-store`。

---

## 1. 端点与认证

| 端点 | 方法 | 说明 |
| --- | --- | --- |
| `/mcp` | `POST` / `OPTIONS` | MCP JSON-RPC 2.0 入口（需 Bearer Token） |
| `/.well-known/oauth-protected-resource` | `GET` | OAuth 受保护资源元数据 |
| `/.well-known/oauth-protected-resource/mcp` | `GET` | `/mcp` 专用资源元数据 |
| `/.well-known/oauth-authorization-server` | `GET` | OAuth 授权服务器元数据 |
| `/.well-known/openid-configuration` | `GET` | OIDC 兼容发现元数据 |
| `/oauth/register` | `POST` | 动态客户端注册（仅允许 HTTPS 或 loopback 回调） |
| `/oauth/token` | `POST` | 授权码换 Token（强制 PKCE `S256`）与 Refresh Token 轮换 |
| `/console/connect` | `GET` | 用户授权确认页（位于 Cloudflare Access 保护后） |

### 认证方式
- **推荐：OAuth 2.1 + PKCE（`S256`）**，通过客户端自动发现完成授权。
- **备用静态 Token**：在服务端配置环境变量 `WEAVE_MCP_TOKEN`（长度 ≥ 32 字符）后，可直接用 `Authorization: Bearer <token>` 访问 `/mcp`。

### 协议版本与能力
- 支持协议版本：`2025-11-25`、`2025-06-18`、`2025-03-26`、`2024-11-05`。
- `initialize` 声明能力：
  - `capabilities.tools = { listChanged: false }`
  - `capabilities.prompts = { listChanged: false }`
- `initialize.instructions` 会向客户端说明题库结构、1.5 小时防刷分熟练度规则（每日 04:00 JST 切日）、确认边界以及快反工作流。

---

## 2. MCP Prompts

通过 `prompts/list` 查看，通过 `prompts/get`（参数 `{ "name": "<prompt_name>" }`）获取，未知名称返回 JSON-RPC `-32602`。

| Prompt 名称 | 用途 |
| --- | --- |
| `quick_drill_generate` | 读取快反指南与薄弱题，在现有主练习集 `# 快反` 分类下生成面接快反或資料読み取り型 GD 题目，免手动复制追加导入，并复用或创建今日快反计划。 |
| `quick_drill_coach` | 按快反/GD 规则带练，等待用户真实作答后点评，并按固定四行格式写入 `practice_record.note`。 |

---

## 3. MCP Tools 总览

> 凡接收 `question` 参数的工具，均支持传入 **题目 UUID**、**全局编号（如 `Q0012`）** 或 **自定义编号（如 `A01`）**。若某自定义编号在多个题库中重复，工具会返回 409 并提示改用唯一 `Q` 编号。

### 3.1 只读工具（`readOnlyHint: true`）

| 工具名 | 标题 | 关键参数 | 说明 |
| --- | --- | --- | --- |
| `practice_drill_guide` | 快反练习指南 | 无 | 返回面接快反与資料読み取り型 GD 的出题规则、示例、弱项校准方式、导入模板、四行教练点评格式及完整工作流。 |
| `practice_overview` | 练习概览 | `include_archived?: boolean` | 返回 `study_day`（04:00 JST 切日）、`daily_goal`、各题库及可见题数（`sets[].questions`）、分类列表、今日已练题数、复习计划、面试倒计时与练习模板（含 `missing_codes` 失效编号提示）。 |
| `practice_list_questions` | 列出题目 | `set_id?`, `group_id?`, `question_type?`, `status?` (`all`\|`starred`\|`unfinished`\|`weak`), `search?`, `include_archived?`, `limit?` (1–300), `offset?` | 列表检索题目。`question_type` 为精确匹配（去两侧空白、忽略大小写），例如 `question_type="快反"` 搭配 `status="weak"` 可精准筛选快反薄弱题。 |
| `practice_get_question` | 查看题目 | `question` (必填), `history_limit?` (0–100, 默认 20) | 返回完整题干、要点、参考稿、原稿链接及倒序练习历史。 |
| `practice_find_codes` | 按编号找题 | `codes` (必填，每行一个编号) | 按粘贴顺序解析编号列表，分别返回可见题、已归档题与未匹配编号。 |
| `practice_import_history` | 导入记录 | `import_id?` | 不传列出历史导入；传入 `import_id` 返回该次导入的新增与前后变更明细。 |
| `practice_export` | 导出题库 | `set_ids?: string[]` | 导出指定题库（默认全部）的完整 Markdown（含参考稿、练习记录及已归档内容）。 |
| `moments_list` | 查看闪光点 | `from?`, `to?` (`YYYY-MM-DD`), `kind?` (`rough`\|`decision`\|`surprise`\|`told`\|`curious`\|`other`), `search?`, `limit?` (1–300, 默认 100), `offset?` | 按日期倒序返回私人记录和每月回想。做过的决定带着回头看的结果 `look_back`、补充 `look_back_note` 和以前的几次 `look_back_past`。没填的内容不会返回；`forgot`（想不起来）和 `absent`（这个月没遇到）都不等于“没有”。 |

### 3.2 写入工具（`destructiveHint: false`）

| 工具名 | 标题 | 关键参数 | 说明 |
| --- | --- | --- | --- |
| `practice_record` | 记录练习和点评 | `question` (必填), `rating?` (`fluent`\|`shaky`\|`unknown`), `note?` (≤20000 字) | 记录一次练习及点评；不传 `rating` 则仅记练习不评级。 |
| `practice_import` | 批量导入题目 | `set_id` (必填), `text` (必填), `preview?` (默认 `true`) | 按 Weave 导入格式批量新增或更新题目。默认先 `preview=true` 预览，确认后再 `preview=false` 执行；**快反追加例外**见下文工作流。 |
| `practice_add_question` | 添加题目 | `group_id` (必填), `prompt` (必填), `outline?`, `script?`, `code?`, `question_type?`, `reference_url?` | 向指定分类新增单题。 |
| `practice_update_question` | 修改题目 | `question` (必填), `prompt?`, `outline?`, `script?`, `code?`, `question_type?`, `reference_url?`, `group_id?`, `starred?`, `archived?`, `position?` | 修改内容、跨分类/跨题库移动（保留 `Q` 编号与历史）、加星、归档/恢复或调整排序。 |
| `practice_bulk_update` | 批量加星或存档 | `questions` (必填, 1–1000), `starred?`, `archived?` | 原子批量操作；若任一题目期间发生版本变更则整批拒绝。 |
| `practice_add_group` | 添加分类 | `set_id` (必填), `name` (必填) | 在题库下新建分类。 |
| `practice_update_group` | 修改分类 | `group_id` (必填), `name?`, `archived?`, `position?` | 重命名、归档/恢复（会连带隐藏/恢复其下题目）或调整排序。 |
| `practice_save_set` | 新建或重命名题库 | `name` (必填), `set_id?` | 不传 `set_id` 新建题库，传入则重命名。 |
| `practice_add_plan` | 添加复习计划 | `day` (`YYYY-MM-DD`, 必填), `title` (必填), `group_ids?`, `codes?` | 为指定日期创建复习计划。 |
| `practice_update_plan` | 修改复习计划 | `plan_id` (必填), `title?`, `day?`, `group_ids?`, `codes?`, `done?`, `archived?` | 更新计划内容、标记完成/未完成或归档/恢复。 |
| `practice_add_interview` | 添加面试 | `company` (必填), `day` (`YYYY-MM-DD`, 必填), `stage?`, `note?`, `codes?` | 添加面试日程及关联备考题，展示在今日安排倒计时中。 |
| `practice_update_interview` | 修改面试 | `interview_id` (必填), `company?`, `stage?`, `day?`, `note?`, `codes?`, `archived?` | 修改或归档面试日程。 |
| `practice_save_template` | 保存练习模板 | `template_id?`, `name?`, `codes?`, `archived?` | 创建自定义编号列表模板，或重命名/归档已有模板。 |
| `practice_update_attempt` | 修改练习记录 | `question` (必填), `attempt_id` (必填), `rating?`, `note?`, `hidden?` | 修改历史练习的评级/备注，或隐藏/恢复该条记录。 |
| `practice_set_goal` | 设置每日目标 | `goal` (整数 1–500, 必填) | 设置每日练习目标题数。 |
| `moments_add` | 记一条闪光点 | `text` (必填, ≤10000 字), `kind?`, `happened_on?` (默认日本时间今天), `context?`, `hard?`, `did?`, `later?`, `care?` | 用用户自己的话新增一条，页面上会标明由 AI 记录。只在用户要求时调用，用户没说的内容不要填。 |

---

## 4. 快反 / GD 免手动复制工作流

当用户向 AI 发起「面接快反」或「資料読み取り型 GD」出题请求时，标准调用顺序如下：

1. **读规则**：调用 `practice_drill_guide` 获取出题规范与导入模板。
2. **选主练习集**：调用 `practice_overview`，选择可见题数（`sets[].questions`）最多的已有练习集；若并列或无练习集则向用户确认一次。**不新建独立快反练习集**。
3. **弱项校准**：调用 `practice_list_questions(status="weak")`（必要时加 `question_type="快反"`）查看卡顿/不会的题目，复用薄弱主题与词汇。
4. **预览并自动追加导入**：
   - 在 `# 快反` 分类下生成题目（`TYPE: 快反`，省略 `ID:` 与 `CODE:` 避免误覆盖）。
   - 先调用 `practice_import(set_id, text, preview=true)`。
   - **仅当 0 错误且 `updated=0`（纯追加）时**，立即用相同文本调用 `practice_import(set_id, text, preview=false)`；若存在任何既有题更新或归档，必须先向用户确认。
5. **去重安排今日计划**：
   - 刷新 `practice_overview` 拿到 `# 快反` 的 `group_id`。
   - 先检查 `overview.plans` 中是否已有 `day === overview.study_day` 且未归档、包含该 `group_id` 或标题为 `"快反"` 的计划；**有则直接复用，避免同一天重复建计划**；没有才调用 `practice_add_plan`。
6. **汇报结果**：向用户说明新增/复用题数、所在分类与今日计划。

### 教练点评备注格式（`quick_drill_coach`）
记录用户真实作答反馈到 `practice_record.note` 时，统一采用简洁四行格式：
```text
要点：<是否抓住核心>
卡壳：<原话或卡顿处>
替换：<更自然的商务日语短句>
下次：<1条可执行的改进点>
```

---

## 5. 错误处理与审计
- 业务错误（如找不到题目、版本冲突、编号重复、参数越界）返回 `isError: true` 及可读中文提示。
- 未知工具名或非法 RPC 参数返回标准 JSON-RPC 错误码（如 `-32601`、`-32602`、`-32700`）。
- 每次 `tools/call` 均通过 `OAuthStore.audit` 记录调用客户端、工具名与成败状态；服务端不记录敏感内容或完整授权头。
