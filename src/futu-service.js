'use strict';

const crypto = require('node:crypto');

const READ_METHODS = Object.freeze([
  'futu-opend/get_acc_list',
  'futu-opend/account_funds',
  'futu-opend/positions',
  'futu-opend/quote',
  'futu-opend/candlesticks',
  'futu-opend/order_book',
  'futu-opend/watchlist',
  'futu-opend/option_chain',
  'futu-opend/today_orders',
  'futu-opend/history_orders',
  'futu-opend/max_trd_qtys',
  'futu-opend/health_check',
]);

const WRITE_METHODS = Object.freeze([
  'futu-opend/place_order',
  'futu-opend/modify_order',
  'futu-opend/cancel_order',
]);

const WRITE_METHOD_SET = new Set(WRITE_METHODS);

const QOT_MARKET = Object.freeze({
  HK: 1,
  HK_FUTURE: 2,
  US: 11,
  SH: 21,
  SZ: 22,
  SG: 31,
  JP: 41,
  AU: 51,
  MY: 61,
  CA: 71,
});

const QOT_MARKET_NAMES = Object.freeze({
  1: 'HK',
  2: 'HK_FUTURE',
  11: 'US',
  21: 'SH',
  22: 'SZ',
  31: 'SG',
  41: 'JP',
  51: 'AU',
  61: 'MY',
  71: 'CA',
});

const TRD_ENV = Object.freeze({
  SIMULATE: 0,
  REAL: 1,
});

const TRD_ENV_NAMES = Object.freeze({
  0: 'SIMULATE',
  1: 'REAL',
});

const TRD_MARKET = Object.freeze({
  HK: 1,
  US: 2,
  CN: 3,
  HKCC: 4,
  FUTURES: 5,
  SG: 6,
  CRYPTO: 7,
  AU: 8,
  JP: 15,
});

const TRD_MARKET_NAMES = Object.freeze({
  1: 'HK',
  2: 'US',
  3: 'CN',
  4: 'HKCC',
  5: 'FUTURES',
  6: 'SG',
  7: 'CRYPTO',
  8: 'AU',
  15: 'JP',
});

const TRD_SEC_MARKET = Object.freeze({
  HK: 1,
  US: 2,
  SH: 31,
  SZ: 32,
  SG: 41,
  JP: 51,
  AU: 61,
  MY: 71,
  CA: 81,
});

const TRD_SIDE = Object.freeze({
  BUY: 1,
  SELL: 2,
  SELL_SHORT: 3,
  BUY_BACK: 4,
});

const TRD_SIDE_NAMES = Object.freeze({
  1: 'BUY',
  2: 'SELL',
  3: 'SELL_SHORT',
  4: 'BUY_BACK',
});

const ORDER_TYPE = Object.freeze({
  NORMAL: 1,
  MARKET: 2,
  ABSOLUTE_LIMIT: 5,
  AUCTION: 6,
  AUCTION_LIMIT: 7,
  SPECIAL_LIMIT: 8,
  STOP: 10,
  STOP_LIMIT: 11,
});

const ORDER_TYPE_NAMES = Object.freeze({
  1: 'NORMAL',
  2: 'MARKET',
  5: 'ABSOLUTE_LIMIT',
  6: 'AUCTION',
  7: 'AUCTION_LIMIT',
  8: 'SPECIAL_LIMIT',
  10: 'STOP',
  11: 'STOP_LIMIT',
});

const TIME_IN_FORCE = Object.freeze({
  DAY: 0,
  GTC: 1,
});

const MODIFY_ORDER_OP = Object.freeze({
  NORMAL: 1,
  CANCEL: 2,
});

const ORDER_STATUS = Object.freeze({
  UNSUBMITTED: 0,
  WAITING_SUBMIT: 1,
  SUBMITTING: 2,
  SUBMIT_FAILED: 3,
  TIMEOUT: 4,
  SUBMITTED: 5,
  FILLED_PART: 10,
  FILLED_ALL: 11,
  CANCELLING_PART: 12,
  CANCELLING_ALL: 13,
  CANCELLED_PART: 14,
  CANCELLED_ALL: 15,
  FAILED: 21,
  DISABLED: 22,
  DELETED: 23,
  FILL_CANCELLED: 24,
});

const ORDER_STATUS_NAMES = Object.freeze(
  Object.fromEntries(Object.entries(ORDER_STATUS).map(([k, v]) => [v, k]))
);

const CURRENCY = Object.freeze({
  HKD: 1,
  USD: 2,
  CNH: 3,
  JPY: 4,
  SGD: 5,
  AUD: 6,
  CAD: 7,
  MYR: 8,
  NZD: 9,
});

const KL_TYPE = Object.freeze({
  '1m': 1,
  '3m': 10,
  '5m': 6,
  '10m': 12,
  '15m': 7,
  '30m': 8,
  '60m': 9,
  '120m': 13,
  '180m': 14,
  '240m': 15,
  day: 2,
  week: 3,
  month: 4,
  quarter: 11,
  year: 5,
});

const REHAB_TYPE = Object.freeze({
  none: 0,
  forward: 1,
  backward: 2,
});

const SUB_TYPE_ORDER_BOOK = 2;

const GROUP_TYPE = Object.freeze({
  CUSTOM: 1,
  SYSTEM: 2,
  ALL: 3,
});

const OPTION_TYPE = Object.freeze({
  ALL: 0,
  CALL: 1,
  PUT: 2,
});

const OPTION_COND = Object.freeze({
  ALL: 0,
  ITM: 1,
  OTM: 2,
});

const TRD_CATEGORY = Object.freeze({
  ALL: 0,
  SECURITY: 1,
  FUTURE: 2,
});

