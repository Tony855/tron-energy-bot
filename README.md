# TRON Energy Bot

**当前应用版本：3.5.1**（`VERSION` 与 `package.json.version` 一致）。

## Docker Compose 部署

项目同时支持 Docker Compose 与现有 systemd 部署。Docker 全新部署、配置和运维步骤见 [docs/DOCKER-DEPLOYMENT.md](docs/DOCKER-DEPLOYMENT.md)。

快速启动：

```bash
cp .env.example .env
# 编辑 .env，设置 Telegram、数据库、JWT、管理员和 TRON Webhook 密钥
docker compose config
docker compose build --pull
docker compose up -d
docker compose ps
docker compose logs -f app
```

Compose 部署使用 MariaDB 持久化卷、一次性 V4 migration 服务和非 root 应用容器。当前主进程会在容器内监督 durable worker，因此默认只运行一个 app 副本；不要通过增加 app replicas 来扩容。Docker 部署不能替代加密备份，也不会自动启用真实能量供应商履约。

## 当前安装与升级指引

### 全新安装

适用于 Debian/Ubuntu + systemd 的新主机。在当前版本源码根目录执行：

```bash
sudo bash install.sh
```

`install.sh` 是全新安装入口。若目标主机已有应用目录、环境文件或 systemd 服务，不要用它覆盖现有部署。

### 已有部署升级

当前仓库保留的现有部署升级入口为 `upgrade-v3.5.sh`。它会先创建并验证 age 加密备份，在暂存目录安装依赖、运行检查和测试，再依次执行 V3.1、V3.3 与 V4 数据库迁移，之后才切换应用目录。

**重要：脚本文件名不代表它已验证支持所有 V3.5.1 或更早版本。** 脚本没有强制校验已安装应用的源版本白名单。仓库 CI 已验证重建的旧版数据库结构可重复执行 V3.1 → V3.3 → V4 迁移，并保留测试数据；这不等同于对任意历史生产数据库快照的兼容性认证。

**V4 迁移后的失败处理：** 当前升级脚本不会在新版本启动或健康检查失败时自动恢复并启动迁移前的旧版应用。V4 migration 已扩展数据库状态与新增 durable queue 表，旧版应用没有 V4 启动门禁，且旧版能量 Worker 不具备安全的账务幂等性；因此失败时会停止服务、保留当前候选代码和旧版本目录，等待人工检查。旧版本目录仅供取证/人工评估，未经针对 V4 schema 的兼容验证，不得直接切回运行。数据库 schema 不会因应用目录切换失败而自动降级。

在现有服务器上执行前，必须先确认实际部署版本、数据库结构、应用路径、服务用户、环境配置、加密备份可恢复性，并在脱敏数据库副本上完成迁移演练。若无法确认源版本或数据库状态，先停止升级，不要猜测脚本适用范围。生产数据库迁移状态不能从仓库 CI 推断。

### 当前验证基线与运行边界

- Node.js：`>=24 <27`；CI 覆盖 Node.js 24 和 26。
- 数据库 CI：MariaDB 11.4 和 11.8；这不代表生产数据库版本已完成升级认证。
- V4 指 durable event/queue 架构与数据库迁移，不是应用产品版本 4.0；当前产品版本仍为 3.5.1。
- 当前没有接入真实能量供应商，能量履约保持关闭；自动充值入账默认关闭。
- CI 通过不等于生产升级验收，也不代表任何生产主机已执行 V4 migration。

以下各版本章节保留为历史功能和历史升级记录。**其中旧版本升级命令不应被视为当前版本的通用升级路径**；当前安装/升级边界以本节及 `docs/CURRENT-RELEASE-STATUS.md` 为准。

## 功能范围

- Telegram 用户机器人与 Web 管理后台
- MySQL、RBAC 管理员权限、共享登录限流与会话撤销
- TRON 充值核验、提现核验、财务账本和异常审计
- age 加密备份、可选 rclone 异地复制、备份验证与恢复演练
- systemd 每日备份 timer 与每 5 分钟运维监控 timer
- 暂存发布验证与 V4 migration 后 fail-closed 激活

## 历史版本升级说明（仅供查阅）

本 README 后续 V2.x / V3.x 小节记录历史功能与历史发布背景，不再提供可直接执行的历史升级命令。旧命令可能引用已经移除或不再受支持的脚本，也可能描述与当前 V4 durable queue schema 不兼容的应用回滚行为。请勿按历史章节中的命令升级当前部署。

当前唯一推荐的已有部署升级入口是项目根目录中的：

```bash
sudo bash upgrade-v3.5.sh
```

