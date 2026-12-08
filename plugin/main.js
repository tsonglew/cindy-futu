'use strict';

const TOOL_TO_METHOD = Object.freeze({
  // Read-only tools
  get_acc_list: 'futu-opend/get_acc_list',
  account_funds: 'futu-opend/account_funds',
  positions: 'futu-opend/positions',
  quote: 'futu-opend/quote',
  candlesticks: 'futu-opend/candlesticks',
  order_book: 'futu-opend/order_book',
  watchlist: 'futu-opend/watchlist',
  option_chain: 'futu-opend/option_chain',
  today_orders: 'futu-opend/today_orders',
  history_orders: 'futu-opend/history_orders',
  max_trd_qtys: 'futu-opend/max_trd_qtys',
  // Permission-isolated trading write tools
  place_order: 'futu-opend/place_order',
  modify_order: 'futu-opend/modify_order',
  cancel_order: 'futu-opend/cancel_order',
});

const WRITE_TOOLS = new Set(['place_order', 'modify_order', 'cancel_order']);

const VALID_TRD_MARKETS = new Set(['US', 'HK', 'CN', 'HKCC', 'SG', 'JP', 'AU', 'FUTURES']);

const RESERVED_ERROR_CODES = new Set([
  'GHOST_NOT_FOUND',
  'GHOST_NAMESPACE_MISMATCH',
  'GHOST_ASLEEP',
  'GHOST_CRASHED',
  'TIMEOUT',
  'INTERNAL',
]);

const DEFAULT_PREFS = Object.freeze({
  host: '127.0.0.1',
  port: 33333,
  enableSsl: false,
  trdEnv: 'SIMULATE',
  trdMarket: 'US',
  accId: '',
  tradingEnabled: false,
  allowRealTrading: false,
});

let cachedPrefs = null;
const channel = new BroadcastChannel('futu-opend');

function sanitizePrefs(data) {
  const src = data && typeof data === 'object' ? data : {};
  const host = typeof src.host === 'string' && src.host.trim() ? src.host.trim() : DEFAULT_PREFS.host;
  const portNum = Number(src.port);
  const port = Number.isInteger(portNum) && portNum >= 1 && portNum <= 65535 ? portNum : DEFAULT_PREFS.port;
  const trdMarket =
    typeof src.trdMarket === 'string' && VALID_TRD_MARKETS.has(src.trdMarket.toUpperCase())
      ? src.trdMarket.toUpperCase()
      : DEFAULT_PREFS.trdMarket;
  return {
    host,
    port,
    enableSsl: Boolean(src.enableSsl === true),
    trdEnv: src.trdEnv === 'REAL' ? 'REAL' : 'SIMULATE',
    trdMarket,
    accId: typeof src.accId === 'string' ? src.accId.trim() : '',
    tradingEnabled: Boolean(src.tradingEnabled === true),
    allowRealTrading: Boolean(src.allowRealTrading === true),
  };
}

async function loadPrefs(forceReload) {
  if (cachedPrefs && !forceReload) return cachedPrefs;
  try {
    const resp = await fetch('/kv');
    if (resp.ok) {
      const data = await resp.json();
      cachedPrefs = sanitizePrefs(data);
      return cachedPrefs;
    }
  } catch {
    // Fall back to defaults if /kv is unavailable
  }
  cachedPrefs = { ...DEFAULT_PREFS };
  return cachedPrefs;
}

function normalizeErrorCode(rawCode) {
  if (typeof rawCode === 'string' && rawCode && !RESERVED_ERROR_CODES.has(rawCode)) {
    return rawCode;
  }
  return 'FUTU_CALL_FAILED';
}

function extractNodeError(response, isWriteTool) {
  const rpcError = response && response.error && typeof response.error === 'object' ? response.error : null;
  const rawCode =
    (rpcError && rpcError.data && rpcError.data.errorCode) ||
    (response && response.errorCode) ||
    'FUTU_CALL_FAILED';
  const errorCode = normalizeErrorCode(rawCode);
  const message =
    (rpcError && rpcError.message) ||
    (response && response.message) ||
    'Futu OpenD 调用失败，请检查本地 OpenD 运行状态与端口配置。';

  if (isWriteTool && (rawCode === 'PERMISSION_DENIED' || /missing secret|secret.*not/i.test(String(message)))) {
    return {
      errorCode: 'TRADE_PASSWORD_MISSING',
      message:
        '尚未配置独立的实盘交易解锁密码（trade_password）。请前往插件设置页的「交易写权限」区域配置后再试。',
    };
  }

  return { errorCode, message: String(message) };
}

