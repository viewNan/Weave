# Privacy policy — Weave alerts

*Last updated: 2026-12-22*

"Weave alerts" is a Google OAuth app used only by the owner of this repository for their own Weave deployment. It is not offered to other users.

- **What it does:** when a scheduled job of the owner's Weave site fails, it sends a short alert email from the owner's Gmail account to the owner's own address.
- **Google data accessed:** only the `https://www.googleapis.com/auth/gmail.send` scope. The app cannot read, search, modify or delete any email, contacts or other Google data.
- **What the emails contain:** the job name, time, error type and a truncated error message. Known secrets are redacted before sending.
- **Storage:** the OAuth refresh token is stored as an encrypted secret of the owner's Cloudflare Worker. A one-line record per job and day (job name, date, status, error type) is kept in the owner's Cloudflare D1 database to avoid duplicate alerts.
- **Sharing:** no data is sold, shared with third parties, or used for advertising or model training.
- **Revoking access:** the owner can revoke the app at any time at https://myaccount.google.com/permissions.

---

# 隐私政策 — Weave alerts

“Weave alerts” 是本仓库所有者自用的 Google OAuth 应用，只服务于所有者自己的 Weave 部署，不向其他人提供。

- **用途：** 所有者网站的定时任务失败时，从所有者的 Gmail 给所有者自己发一封提醒邮件。
- **访问的 Google 数据：** 只有 `gmail.send`（发送邮件）权限，无法读取、搜索、修改或删除任何邮件、联系人或其他 Google 数据。
- **邮件内容：** 任务名、时间、错误类型和截断后的错误信息；已知密钥在发送前会被遮盖。
- **存储：** refresh token 以加密 secret 的形式存在所有者的 Cloudflare Worker 中；为避免重复提醒，D1 数据库按“任务 + 日期”保存一行记录（任务名、日期、状态、错误类型）。
- **共享：** 不出售、不与第三方共享，也不用于广告或模型训练。
- **撤销授权：** 所有者可随时在 https://myaccount.google.com/permissions 撤销本应用的授权。