`upgrade-v3.4.sh` 仅作为旧入口兼容 wrapper 转发到 `upgrade-v3.5.sh`。执行前必须确认源应用版本、数据库结构、配置和备份可恢复性，并先在脱敏数据库副本上完成迁移演练。升级脚本没有对任意历史版本提供兼容性承诺；不确定源版本或 schema 时应停止，不要尝试跳过迁移或手工拼接旧升级脚本。

V4 migration 开始后，失败处理为 fail-closed：停止服务并保留候选代码和旧版本目录，不自动启动迁移前应用，也不执行 schema downgrade。只有经过 V4 schema 兼容性验证的应用版本才可用于人工应用回退。数据库恢复属于单独的灾难恢复流程，必须先隔离恢复和校验，不能覆盖唯一生产数据库。

`docs/CURRENT-RELEASE-STATUS.md` 是当前版本与升级边界的状态记录；`docs/staging-production-acceptance-runbook.md` 和 `docs/PRODUCTION-READINESS-RUNBOOK.md` 是环境验收门禁。仓库 CI 通过不等于真实历史数据库迁移或生产恢复已验收。

## 运维监控

```bash
sudo /opt/tron-energy-bot/scripts/ops-monitor.sh
sudo systemctl status tron-energy-ops-monitor.timer
sudo journalctl -u tron-energy-ops-monitor.service -n 100 --no-pager
```

可在 `/etc/tron-energy-bot.env` 中设置 `BACKUP_MAX_AGE_HOURS=30`、`DISK_WARN_PERCENT=85`、`HEALTH_URL=http://127.0.0.1:3080/health` 与 `OPS_MONITOR_STATE_FILE=/var/lib/tron-energy-bot/ops-monitor-state`。环境文件必须由 root 管理且不可被组或其他用户写入。

## 测试与边界

```bash
npm run check
npm test
```

自动化测试不能替代真实服务器、数据库和链上验收。当前版本未集成真实能量供应商 API，不执行自动私钥签名或自动链上付款；`AUTO_CREDIT_CONFIRMED` 应保持关闭，除非已完成独立审计与真实环境验证。主机完全宕机时，本机监控无法告警。加密备份私钥须离线保管；丢失私钥可能导致备份无法恢复。


## V3.1：Telegram 与地址监听完善

- 监听器同时扫描已确认的 TRX 原生 `TransferContract` 与配置的 USDT-TRC20 合约。
- 每个钱包保存独立的扫描起点及 TRX/TRC20 分页游标；达到每轮页数上限时保留游标，下一轮继续补扫，避免大地址历史交易只重复第一页。
- 默认首次回补最近 24 小时；扫描完成后使用 5 分钟重叠窗口并按交易/事件幂等去重。可通过 `TRON_INITIAL_BACKFILL_HOURS`、`TRON_SCAN_PAGE_SIZE`、`TRON_SCAN_MAX_PAGES`、`TRON_SCAN_OVERLAP_MS` 调整。
- Telegram 新增 `/status`、`/transactions`、`/removewallet`；管理员可使用 `/pendingrecharges`、`/verifyrecharge ID`、`/approverecharge ID`、`/rejectrecharge ID 原因`。管理员命令仅对 `ADMIN_TELEGRAM_IDS` 中的 Telegram 数字 ID 开放。
- 链上充值必须先通过指定 USDT 合约、目标充值地址、精确金额和已确认 Transfer 事件核验，才允许管理员入账；默认不自动入账。

历史升级命令已归档：V3.1 的旧升级脚本和步骤不适用于当前版本。当前升级入口请参阅本文顶部的“历史版本升级说明”。

## V3.2 — event-only + Socket.IO (IMPORTANT)

This mode **does not poll TronGrid**. TronGrid's public HTTPS API is NOT a WebSocket event feed. You must contract with an independent TRON mainnet push/webhook provider; without one the monitor remains idle and deposits cannot be automatically detected. Configure `TRON_EVENT_WEBHOOK_SECRET` (random 32+ bytes), `TRON_USDT_CONTRACT` and set `TRON_EVENT_ONLY=true`.

Provider POST `/api/events/tron`, JSON `{"network":"mainnet","txHash":"64-character lowercase transaction hash"}`; header `x-tron-signature: sha256=<HMAC-SHA256(raw body, secret)>`. Payload is treated as a *hint*: each transaction is reverified through TronGrid's confirmed TRC20 event API before any persistence. Telegram notifications use the existing notifier; admin browser can connect to `/socket.io` with `auth:{token:<admin JWT>}` and listen for `tron:transfer` and `monitor:status`. No automatic credit from events in this mode.

