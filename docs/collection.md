# 收集（`/console/collection`）

放从别处看到的东西：项目、点子、设计案例、提示词。主要由 AI 通过 [MCP](mcp.md) 存和找，网页用来自己看和改。自己的经历和想法放「闪光点」。

## 存在哪里

| 内容 | 位置 | 绑定名 |
| --- | --- | --- |
| 文字、文件夹、标签、连线 | D1（迁移 `0030_collection.sql`、`0031_collection_tag_kinds.sql`） | `PUSH_SUBSCRIPTIONS_DB` |
| 图片原文件 | R2，不公开，只经过登录后的接口读取 | `COLLECTION_IMAGES` |
| 列表用的小图（宽 640） | 第一次用到时由 Cloudflare Images 生成，存在 R2 的原图旁边 | `COLLECTION_RESIZER` |
| 搜索索引 | Vectorize，坏了可以从 D1 重新生成 | `COLLECTION_VECTORS` |
| 把文字变成向量的模型 | Workers AI `@cf/baai/bge-m3`，1024 维 | `AI` |

D1 以外的绑定都可以没有：没有 `AI` 或 `COLLECTION_VECTORS` 时只按字搜索，没有 `COLLECTION_IMAGES` 时不能加图片，没有 `COLLECTION_RESIZER` 时列表直接用原图。

## 网页上的操作

- `⌘K`（Windows 是 `Ctrl+K`）或 `/`：在哪都能搜，边打字边出结果。
- 粘贴图片或链接、把图片拖进页面：直接打开「收一条」。链接会自动填标题、简介和封面，收过的会提示并给出那一条。
- 多选后可以移动、加标签、归档；电脑上可以把条目拖到左边的文件夹。移动和归档后 8 秒内可以撤销，加标签不能撤销。
- 地址后面加 `?edit` 会直接打开编辑窗口。AI 看得到聊天里的图但传不了文件，就给出这个链接，点开选图即可。
- 筛选的标签按画风、题材、颜色光线、时节、类型分行，还没分类的在「其他」。AI 存的时候会分好，也可以打开标签的页面自己改。
- 详情页按 `←` `→` 看同一个文件夹里的上一条、下一条。

读链接只访问公开网址，每次跳转都重新检查；网页最多读 1 MB，封面最多 5 MB，8 秒没回应就放弃。需要登录的网站读不到，要自己填。

## 搜索

- 按意思找：LangChain 把长文切段、转成向量、存进 Vectorize，再按相近程度取回。低于 0.44 的不要。
- 按字找：标题和标签的分量最重。中文和日文按两个字一组比对。
- 两份结果按名次合并。向量服务出错时只用按字找的结果。
- 保存后立即更新索引；没成功的条目会在下一次保存和每天的定时任务里补上。
- 每条最多记 3 个相近的内容（0.58 以上），网图上的虚线就是它们。

换模型或维度时要新建索引，并把 `collection_items.indexed_revision` 全部改成 `-1`。

## 上线步骤

在 `frontend/` 目录执行，正式站的数据库迁移要在部署代码之前完成。

1. 在 Cloudflare 控制台开通 R2。
2. 新建图片存储和索引：

   ```bash
   npx wrangler r2 bucket create weave-collection
   ```

   ```bash
   npx wrangler vectorize create weave-collection --dimensions=1024 --metric=cosine
   ```

3. 按 `wrangler.example.jsonc` 里的注释，在 `wrangler.jsonc` 加上四个绑定。
4. 执行迁移，再部署。

## 本地开发

`frontend/wrangler.local.jsonc`（不进 git）存在时，`npm run dev` 用它代替 `wrangler.jsonc`。复制一份 `wrangler.jsonc`，加上 `r2_buckets` 和 `images`，图片就存在本机的 `.wrangler/` 里。Vectorize 没有本地模拟，所以本地默认只按字搜索。
