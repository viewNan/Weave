# 演示站留言（信封钉子）

访客在演示站的任意页面右键（手机上长按），就能在那个位置留下一封信。只有演示构建（`NEXT_PUBLIC_WEAVE_DEMO=true`）会显示它；正式站只多一个管理页。

## 访客看到的

- 右键后弹出信封和信纸。写好后点信纸底部的箭头，或者把信纸往下拖一小段再松手（拖得更远时不用松手，信纸会自己滑进去），信封会合上，一只鸽子停在上面等确认。点鸽子或「寄出」才会提交并马上公开；点「取出信纸」可以继续改。信纸上会提示：所有人可见，每日重置后仍会保留。
- 寄出后原位置留下一个小信封，鼠标移上去能看内容。右下角的信箱按时间列出所有信（最多 200 封），点一封会跳到它所在的页面。
- 输入框、链接、按钮、选中的文字、弹窗和 Atlas 画布上，右键仍是原来的菜单。
- 刚寄出的信可以自己删除；刷新或换页之后就不能再删，因为删除钥匙只放在页面内存里。

位置按“页面宽度的百分比＋离页面顶部的像素”保存，所以换屏幕宽度时会略有偏移。首页的信封固定在屏幕上，不跟着星球转。

## 防垃圾规则

规则在 `frontend/features/demo/guestbook.ts`，数量限制在 `guestbook-store.ts`。被拒收时只提示“这条留言无法寄出”，不说原因。

- 留言 1～300 字，署名最多 20 字；含网址或屏蔽词的拒收；有一个人看不见的陷阱栏。
- 同一访客 10 分钟最多 5 封，不能重复寄同样的内容；全站 24 小时最多 200 封。删掉的信仍然计数。
- 不保存 IP，只保存加盐哈希。盐每天 04:00 随演示数据重置一起更换，所以隔天无法对上同一个人。

留言存在 `demo_guestbook` 表里，**不会**被每日重置清掉。删除时会清空内容和署名，只留下计数用的空行。

## 站主管理

登录正式站后打开 `/console/guestbook`，可以查看和删除所有留言。能通过 Cloudflare Access 登录的人都可以操作，没有再细分权限。

正式站通过第二个 D1 绑定读取演示站的数据库。在 `wrangler.jsonc` 的 `d1_databases` 里加上（`database_id` 与 `wrangler.demo.jsonc` 相同）：

```jsonc
{ "binding": "DEMO_GUESTBOOK_DB", "database_name": "weave-demo", "database_id": "…" }
```

## 上线顺序

先建表再部署，否则每日重置会因为缺表而失败。在 `frontend/` 目录：

1. `npx wrangler d1 migrations list weave-demo --remote -c wrangler.demo.jsonc`，确认待执行的迁移符合预期。
2. `npx wrangler d1 migrations apply weave-demo --remote -c wrangler.demo.jsonc`
3. `npm run demo:deploy`
4. `npm run cf:deploy`（管理页）。正式库里的同名表用不到，迁移可以和下次一起执行。