Limitations: V3.2 event-only webhook supports **confirmed USDT-TRC20** transaction hints; TRX transfer ingestion, provider-specific push adapters, provider delivery guarantees, missed-event replay, and browser dashboard wiring are **not** implemented. Socket.IO does not create a TRON blockchain subscription. An authenticated, trusted event provider is mandatory. Nginx must proxy websocket upgrades on `/socket.io`.

## V3.3 — customer data isolation

- Every Telegram customer is identified by `users.id` (linked uniquely to Telegram ID). Wallets, transaction history, recharge orders, withdrawals, energy orders, ledger entries, and referral statistics are queried under that owner.
- Wallet address uniqueness is now `(user_id,address)`, so two customers can independently monitor the same public address without sharing wallet rows, transaction rows, labels, scan state, or notification settings. Dedicated deposit addresses remain globally unique and allocated to one customer at a time.
- A composite database foreign key prevents a recharge order from referencing another customer's wallet. Migration stops if it finds existing recharge/wallet ownership mismatches; it will not guess which customer should own the record.
- Each detected event is saved against the matching customer's wallet row. Telegram transfer notifications are sent to that wallet owner's Telegram account; Socket.IO events remain on the authenticated admin channel, not a shared customer room.
- No customer-facing web login/session is provided in this release; customer interaction remains through Telegram. The web console is an admin console and can view multiple customers according to the administrator's role.

Historical upgrade command archived: do not run the old V3.3 upgrade flow against a current installation. Use only the current existing-install entrypoint described at the top of this README, after verifying the actual source schema and completing an isolated migration rehearsal.

## V3.4 — Telegram 顾客交互体验

- Reworked the customer home menu into compact inline-button navigation for wallets, energy service, balance, deposit, withdrawal, transactions, monitoring status, daily report, referrals, and help.
- Added wallet sub-menu actions for add/list/disable/resources. Guided text-input states are keyed by Telegram user ID and can be cancelled.
- Deposit and withdrawal buttons now execute their own guarded flow rather than sending slash-command text as a bot message. Customer-facing lists and mutations are scoped by the authenticated Telegram user.
- Registered Telegram command suggestions with Bot API at startup.
- The energy menu explicitly states that no real supplier is connected; it never claims a rental succeeded. Deposit remains chain-verification + manual-review gated.


## V3.5：一键安装脚本加固

全新安装（Debian/Ubuntu + systemd）请在项目根目录执行：

```bash
sudo bash install.sh
```

安装脚本会检查操作系统、systemd、项目目录和配置冲突；安装 Node.js 24+（新装默认 Node.js 26 LTS）、MySQL、Nginx、age 与 rsync；收集 Telegram Token、网页管理员密码、MySQL 密码、管理员 Telegram 数字 ID、域名、TRONGrid Key 和事件 Webhook 密钥；安装生产依赖并运行 `npm run check` 与 `npm test`；初始化数据库并验证应用账号通过 TCP 连接；生成 JWT 密钥、bcrypt 管理员密码哈希、root-only 环境文件和 age 加密备份身份；配置 systemd、备份/运维 timer，并等待健康接口成功。

安全和运行说明：

- `install.sh` 是全新安装脚本。如果 `/opt/tron-energy-bot` 已有内容、`/etc/tron-energy-bot.env` 或 systemd 服务已存在，脚本会拒绝覆盖；已有部署请先确认实际源版本和数据库状态，再使用当前唯一推荐入口 `upgrade-v3.5.sh`；不要运行历史版本章节中的旧升级命令。
- MySQL 应用账号使用 `'tronbot'@'127.0.0.1'`，与 `DB_HOST=127.0.0.1` 保持一致，并在启动服务前进行连接验证。
- 默认 `TRON_EVENT_ONLY=true`、`AUTO_CREDIT_CONFIRMED=false`。TronGrid 公共 HTTPS API 不会主动推送事件，必须配置第三方 TRON 主网事件 Webhook 服务；脚本不会伪造实时链上监听。
- 如果填写域名，脚本只配置 Nginx HTTP 反向代理（包括 WebSocket Upgrade）。DNS 指向本机后，仍需按提示单独安装 Certbot 并签发 HTTPS 证书。
- 安装脚本会在 `/etc/tron-energy-bot.env` 生成随机 Webhook HMAC 密钥。该文件权限为 0600，仅 root 可读；需由管理员安全地将密钥配置到第三方事件服务。
- 脚本在结束前检查 `http://127.0.0.1:3080/health`。如果失败，会输出服务日志并以失败退出，不会报告安装成功。
- 一键安装仍需要真实服务器网络、APT 仓库和 npm registry 可用；本地自动化测试不能替代真实 Debian/Ubuntu 安装演练。