class PluginError extends Error {
  constructor(errorCode, message, details) {
    super(message);
    this.name = 'PluginError';
    this.errorCode = errorCode;
    this.details = details;
  }
}

/**
 * Recursively convert protobufjs Long objects to strings/plain JSON values.
 */
function toPlain(value) {
  if (value === null || value === undefined) return value;
  if (typeof value !== 'object') return value;
  if (typeof value.toString === 'function' && 'low' in value && 'high' in value && 'unsigned' in value) {
    return value.toString();
  }
  if (Array.isArray(value)) {
    return value.map(toPlain);
  }
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    if (typeof v === 'function') continue;
    out[k] = toPlain(v);
  }
  return out;
}

function normalizeOptions(raw) {
  const opts = raw && typeof raw === 'object' ? raw : {};
  const host = typeof opts.host === 'string' && opts.host.trim() ? opts.host.trim() : '127.0.0.1';
  const portNum = Number(opts.port);
  const port = Number.isInteger(portNum) && portNum >= 1 && portNum <= 65535 ? portNum : 33333;
  const enableSsl = Boolean(opts.enableSsl === true);
  const trdEnv = opts.trdEnv === 'REAL' ? 'REAL' : 'SIMULATE';
  const trdMarket = typeof opts.trdMarket === 'string' && TRD_MARKET[opts.trdMarket.toUpperCase()]
    ? opts.trdMarket.toUpperCase()
    : 'US';
  const accId = typeof opts.accId === 'string' && opts.accId.trim() ? opts.accId.trim() : '';
  const tradingEnabled = Boolean(opts.tradingEnabled === true);
  const allowRealTrading = Boolean(opts.allowRealTrading === true);
  return {
    host,
    port,
    enableSsl,
    trdEnv,
    trdMarket,
    accId,
    tradingEnabled,
    allowRealTrading,
  };
}

/**
 * Parse either "US.AAPL" / "HK.00700" or "AAPL.US" / "700.HK" into normalized Futu security descriptor.
 */
function parseSymbol(raw) {
  if (typeof raw !== 'string' || !raw.trim()) {
    throw new PluginError('INVALID_PARAMS', '标的代码不能为空，请使用如 US.AAPL 或 HK.00700 格式。');
  }
  const trimmed = raw.trim().toUpperCase();
  const parts = trimmed.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    throw new PluginError(
      'INVALID_PARAMS',
      `标的代码 "${raw}" 格式无效，请使用 市场.代码（如 US.AAPL、HK.00700、SH.600519）或 代码.市场（如 AAPL.US、700.HK）。`
    );
  }

  let marketCode;
  let code;
  if (QOT_MARKET[parts[0]]) {
    marketCode = parts[0];
    code = parts[1];
  } else if (QOT_MARKET[parts[1]]) {
    marketCode = parts[1];
    code = parts[0];
  } else {
    throw new PluginError(
      'INVALID_PARAMS',
      `无法识别标的 "${raw}" 中的市场代码，支持：US、HK、SH、SZ、SG、JP、AU、MY、CA。`
    );
  }

  // Pad HK numeric codes to 5 digits (e.g. 700 -> 00700)
  if (marketCode === 'HK' && /^\d{1,4}$/.test(code)) {
    code = code.padStart(5, '0');
  }

  const trdMarket =
    marketCode === 'SH' || marketCode === 'SZ'
      ? 'CN'
      : TRD_MARKET[marketCode]
        ? marketCode
        : 'US';

  return {
    market: QOT_MARKET[marketCode],
    marketCode,
    code,
    futuSymbol: `${marketCode}.${code}`,
    secMarket: TRD_SEC_MARKET[marketCode] || 0,
    trdMarket,
  };
}

function normalizeTradePasswordMd5(rawPassword) {
  if (typeof rawPassword !== 'string' || !rawPassword.trim()) {
    return '';
  }
  const trimmed = rawPassword.trim();
  if (/^[a-fA-F0-9]{32}$/.test(trimmed)) {
    return trimmed.toLowerCase();
  }
  return crypto.createHash('md5').update(trimmed, 'utf8').digest('hex');
}