channel.onmessage = async function (event) {
  const data = event && event.data;
  if (!data || typeof data !== 'object') return;

  if (data.type === 'settings-changed') {
    await loadPrefs(true);
    return;
  }

  if (data.type === 'health-check') {
    const requestId = data.requestId || '';
    try {
      const prefs = await loadPrefs(true);
      const response = await cindy.node.request({
        method: 'futu-opend/health_check',
        params: { _options: prefs },
        timeoutMs: 15000,
      });
      if (!response || !response.ok) {
        const err = extractNodeError(response, false);
        channel.postMessage({
          type: 'health-check-result',
          requestId,
          ok: false,
          errorCode: err.errorCode,
          message: err.message,
        });
        return;
      }
      channel.postMessage({
        type: 'health-check-result',
        requestId,
        ok: true,
        result: response.result,
      });
    } catch (err) {
      channel.postMessage({
        type: 'health-check-result',
        requestId,
        ok: false,
        errorCode: 'FUTU_CALL_FAILED',
        message: err && err.message ? err.message : 'OpenD 连接检测失败，请确认 Futu OpenD 已启动。',
      });
    }
  }
};

cindy.onHostMessage(async function (msg) {
  if (!msg || msg.type !== 'tool-call') return;

  const method = TOOL_TO_METHOD[msg.tool];
  if (!method) {
    await cindy.send({
      type: 'tool-result',
      callId: msg.callId,
      ok: false,
      errorCode: 'UNSUPPORTED_TOOL',
      message: `未知或不支持的工具 "${msg.tool}"。`,
    });
    return;
  }

  const isWriteTool = WRITE_TOOLS.has(msg.tool);

  try {
    // Always reload prefs for write tools so toggling switches takes effect immediately
    const prefs = await loadPrefs(isWriteTool);
    const args = msg.args && typeof msg.args === 'object' ? msg.args : {};

    if (isWriteTool) {
      if (prefs.tradingEnabled !== true) {
        await cindy.send({
          type: 'tool-result',
          callId: msg.callId,
          ok: false,
          errorCode: 'TRADING_DISABLED',
          message:
            '交易写操作当前处于关闭状态。如需下单、改单或撤单，请前往插件设置页显式开启「启用交易写操作」（默认仅限 SIMULATE 模拟盘）。',
        });
        return;
      }

      if (args.trd_env === 'REAL' && prefs.allowRealTrading !== true) {
        await cindy.send({
          type: 'tool-result',
          callId: msg.callId,
          ok: false,
          errorCode: 'REAL_TRADING_DISABLED',
          message:
            '当前未开启实盘写权限。如需执行实盘（REAL）下单、改单或撤单，请在插件设置页额外勾选「允许实盘交易（高风险）」并配置独立交易解锁密码。',
        });
        return;
      }
    }

    const response = await cindy.node.request({
      method,
      callId: msg.callId,
      cancelWithCall: true,
      params: { ...args, _options: prefs },
      timeoutMs: 30000,
    });

    if (!response || !response.ok) {
      const err = extractNodeError(response, isWriteTool);
      await cindy.send({
        type: 'tool-result',
        callId: msg.callId,
        ok: false,
        errorCode: err.errorCode,
        message: err.message,
      });
      return;
    }

    await cindy.send({
      type: 'tool-result',
      callId: msg.callId,
      ok: true,
      result: response.result,
    });
  } catch (err) {
    await cindy.send({
      type: 'tool-result',
      callId: msg.callId,
      ok: false,
      errorCode: 'FUTU_CALL_FAILED',
      message: err && err.message ? err.message : 'Futu OpenD 调用异常，请稍后重试。',
    });
  }
});
