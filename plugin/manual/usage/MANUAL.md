# Unofficial Futu OpenD Client — Usage Manual

> **Third-Party Disclaimer:** This plugin (`futu-opend`) is an unofficial third-party client that connects to Futu OpenAPI via the user's own local or LAN **Futu OpenD** gateway. It is not produced by or affiliated with Futu.

## 1. Four-Layer Read/Write Permission Isolation
1. **Method-level secret isolation (`node.secretBindings`)**:
   - `ws_key` (optional) is used only for the OpenD WebSocket handshake.
   - `trade_password` (optional) is bound **exclusively** to `place_order`, `modify_order`, and `cancel_order` for live `UnlockTrade`, and is **never** injected into any read-only method.
2. **Master trading switch (default OFF)**:
   - `tradingEnabled` defaults to `false`. Both `main.js` and the worker reject any write tool with `TRADING_DISABLED` until the user explicitly turns it on in plugin settings.
3. **Default `SIMULATE` + explicit `REAL` gate**:
   - All 3 write tools default to `trd_env: "SIMULATE"` even if the read-only default environment is `REAL`.
   - Live trading (`trd_env: "REAL"`) requires BOTH explicit `trd_env: "REAL"`, `allowRealTrading: true` in plugin settings (otherwise `REAL_TRADING_DISABLED`), and `trade_password` configured (otherwise `TRADE_PASSWORD_MISSING`).
4. **Per-call approval & confirmation discipline**:
   - `place_order`, `modify_order`, and `cancel_order` declare `"approval": "each-call"`.
   - Before invoking any write tool, always restate the trading environment (`SIMULATE` vs `REAL`), symbol, side, quantity, price, and order type (or order ID) and obtain explicit user confirmation. Prefer `max_trd_qtys` or `place_order(dry_run: true)` first when rehearsing.

## 2. Symbol Format
Both Futu native format (`MARKET.CODE`) and reverse format (`CODE.MARKET`) are accepted:
- US stocks: `US.AAPL`, `AAPL.US`, `US.NVDA`
- US options: `US.TSLA270917C310000`
- HK stocks: `HK.00700`, `700.HK` (short numeric HK codes are auto-padded to 5 digits)
- China A-shares: `SH.600519`, `SZ.000001`, `600519.SH`
- SG / JP / AU: `SG.D05`, `JP.7203`

## 3. Common Error Codes
- `OPEND_CONNECT_FAILED`: Cannot connect to local/LAN Futu OpenD WebSocket endpoint (default `ws://127.0.0.1:33333`). Ask the user to verify Futu OpenD is running and WebSocket is enabled.
- `OPEND_AUTH_FAILED`: OpenD WebSocket handshake failed; check optional `ws_key` in settings.
- `TRADING_DISABLED`: Master trading switch is OFF (default).
- `REAL_TRADING_DISABLED`: User requested `trd_env: "REAL"`, but "Allow Real Trading" is OFF in settings.
- `TRADE_PASSWORD_MISSING`: Live write operation requested, but `trade_password` is not configured in settings.
- `TRADE_UNLOCK_FAILED`: OpenD rejected `UnlockTrade` (incorrect trade password).
- `PERMISSION_DENIED`: Account lacks required quote package or OpenD subscription quota.
