# 失败邮件提醒

晨报、每日食谱的定时任务异常、推送状态为 `failed`，以及 demo 数据重置失败会触发 Gmail 邮件。`partial` 和跳过推送不提醒。D1 按任务和 JST 日期去重，每个任务每天最多一次；发送失败也保留记录，当天不再尝试。没有配齐环境变量时只记录缺少的变量名。邮件中的已知密钥会被遮盖。

## 配置

1. 创建 Google Cloud 项目，启用 Gmail API。
2. 配置 OAuth consent screen，用户类型选 **External**；权限只添加 `https://www.googleapis.com/auth/gmail.send`，添加自己为 test user，然后发布为 **In production**，再获取 refresh token。**Testing 状态下 refresh token 7 天后失效，提醒会因此停止**。个人使用的未验证应用首次授权时会显示警告，确认自己的应用后继续。[Google token 有效期说明](https://developers.google.com/identity/protocols/oauth2)
3. 创建 **Web application** 类型的 OAuth client，授权重定向 URI 填 `https://developers.google.com/oauthplayground`。
4. 打开 [OAuth 2.0 Playground](https://developers.google.com/oauthplayground/)，齿轮设置勾选 **Use your own OAuth credentials**，填入自己的 client ID 和 secret。使用 offline access，仅授权上述 gmail.send scope，然后 Exchange authorization code for tokens，保存 refresh token；不要把凭据写入仓库。
5. 在 `frontend/` 执行，逐个输入对应值（收件地址填 `ALERT_EMAIL_TO`）：

   ```powershell
   npx wrangler secret put GMAIL_CLIENT_ID
   npx wrangler secret put GMAIL_CLIENT_SECRET
   npx wrangler secret put GMAIL_REFRESH_TOKEN
   npx wrangler secret put ALERT_EMAIL_TO
   ```

6. 先列出线上尚未执行的迁移，确认只有 `0025_alert_deliveries.sql`（如果列出了更早的迁移，说明线上记录与仓库不一致，先不要执行下一条）：

   ```powershell
   npx wrangler d1 migrations list PUSH_SUBSCRIPTIONS_DB --remote
   ```

   确认后应用：

   ```powershell
   npx wrangler d1 migrations apply PUSH_SUBSCRIPTIONS_DB --remote
   ```

7. 部署包含此功能的版本后，在 Console 通知设置的“失败邮件提醒”中按“发送测试邮件”。测试绕过去重，不写入每日投递记录；demo 环境禁止此接口。

撤销应用授权或修改 Google 密码可能令 token 失效。用测试按钮检查连接；失败时按显示的 `token` / `send` 步骤和 HTTP 状态排查，状态 `0` 表示网络或本地处理失败。重新授权后更新 refresh token。提醒渠道自身失效时只能记录日志，因此应定期使用测试按钮检查。
