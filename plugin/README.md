# Unofficial Futu OpenD Client (`futu-opend`)

> **Third-Party / Unofficial Disclaimer:** This plugin is an independent, unofficial third-party Cindy plugin that connects to Futu OpenAPI through your locally or LAN-hosted **Futu OpenD** gateway (`ws://127.0.0.1:33333` by default). It is **not** affiliated with, endorsed by, or produced by Futu Holdings Limited.

## Highlights

- **Pure JavaScript & Cross-Platform**: Built on the official Node.js `futu-api` WebSocket SDK and bundled with `esbuild` into a single pure-JS worker (`plugin/node/worker.cjs`) with **zero native `.node` binaries** — works out of the box on macOS, Windows, and Linux.
- **Read-Only by Default (11 Read Tools)**:
  - `get_acc_list` — Trading accounts (simulated & real)
  - `account_funds` — Account cash, total assets, buying power, and currency breakdown
  - `positions` — Stock and option holdings with P&L
  - `quote` — Batch real-time market snapshots (stocks, ETFs, options, pre/post/overnight)
  - `candlesticks` — Historical/latest K-lines (1m–year, forward/backward/none adjustment)
  - `order_book` — Real-time bid/ask order book depth (auto-subscribes on demand)
  - `watchlist` — Watchlist groups and securities
  - `option_chain` — Option expiration dates and option chain contracts
  - `today_orders` / `history_orders` — Today's and historical orders
  - `max_trd_qtys` — Maximum buyable/sellable quantity estimation
- **Four-Layer Trading Write Isolation (3 Write Tools: `place_order`, `modify_order`, `cancel_order`)**:
  1. **Method-level secret isolation**: `trade_password` (optional) is bound **only** to `place_order`, `modify_order`, and `cancel_order` in `node.secretBindings`, and is never injected into any read-only method.
  2. **Explicit master trading switch (OFF by default)**: `tradingEnabled` defaults to `false` and is checked in both `main.js` and the Node worker (`TRADING_DISABLED`).
  3. **Default `SIMULATE` + explicit `REAL` gate**: Write tools always default to paper trading (`SIMULATE`). Live trading requires explicit `trd_env: "REAL"`, checking **Allow Real Trading** in settings (`allowRealTrading: true`), and configuring `trade_password`.
  4. **Per-call host approval + `dry_run`**: All 3 write tools declare `"approval": "each-call"`, and `place_order` supports `dry_run: true` for safe rehearsal.

## Quick Setup

1. Install and launch **Futu OpenD** on your computer (or LAN server) and enable its WebSocket port (default `127.0.0.1:33333`).
2. Open this plugin's **Settings** page in Cindy to adjust `host`, `port`, `enableSsl`, default `trdEnv` (`SIMULATE`), default `trdMarket` (`US`), optional `accId`, and optional `ws_key`.
3. Click **Test OpenD Read-Only Connection** to verify connectivity.
4. *(Optional)* Only if you want to place/modify/cancel orders, enable the trading switch in the isolated **Trading Write Permissions** section.
