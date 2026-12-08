# 富途 OpenD 第三方客户端（`futu-opend`）

> **第三方/非官方声明**：本插件为独立第三方开发的非官方 Cindy 客户端，通过用户本地或局域网运行的 **Futu OpenD** 网关（默认 `ws://127.0.0.1:33333`）接入富途 OpenAPI，**非富途官方出品**，亦与富途无隶属或官方合作关系。所有连接均直连用户自建 OpenD 网关，不经过任何第三方中转服务器。

## 核心特性

- **纯 JS 跨平台，无原生二进制**：基于 Node.js `futu-api` WebSocket SDK，使用 `esbuild` 打包为单一纯 JS 工作进程（`plugin/node/worker.cjs`），不包含任何平台相关的 `.node` 原生二进制文件，天然跨 macOS / Windows / Linux 运行。
- **默认只读（11 个只读工具）**：
  - `get_acc_list`：查询交易账户列表（模拟盘 / 实盘及支持市场）
  - `account_funds`：查询账户资金（总资产、现金、购买力、市值与分币种明细）
  - `positions`：查询股票与期权持仓及盈亏
  - `quote`：批量查询实时/最新行情快照（含美股盘前/盘后/夜盘及期权希腊字母/IV）
  - `candlesticks`：查询历史/最新 K 线（支持 1m–year 周期与前/后/不复权）
  - `order_book`：查询盘口摆盘（内部自动按需订阅摆盘）
  - `watchlist`：查询自选股分组与标的列表
  - `option_chain`：查询期权到期日列表与期权链合约
  - `today_orders` / `history_orders`：查询当日订单与历史订单
  - `max_trd_qtys`：试算最大可买/可卖数量
- **四重读写权限隔离（3 个写工具：`place_order` / `modify_order` / `cancel_order`）**：
  1. **方法级密钥隔离**：可选的 `trade_password` 仅绑定到 3 个写方法，绝不注入任何只读方法；日志与报错自动脱敏，不泄露密码原文或 MD5。
  2. **显式交易总开关（默认关闭）**：`tradingEnabled` 默认为 `false`，在 `main.js` 与 worker 双重校验，未开启直接返回 `TRADING_DISABLED`。
  3. **默认模拟盘 + 实盘二次开关**：写操作默认强制走 `SIMULATE` 模拟盘；实盘交易须同时满足显式传 `trd_env: "REAL"`、设置页勾选「允许实盘交易」并配置独立交易解锁密码。
  4. **宿主逐次审批 + `dry_run` 演练**：3 个写工具均声明 `"approval": "each-call"`，且 `place_order` 支持 `dry_run: true` 参数演练校验。

## 快速开始

1. 在本机或局域网启动 **Futu OpenD** 并开启 WebSocket 服务（默认 `127.0.0.1:33333`）。
2. 在 Cindy 插件设置页确认 `host`、`port`、可选 `ws_key` 以及默认环境（`SIMULATE`）与默认市场（`US`）。
3. 点击「测试 OpenD 只读连接」确认连通。
4. （可选）如需下单/改单/撤单，请在设置页独立的「交易写权限（默认关闭・独立隔离）」区域按需开启。