function formatDateYmd(date) {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function defaultBeginDateForPeriod(period, count) {
  const now = new Date();
  let lookbackDays = 60;
  if (period === 'day') lookbackDays = Math.max(45, Math.ceil(count * 1.8));
  else if (period === 'week') lookbackDays = Math.max(180, count * 8);
  else if (period === 'month') lookbackDays = Math.max(365, count * 35);
  else if (period === 'quarter') lookbackDays = Math.max(730, count * 100);
  else if (period === 'year') lookbackDays = Math.max(1825, count * 370);
  else lookbackDays = Math.max(10, Math.ceil(count / 10) + 7);
  const start = new Date(now.getTime() - lookbackDays * 86400 * 1000);
  return formatDateYmd(start);
}

function sanitizeErrorMessage(err, secrets) {
  let msg =
    (err && typeof err === 'object' && (err.retMsg || err.message)) ||
    (typeof err === 'string' ? err : 'Futu OpenD 请求失败');
  msg = String(msg);
  if (secrets && typeof secrets === 'object') {
    for (const val of Object.values(secrets)) {
      if (typeof val === 'string' && val.length >= 4) {
        msg = msg.split(val).join('***');
        const md5 = normalizeTradePasswordMd5(val);
        if (md5) msg = msg.split(md5).join('***');
      }
    }
  }
  return msg;
}

function createFutuService({ createClient, connectTimeoutMs = 10000 } = {}) {
  let activeClient = null;
  let activeKey = '';
  let serialCounter = 1;
  const unlockedConnIds = new Set();

  function closeActiveClient() {
    if (!activeClient) return;
    try {
      if (typeof activeClient.stop === 'function') activeClient.stop();
      if (activeClient.websock && typeof activeClient.websock.close === 'function') {
        activeClient.websock.close();
      }
      if (typeof activeClient.close === 'function') activeClient.close();
    } catch {
      // Ignore close errors
    }
    activeClient = null;
    activeKey = '';
  }

  async function getClient(options, secrets) {
    const wsKey = secrets && typeof secrets.ws_key === 'string' ? secrets.ws_key.trim() : '';
    const wsKeyHash = wsKey ? crypto.createHash('sha256').update(wsKey).digest('hex').slice(0, 12) : 'none';
    const key = `${options.host}:${options.port}:${options.enableSsl ? 'wss' : 'ws'}:${wsKeyHash}`;

    const isReady =
      activeClient &&
      activeKey === key &&
      (typeof activeClient.isReady === 'function'
        ? activeClient.isReady()
        : Boolean(activeClient.websock && typeof activeClient.websock.isReadyConnect === 'function'
            ? activeClient.websock.isReadyConnect()
            : activeClient._connected));

    if (isReady) {
      return activeClient;
    }

    closeActiveClient();

    const client = createClient();
    await new Promise((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        try {
          if (typeof client.stop === 'function') client.stop();
          if (client.websock && typeof client.websock.close === 'function') client.websock.close();
          if (typeof client.close === 'function') client.close();
        } catch {
          // ignore
        }
        reject(
          new PluginError(
            'OPEND_CONNECT_FAILED',
            `连接 Futu OpenD (${options.enableSsl ? 'wss' : 'ws'}://${options.host}:${options.port}) 超时，请确认本地 Futu OpenD 已启动并开启 WebSocket 监听端口。`
          )
        );
      }, connectTimeoutMs);

      client.onlogin = (ret, msg) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (ret) {
          resolve();
        } else {
          try {
            if (typeof client.stop === 'function') client.stop();
            if (client.websock && typeof client.websock.close === 'function') client.websock.close();
          } catch {
            // ignore
          }
          reject(
            new PluginError(
              'OPEND_AUTH_FAILED',
              `Futu OpenD WebSocket 握手失败（${sanitizeErrorMessage(msg, secrets)}），请检查 OpenD 状态及可选的 WebSocket 密钥配置。`
            )
          );
        }
      };

      try {
        client.start(options.host, options.port, options.enableSsl, wsKey || null);
      } catch (err) {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          reject(
            new PluginError(
              'OPEND_CONNECT_FAILED',
              `无法初始化 Futu OpenD 连接：${sanitizeErrorMessage(err, secrets)}`
            )
          );
        }
      }
    });

    activeClient = client;
    activeKey = key;
    return client;
  }

  function nextPacketID(client) {
    const connID = typeof client.getConnID === 'function' ? client.getConnID() : 0;
    serialCounter = (serialCounter % 2147483640) + 1;
    return { connID, serialNo: serialCounter };
  }

  async function invokeSdk(client, methodName, req, secrets) {
    try {
      const resp = await client[methodName](req);
      return toPlain(resp);
    } catch (err) {
      if (err instanceof PluginError) throw err;
      const msg = sanitizeErrorMessage(err, secrets);
      if (/unlock|解锁|密码/i.test(msg)) {
        throw new PluginError('TRADE_UNLOCK_FAILED', `交易解锁失败：${msg}`);
      }
      if (/权限|quota|额度|subscribe|订阅/i.test(msg)) {
        throw new PluginError('PERMISSION_DENIED', `Futu OpenD 权限或额度受限：${msg}`);
      }
      if (/timeout|websock not ready|close|disconnect/i.test(msg)) {
        closeActiveClient();
        throw new PluginError('OPEND_DISCONNECTED', `与 Futu OpenD 通信中断或超时：${msg}`);
      }
      throw new PluginError('FUTU_API_ERROR', msg);
    }
  }

  async function resolveTradeHeader(client, params, options, { isWrite, defaultMarket } = {}, secrets) {
    // Write tools ALWAYS default to SIMULATE unless caller explicitly passes trd_env="REAL"
    const trdEnvStr = isWrite
      ? params.trd_env === 'REAL'
        ? 'REAL'
        : 'SIMULATE'
      : params.trd_env === 'REAL' || params.trd_env === 'SIMULATE'
        ? params.trd_env
        : options.trdEnv;

    const trdMarketStr =
      (typeof params.trd_market === 'string' && TRD_MARKET[params.trd_market.toUpperCase()]
        ? params.trd_market.toUpperCase()
        : null) ||
      defaultMarket ||
      options.trdMarket ||
      'US';

    const trdEnv = TRD_ENV[trdEnvStr];
    const trdMarket = TRD_MARKET[trdMarketStr];

    let accID =
      (typeof params.acc_id === 'string' && params.acc_id.trim()) ||
      (params.acc_id !== undefined && params.acc_id !== null && String(params.acc_id).trim()) ||
      options.accId;

    if (!accID) {
      const accResp = await invokeSdk(
        client,
        'GetAccList',
        { c2s: { userID: 0, trdCategory: 0, needGeneralSecAccount: true } },
        secrets
      );
      const list = accResp?.s2c?.accList || [];
      const matchingEnv = list.filter((a) => Number(a.trdEnv) === trdEnv);
      const matchingMarket = matchingEnv.find(
        (a) => Array.isArray(a.trdMarketAuthList) && a.trdMarketAuthList.map(Number).includes(trdMarket)
      );
      const picked = matchingMarket || matchingEnv[0] || list[0];
      if (!picked || !picked.accID) {
        throw new PluginError(
          'ACCOUNT_NOT_FOUND',
          `在 Futu OpenD 中未找到匹配 ${trdEnvStr} 环境的交易账户，请确认 OpenD 已登录且账号具备对应权限。`
        );
      }
      accID = String(picked.accID);
    }

    return {
      header: {
        trdEnv,
        accID,
        trdMarket,
      },
      trdEnvStr,
      trdMarketStr,
      accID,
    };
  }

  function assertWriteGuards(params, options, secrets) {
    if (options.tradingEnabled !== true) {
      throw new PluginError(
        'TRADING_DISABLED',
        '交易写操作当前处于关闭状态。如需使用下单、改单或撤单功能，请先前往 Cindy 插件设置页显式开启「启用交易写操作」（建议先用 SIMULATE 模拟盘演练）。'
      );
    }

    const trdEnvStr = params.trd_env === 'REAL' ? 'REAL' : 'SIMULATE';
    if (trdEnvStr === 'REAL') {
      if (options.allowRealTrading !== true) {
        throw new PluginError(
          'REAL_TRADING_DISABLED',
          '当前未开启实盘写权限。默认仅允许 SIMULATE 模拟盘交易；如需实盘下单/改单/撤单，请在插件设置页额外勾选「允许实盘交易（高风险）」。'
        );
      }
      const rawPwd = secrets && typeof secrets.trade_password === 'string' ? secrets.trade_password.trim() : '';
      if (!rawPwd) {
        throw new PluginError(
          'TRADE_PASSWORD_MISSING',
          '尚未配置独立的实盘交易解锁密码（trade_password）。请前往插件设置页的「交易写权限」区域配置后再试。'
        );
      }
    }
    return trdEnvStr;
  }

  async function ensureRealUnlocked(client, secrets) {
    const connKey = String(typeof client.getConnID === 'function' ? client.getConnID() : 'conn');
    if (unlockedConnIds.has(connKey)) return;
    const pwdMD5 = normalizeTradePasswordMd5(secrets && secrets.trade_password);
    if (!pwdMD5) {
      throw new PluginError('TRADE_PASSWORD_MISSING', '缺少实盘交易解锁密码（trade_password）。');
    }
    await invokeSdk(
      client,
      'UnlockTrade',
      {
        c2s: {
          unlock: true,
          pwdMD5,
        },
      },
      secrets
    );
    unlockedConnIds.add(connKey);
  }

  async function handleHealthCheck(params, options, secrets) {
    const client = await getClient(options, secrets);
    const resp = await invokeSdk(client, 'GetGlobalState', { c2s: { userID: 0 } }, secrets);
    const s2c = resp?.s2c || {};
    return {
      ok: true,
      endpoint: `${options.enableSsl ? 'wss' : 'ws'}://${options.host}:${options.port}`,
      serverVer: s2c.serverVer ?? null,
      qotLogined: Boolean(s2c.qotLogined),
      trdLogined: Boolean(s2c.trdLogined),
      localTime: s2c.localTime ?? null,
    };
  }

  async function handleGetAccList(params, options, secrets) {
    const client = await getClient(options, secrets);
    const trdCategory =
      typeof params.trd_category === 'string' && TRD_CATEGORY[params.trd_category.toUpperCase()] !== undefined
        ? TRD_CATEGORY[params.trd_category.toUpperCase()]
        : 0;
    const needGeneralSecAccount = params.need_general_sec_account !== false;
    const resp = await invokeSdk(
      client,
      'GetAccList',
      {
        c2s: {
          userID: 0,
          trdCategory,
          needGeneralSecAccount,
        },
      },
      secrets
    );
    const accList = (resp?.s2c?.accList || []).map((a) => ({
      accId: String(a.accID),
      trdEnv: TRD_ENV_NAMES[a.trdEnv] || String(a.trdEnv),
      trdMarkets: Array.isArray(a.trdMarketAuthList)
        ? a.trdMarketAuthList.map((m) => TRD_MARKET_NAMES[m] || String(m))
        : [],
      accType: a.accType ?? null,
      cardNum: a.cardNum || null,
      securityFirm: a.securityFirm ?? null,
      simAccType: a.simAccType ?? null,
      uniCardNum: a.uniCardNum || null,
    }));
    return { count: accList.length, accounts: accList };
  }

  async function handleAccountFunds(params, options, secrets) {
    const client = await getClient(options, secrets);
    const { header, trdEnvStr, trdMarketStr, accID } = await resolveTradeHeader(
      client,
      params,
      options,
      { isWrite: false },
      secrets
    );
    const c2s = {
      header,
      refreshCache: Boolean(params.refresh_cache),
    };
    if (params.currency && CURRENCY[params.currency.toUpperCase()]) {
      c2s.currency = CURRENCY[params.currency.toUpperCase()];
    }
    const resp = await invokeSdk(client, 'GetFunds', { c2s }, secrets);
    return {
      trdEnv: trdEnvStr,
      trdMarket: trdMarketStr,
      accId: accID,
      funds: resp?.s2c?.funds || {},
    };
  }

  async function handlePositions(params, options, secrets) {
    const client = await getClient(options, secrets);
    const { header, trdEnvStr, trdMarketStr, accID } = await resolveTradeHeader(
      client,
      params,
      options,
      { isWrite: false },
      secrets
    );
    const c2s = {
      header,
      refreshCache: Boolean(params.refresh_cache),
    };
    if (Array.isArray(params.symbols) && params.symbols.length > 0) {
      c2s.filterConditions = {
        codeList: params.symbols.map((s) => parseSymbol(s).code),
      };
    }
    const resp = await invokeSdk(client, 'GetPositionList', { c2s }, secrets);
    const positions = (resp?.s2c?.positionList || []).map((p) => ({
      positionId: p.positionID ? String(p.positionID) : null,
      code: p.code,
      name: p.name,
      qty: p.qty,
      canSellQty: p.canSellQty,
      price: p.price,
      costPrice: p.costPrice,
      val: p.val,
      plVal: p.plVal,
      plRatio: p.plRatio,
      secMarket: p.secMarket,
      currency: p.currency,
      tdPlVal: p.td_plVal ?? p.tdPlVal ?? null,
    }));
    return {
      trdEnv: trdEnvStr,
      trdMarket: trdMarketStr,
      accId: accID,
      count: positions.length,
      positions,
    };
  }

  async function handleQuote(params, options, secrets) {
    if (!Array.isArray(params.symbols) || params.symbols.length === 0) {
      throw new PluginError('INVALID_PARAMS', 'symbols 必填且至少包含 1 个标的代码。');
    }
    if (params.symbols.length > 400) {
      throw new PluginError('INVALID_PARAMS', '单次快照查询最多支持 400 个标的。');
    }
    const parsed = params.symbols.map(parseSymbol);
    const client = await getClient(options, secrets);
    const resp = await invokeSdk(
      client,
      'GetSecuritySnapshot',
      {
        c2s: {
          securityList: parsed.map((p) => ({ market: p.market, code: p.code })),
        },
      },
      secrets
    );
    const snapshots = (resp?.s2c?.snapshotList || []).map((snap) => {
      const b = snap.basic || {};
      const sec = b.security || {};
      const mkt = QOT_MARKET_NAMES[sec.market] || String(sec.market ?? '');
      const symbol = mkt && sec.code ? `${mkt}.${sec.code}` : sec.code || '';
      const lastPrice = b.curPrice ?? null;
      const prevClose = b.lastClosePrice ?? null;
      const changeVal =
        typeof lastPrice === 'number' && typeof prevClose === 'number' && prevClose > 0
          ? Number((lastPrice - prevClose).toFixed(4))
          : null;
      const changeRate =
        changeVal !== null && prevClose > 0
          ? Number(((changeVal / prevClose) * 100).toFixed(4))
          : null;
      return {
        symbol,
        name: b.name || '',
        type: b.type ?? null,
        updateTime: b.updateTime || '',
        lastPrice,
        prevClose,
        openPrice: b.openPrice ?? null,
        highPrice: b.highPrice ?? null,
        lowPrice: b.lowPrice ?? null,
        changeVal,
        changeRatePct: changeRate,
        volume: b.volume ?? null,
        turnover: b.turnover ?? null,
        turnoverRate: b.turnoverRate ?? null,
        amplitude: b.amplitude ?? null,
        isSuspend: Boolean(b.isSuspend),
        preMarket: b.preMarket || null,
        afterMarket: b.afterMarket || null,
        overnight: b.overnight || null,
        equityExData: snap.equityExData || null,
        optionExData: snap.optionExData || null,
      };
    });
    return { count: snapshots.length, quotes: snapshots };
  }

  async function handleCandlesticks(params, options, secrets) {
    const parsed = parseSymbol(params.symbol);
    const period = params.period || 'day';
    const klType = KL_TYPE[period];
    if (!klType) {
      throw new PluginError('INVALID_PARAMS', `不支持的 K 线周期 "${period}"。`);
    }
    const count =
      params.count !== undefined ? Math.min(1000, Math.max(1, Number(params.count) || 30)) : 30;
    const adjustType = params.adjust_type || 'forward';
    const rehabType = REHAB_TYPE[adjustType];
    if (rehabType === undefined) {
      throw new PluginError('INVALID_PARAMS', `不支持的复权方式 "${adjustType}"。`);
    }

    const endTime = params.end_time || formatDateYmd(new Date());
    const beginTime = params.begin_time || defaultBeginDateForPeriod(period, count);

    const client = await getClient(options, secrets);
    const resp = await invokeSdk(
      client,
      'RequestHistoryKL',
      {
        c2s: {
          rehabType,
          klType,
          security: { market: parsed.market, code: parsed.code },
          beginTime,
          endTime,
          maxAckKLNum: count,
          extendedTime: Boolean(params.extended_time),
        },
      },
      secrets
    );
    const klList = (resp?.s2c?.klList || []).map((k) => ({
      time: k.time,
      timestamp: k.timestamp ?? null,
      open: k.openPrice,
      high: k.highPrice,
      low: k.lowPrice,
      close: k.closePrice,
      lastClose: k.lastClosePrice ?? null,
      volume: k.volume,
      turnover: k.turnover,
      turnoverRate: k.turnoverRate ?? null,
      changeRate: k.changeRate ?? null,
    }));
    return {
      symbol: parsed.futuSymbol,
      period,
      adjustType,
      beginTime,
      endTime,
      count: klList.length,
      candlesticks: klList,
    };
  }

  async function handleOrderBook(params, options, secrets) {
    const parsed = parseSymbol(params.symbol);
    const num = params.num !== undefined ? Math.min(10, Math.max(1, Number(params.num) || 10)) : 10;
    const client = await getClient(options, secrets);
    const security = { market: parsed.market, code: parsed.code };

    // Futu OpenD requires OrderBook subscription before GetOrderBook
    await invokeSdk(
      client,
      'Sub',
      {
        c2s: {
          securityList: [security],
          subTypeList: [SUB_TYPE_ORDER_BOOK],
          isSubOrUnSub: true,
          isRegOrUnRegPush: false,
        },
      },
      secrets
    );

    const resp = await invokeSdk(
      client,
      'GetOrderBook',
      {
        c2s: {
          security,
          num,
        },
      },
      secrets
    );
    const s2c = resp?.s2c || {};
    return {
      symbol: parsed.futuSymbol,
      recvTime: s2c.svrRecvTimeBid || s2c.svrRecvTimeAsk || '',
      bids: (s2c.orderBookBidList || []).map((b) => ({
        price: b.price,
        volume: b.volume,
        orderCount: b.orederCount ?? b.orderCount ?? null,
      })),
      asks: (s2c.orderBookAskList || []).map((a) => ({
        price: a.price,
        volume: a.volume,
        orderCount: a.orederCount ?? a.orderCount ?? null,
      })),
    };
  }

  async function handleWatchlist(params, options, secrets) {
    const client = await getClient(options, secrets);
    let groupNames = [];
    if (typeof params.group_name === 'string' && params.group_name.trim()) {
      groupNames = [params.group_name.trim()];
    } else {
      const groupType =
        typeof params.group_type === 'string' && GROUP_TYPE[params.group_type.toUpperCase()]
          ? GROUP_TYPE[params.group_type.toUpperCase()]
          : GROUP_TYPE.ALL;
      const groupResp = await invokeSdk(
        client,
        'GetUserSecurityGroup',
        { c2s: { groupType } },
        secrets
      );
      groupNames = (groupResp?.s2c?.groupList || []).map((g) => g.groupName).filter(Boolean);
    }

    const groups = [];
    for (const groupName of groupNames) {
      const secResp = await invokeSdk(
        client,
        'GetUserSecurity',
        { c2s: { groupName } },
        secrets
      );
      const securities = (secResp?.s2c?.staticInfoList || []).map((item) => {
        const b = item.basic || {};
        const sec = b.security || {};
        const mkt = QOT_MARKET_NAMES[sec.market] || String(sec.market ?? '');
        return {
          symbol: mkt && sec.code ? `${mkt}.${sec.code}` : sec.code || '',
          name: b.name || '',
          lotSize: b.lotSize ?? null,
          secType: b.secType ?? null,
        };
      });
      groups.push({ groupName, count: securities.length, securities });
    }
    return { groupCount: groups.length, groups };
  }

  async function handleOptionChain(params, options, secrets) {
    const parsed = parseSymbol(params.symbol);
    const client = await getClient(options, secrets);
    const owner = { market: parsed.market, code: parsed.code };

    const expResp = await invokeSdk(
      client,
      'GetOptionExpirationDate',
      { c2s: { owner } },
      secrets
    );
    const expirationDates = (expResp?.s2c?.dateList || []).map((d) => ({
      strikeTime: d.strikeTime,
      strikeTimestamp: d.strikeTimestamp ?? null,
      optionExpiryDateDistance: d.optionExpiryDateDistance ?? null,
      cycle: d.cycle ?? null,
    }));

    if (params.only_expiration_dates === true) {
      return {
        symbol: parsed.futuSymbol,
        expirationDateCount: expirationDates.length,
        expirationDates,
      };
    }

    const beginTime = params.begin_time || (expirationDates[0] && expirationDates[0].strikeTime) || formatDateYmd(new Date());
    const endTime = params.end_time || beginTime;
    const c2s = {
      owner,
      beginTime,
      endTime,
    };
    if (params.option_type && OPTION_TYPE[params.option_type.toUpperCase()]) {
      c2s.type = OPTION_TYPE[params.option_type.toUpperCase()];
    }
    if (params.condition && OPTION_COND[params.condition.toUpperCase()]) {
      c2s.condition = OPTION_COND[params.condition.toUpperCase()];
    }

    const chainResp = await invokeSdk(client, 'GetOptionChain', { c2s }, secrets);
    const chains = (chainResp?.s2c?.optionChain || []).map((item) => ({
      strikeTime: item.strikeTime,
      options: (item.option || []).map((pair) => ({
        call: pair.call || null,
        put: pair.put || null,
      })),
    }));

    return {
      symbol: parsed.futuSymbol,
      beginTime,
      endTime,
      expirationDates,
      chains,
    };
  }

  function mapOrder(o) {
    return {
      orderId: o.orderID ? String(o.orderID) : '',
      orderIdEx: o.orderIDEx || '',
      code: o.code || '',
      name: o.name || '',
      side: TRD_SIDE_NAMES[o.trdSide] || String(o.trdSide ?? ''),
      orderType: ORDER_TYPE_NAMES[o.orderType] || String(o.orderType ?? ''),
      status: ORDER_STATUS_NAMES[o.orderStatus] || String(o.orderStatus ?? ''),
      qty: o.qty ?? null,
      price: o.price ?? null,
      fillQty: o.fillQty ?? null,
      fillAvgPrice: o.fillAvgPrice ?? null,
      createTime: o.createTime || '',
      updateTime: o.updateTime || '',
      remark: o.remark || '',
      lastErrMsg: o.lastErrMsg || '',
    };
  }

  function buildOrderFilter(params) {
    const filterConditions = {};
    if (Array.isArray(params.symbols) && params.symbols.length > 0) {
      filterConditions.codeList = params.symbols.map((s) => parseSymbol(s).code);
    }
    if (typeof params.begin_time === 'string' && params.begin_time.trim()) {
      filterConditions.beginTime = params.begin_time.trim();
    }
    if (typeof params.end_time === 'string' && params.end_time.trim()) {
      filterConditions.endTime = params.end_time.trim();
    }
    const filterStatusList = Array.isArray(params.status)
      ? params.status
          .map((s) => ORDER_STATUS[String(s).toUpperCase()])
          .filter((v) => v !== undefined)
      : undefined;

    return {
      filterConditions: Object.keys(filterConditions).length > 0 ? filterConditions : undefined,
      filterStatusList: filterStatusList && filterStatusList.length > 0 ? filterStatusList : undefined,
    };
  }

  async function handleTodayOrders(params, options, secrets) {
    const client = await getClient(options, secrets);
    const { header, trdEnvStr, trdMarketStr, accID } = await resolveTradeHeader(
      client,
      params,
      options,
      { isWrite: false },
      secrets
    );
    const { filterConditions, filterStatusList } = buildOrderFilter(params);
    const c2s = {
      header,
      refreshCache: Boolean(params.refresh_cache),
      ...(filterConditions ? { filterConditions } : {}),
      ...(filterStatusList ? { filterStatusList } : {}),
    };
    const resp = await invokeSdk(client, 'GetOrderList', { c2s }, secrets);
    const orders = (resp?.s2c?.orderList || []).map(mapOrder);
    return { trdEnv: trdEnvStr, trdMarket: trdMarketStr, accId: accID, count: orders.length, orders };
  }

  async function handleHistoryOrders(params, options, secrets) {
    const client = await getClient(options, secrets);
    const { header, trdEnvStr, trdMarketStr, accID } = await resolveTradeHeader(
      client,
      params,
      options,
      { isWrite: false },
      secrets
    );
    const { filterConditions, filterStatusList } = buildOrderFilter(params);
    const c2s = {
      header,
      ...(filterConditions ? { filterConditions } : {}),
      ...(filterStatusList ? { filterStatusList } : {}),
    };
    const resp = await invokeSdk(client, 'GetHistoryOrderList', { c2s }, secrets);
    const orders = (resp?.s2c?.orderList || []).map(mapOrder);
    return { trdEnv: trdEnvStr, trdMarket: trdMarketStr, accId: accID, count: orders.length, orders };
  }

  async function handleMaxTrdQtys(params, options, secrets) {
    const parsed = parseSymbol(params.symbol);
    const orderType = ORDER_TYPE[String(params.order_type || '').toUpperCase()];
    if (!orderType) {
      throw new PluginError('INVALID_PARAMS', `不支持的订单类型 "${params.order_type}"。`);
    }
    const price = Number(params.price);
    if (!Number.isFinite(price) || price <= 0) {
      throw new PluginError('INVALID_PARAMS', 'price 必须为正数。');
    }

    const client = await getClient(options, secrets);
    const { header, trdEnvStr, trdMarketStr, accID } = await resolveTradeHeader(
      client,
      params,
      options,
      { isWrite: false, defaultMarket: parsed.trdMarket },
      secrets
    );
    const c2s = {
      header,
      orderType,
      code: parsed.code,
      price,
      secMarket: parsed.secMarket,
      adjustPrice: Boolean(params.adjust_price),
      ...(params.order_id ? { orderID: String(params.order_id) } : {}),
    };
    const resp = await invokeSdk(client, 'GetMaxTrdQtys', { c2s }, secrets);
    return {
      trdEnv: trdEnvStr,
      trdMarket: trdMarketStr,
      accId: accID,
      symbol: parsed.futuSymbol,
      maxTrdQtys: resp?.s2c?.maxTrdQtys || {},
    };
  }

  async function handlePlaceOrder(params, options, secrets) {
    const trdEnvStr = assertWriteGuards(params, options, secrets);

    const parsed = parseSymbol(params.symbol);
    const sideStr = String(params.side || '').toUpperCase();
    const trdSide = TRD_SIDE[sideStr];
    if (!trdSide) {
      throw new PluginError('INVALID_PARAMS', `不支持的买卖方向 "${params.side}"。`);
    }
    const orderTypeStr = String(params.order_type || '').toUpperCase();
    const orderType = ORDER_TYPE[orderTypeStr];
    if (!orderType) {
      throw new PluginError('INVALID_PARAMS', `不支持的订单类型 "${params.order_type}"。`);
    }
    const qty = Number(params.qty);
    if (!Number.isFinite(qty) || qty <= 0) {
      throw new PluginError('INVALID_PARAMS', 'qty 必须为正数。');
    }

    const isMarket = orderTypeStr === 'MARKET' || orderTypeStr === 'AUCTION';
    const price = params.price !== undefined && params.price !== null ? Number(params.price) : 0;
    if (!isMarket && (!Number.isFinite(price) || price <= 0)) {
      throw new PluginError('INVALID_PARAMS', `订单类型 ${orderTypeStr} 必须提供正数 price。`);
    }

    const timeInForceStr = params.time_in_force ? String(params.time_in_force).toUpperCase() : 'DAY';
    const timeInForce = TIME_IN_FORCE[timeInForceStr];
    if (timeInForce === undefined) {
      throw new PluginError('INVALID_PARAMS', `不支持的有效期 "${params.time_in_force}"。`);
    }

    if (params.dry_run === true) {
      return {
        dryRun: true,
        trdEnv: trdEnvStr,
        trdMarket: params.trd_market || parsed.trdMarket,
        accId: params.acc_id || options.accId || '(auto)',
        preview: {
          symbol: parsed.futuSymbol,
          side: sideStr,
          orderType: orderTypeStr,
          qty,
          price: isMarket ? 0 : price,
          auxPrice: params.aux_price ?? null,
          timeInForce: timeInForceStr,
          fillOutsideRth: Boolean(params.fill_outside_rth),
          remark: params.remark ? String(params.remark).slice(0, 64) : '',
        },
        message: '演练模式校验通过，未向 Futu OpenD 发送真实委托。',
      };
    }

    const client = await getClient(options, secrets);
    const { header, trdMarketStr, accID } = await resolveTradeHeader(
      client,
      { ...params, trd_env: trdEnvStr },
      options,
      { isWrite: true, defaultMarket: parsed.trdMarket },
      secrets
    );

    if (trdEnvStr === 'REAL') {
      await ensureRealUnlocked(client, secrets);
    }

    const c2s = {
      packetID: nextPacketID(client),
      header,
      trdSide,
      orderType,
      code: parsed.code,
      qty,
      price: isMarket ? 0 : price,
      secMarket: parsed.secMarket,
      timeInForce,
      fillOutsideRTH: Boolean(params.fill_outside_rth),
      ...(params.aux_price !== undefined ? { auxPrice: Number(params.aux_price) } : {}),
      ...(params.remark ? { remark: String(params.remark).slice(0, 64) } : {}),
    };

    const resp = await invokeSdk(client, 'PlaceOrder', { c2s }, secrets);
    return {
      dryRun: false,
      trdEnv: trdEnvStr,
      trdMarket: trdMarketStr,
      accId: accID,
      orderId: resp?.s2c?.orderID ? String(resp.s2c.orderID) : '',
      orderIdEx: resp?.s2c?.orderIDEx || '',
    };
  }

  async function handleModifyOrder(params, options, secrets) {
    const trdEnvStr = assertWriteGuards(params, options, secrets);

    const orderID = typeof params.order_id === 'string' ? params.order_id.trim() : String(params.order_id || '').trim();
    if (!orderID) {
      throw new PluginError('INVALID_PARAMS', 'order_id 必填。');
    }
    const qty = Number(params.qty);
    const price = Number(params.price);
    if (!Number.isFinite(qty) || qty <= 0) {
      throw new PluginError('INVALID_PARAMS', 'qty 必须为正数。');
    }
    if (!Number.isFinite(price) || price <= 0) {
      throw new PluginError('INVALID_PARAMS', 'price 必须为正数。');
    }

    const client = await getClient(options, secrets);
    const { header, trdMarketStr, accID } = await resolveTradeHeader(
      client,
      { ...params, trd_env: trdEnvStr },
      options,
      { isWrite: true },
      secrets
    );

    if (trdEnvStr === 'REAL') {
      await ensureRealUnlocked(client, secrets);
    }

    const c2s = {
      packetID: nextPacketID(client),
      header,
      orderID,
      modifyOrderOp: MODIFY_ORDER_OP.NORMAL,
      qty,
      price,
      ...(params.aux_price !== undefined ? { auxPrice: Number(params.aux_price) } : {}),
    };
    const resp = await invokeSdk(client, 'ModifyOrder', { c2s }, secrets);
    return {
      trdEnv: trdEnvStr,
      trdMarket: trdMarketStr,
      accId: accID,
      orderId: resp?.s2c?.orderID ? String(resp.s2c.orderID) : orderID,
      orderIdEx: resp?.s2c?.orderIDEx || '',
    };
  }

  async function handleCancelOrder(params, options, secrets) {
    const trdEnvStr = assertWriteGuards(params, options, secrets);

    const orderID = typeof params.order_id === 'string' ? params.order_id.trim() : String(params.order_id || '').trim();
    if (!orderID) {
      throw new PluginError('INVALID_PARAMS', 'order_id 必填。');
    }

    const client = await getClient(options, secrets);
    const { header, trdMarketStr, accID } = await resolveTradeHeader(
      client,
      { ...params, trd_env: trdEnvStr },
      options,
      { isWrite: true },
      secrets
    );

    if (trdEnvStr === 'REAL') {
      await ensureRealUnlocked(client, secrets);
    }

    const c2s = {
      packetID: nextPacketID(client),
      header,
      orderID,
      modifyOrderOp: MODIFY_ORDER_OP.CANCEL,
    };
    const resp = await invokeSdk(client, 'ModifyOrder', { c2s }, secrets);
    return {
      trdEnv: trdEnvStr,
      trdMarket: trdMarketStr,
      accId: accID,
      orderId: resp?.s2c?.orderID ? String(resp.s2c.orderID) : orderID,
      orderIdEx: resp?.s2c?.orderIDEx || '',
      cancelled: true,
    };
  }

  async function handle(method, rawParams, secrets) {
    const params = rawParams && typeof rawParams === 'object' ? rawParams : {};
    const options = normalizeOptions(params._options);

    // Strip trade_password from any non-write method as defense-in-depth
    const scopedSecrets = WRITE_METHOD_SET.has(method)
      ? secrets || {}
      : { ws_key: secrets && secrets.ws_key ? secrets.ws_key : undefined };

    switch (method) {
      case 'futu-opend/health_check':
        return handleHealthCheck(params, options, scopedSecrets);
      case 'futu-opend/get_acc_list':
        return handleGetAccList(params, options, scopedSecrets);
      case 'futu-opend/account_funds':
        return handleAccountFunds(params, options, scopedSecrets);
      case 'futu-opend/positions':
        return handlePositions(params, options, scopedSecrets);
      case 'futu-opend/quote':
        return handleQuote(params, options, scopedSecrets);
      case 'futu-opend/candlesticks':
        return handleCandlesticks(params, options, scopedSecrets);
      case 'futu-opend/order_book':
        return handleOrderBook(params, options, scopedSecrets);
      case 'futu-opend/watchlist':
        return handleWatchlist(params, options, scopedSecrets);
      case 'futu-opend/option_chain':
        return handleOptionChain(params, options, scopedSecrets);
      case 'futu-opend/today_orders':
        return handleTodayOrders(params, options, scopedSecrets);
      case 'futu-opend/history_orders':
        return handleHistoryOrders(params, options, scopedSecrets);
      case 'futu-opend/max_trd_qtys':
        return handleMaxTrdQtys(params, options, scopedSecrets);
      case 'futu-opend/place_order':
        return handlePlaceOrder(params, options, scopedSecrets);
      case 'futu-opend/modify_order':
        return handleModifyOrder(params, options, scopedSecrets);
      case 'futu-opend/cancel_order':
        return handleCancelOrder(params, options, scopedSecrets);
      default:
        throw new PluginError('UNSUPPORTED_METHOD', `未知的 worker 方法 "${method}"。`);
    }
  }

  return {
    handle,
    close: closeActiveClient,
  };
}

module.exports = {
  READ_METHODS,
  WRITE_METHODS,
  PluginError,
  parseSymbol,
  normalizeOptions,
  normalizeTradePasswordMd5,
  toPlain,
  createFutuService,
};
