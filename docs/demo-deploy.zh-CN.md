# 企业演示版：部署说明

演示版是一个单独的网站，给企业看用。它和正式站用同一套代码，但用**新的 Worker（`weave-demo`）和新的 D1 数据库（`weave-demo`）**，不碰正式站的 Worker、数据库和密钥。

## 演示版和正式站有什么不同

- 默认日语界面，右上角仍可切换 EN / 中文 / 日本語。
- 每页顶部有「デモ環境」标识，页面标题是「Weave（デモ環境）」，不让搜索引擎收录。
- 不用登录，输入访问码进入；也可以发 `https://<演示站域名>/?code=<访问码>` 这样的链接，打开后地址栏里的访问码会自动去掉。登录状态保存 7 天，换访问码后所有人需要重新输入。
- 数据全是虚构的日语示例：面试练习 22 题（6 个分类）、练习记录、今天的练习计划、3 场虚构企业的面试、食谱和每日推荐、活动转盘。
- 每天日本时间 4:00 自动恢复成初始数据（访客改过的内容会被清掉）。第一次访问空数据库时也会自动写入，所以不需要单独执行 seed。
- 关闭的功能：推送通知、晨报、MCP 连接、实时 AI 评分（录音评测会返回一份标「サンプル」的示例结果）。导航里不显示晨报、通知和设置，直接打开这些地址会回到控制台。

## 第一次部署

在 Mac 上，进入 `frontend/` 目录执行。全部命令都带 `-c wrangler.demo.jsonc` 或用 `demo:` 脚本，**不要**用正式站的 `wrangler.jsonc`。

1. 复制配置文件（`wrangler.demo.jsonc` 已在 .gitignore 里）：

   ```sh
   cp wrangler.demo.example.jsonc wrangler.demo.jsonc
   ```

2. 新建演示数据库，把输出里的 `database_id` 填进 `wrangler.demo.jsonc`：

   ```sh
   npx wrangler d1 create weave-demo
   ```

3. 给演示数据库建表：

   ```sh
   npx wrangler d1 migrations apply weave-demo --remote -c wrangler.demo.jsonc
   ```

4. 设置访问码（至少 8 个字符；不设或太短时网站只显示“尚未配置”的页面）：

   ```sh
   npx wrangler secret put DEMO_ACCESS_CODE -c wrangler.demo.jsonc
   ```

5. 构建并部署演示版：

   ```sh
   npm run demo:deploy
   ```

   部署后地址是 `https://weave-demo.<你的账号>.workers.dev`。每天 4:00 的重置任务（cron `0 19 * * *`，UTC）随配置一起生效，不用另外设置。

6. 用无痕窗口打开网址，确认看到日语的访问码页面，输入访问码后能进入。

## 以后更新演示版

代码更新后，在 `frontend/` 执行 `npm run demo:deploy`。如果新增了 migration，先执行第 3 步的命令。

## 在本地预览

1. 在 `frontend/.dev.vars` 里加一行 `DEMO_ACCESS_CODE=随便一个8位以上的访问码`（这个文件不会提交）。
2. 给本地数据库建表：

   ```sh
   npx wrangler d1 migrations apply weave-demo --local -c wrangler.demo.jsonc
   ```

3. 启动：

   ```sh
   npm run demo:preview
   ```

## 注意

- 演示版构建会覆盖 `.open-next/` 里的构建产物。部署正式站时请用 `npm run cf:deploy`（它会重新构建正式版），**不要**在演示构建之后直接执行 `opennextjs-cloudflare deploy`。
- 安全保护：每日重置只会清空带有演示标记的数据库，或完全空的数据库。如果演示 Worker 不小心绑定了有真实数据的数据库，它会拒绝提供服务（返回 503），也不会清空任何数据。
- 演示站不需要 VAPID、Cloudflare Access、OpenAI 等密钥，请不要把正式站的密钥设置到 `weave-demo` 上。
- 想换成自己的域名时，在 Cloudflare 面板里给 `weave-demo` 加自定义域名即可，代码不用改。
