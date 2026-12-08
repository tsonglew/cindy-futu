'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const {
  createFutuService,
  parseSymbol,
  normalizeTradePasswordMd5,
} = require('../src/futu-service');

function createMockClient(handlers = {}) {
  const calls = [];
  const client = {
    _connected: false,
    onlogin: null,
    start(host, port, ssl, key) {
      calls.push({ method: 'start', args: { host, port, ssl, key } });
      this._connected = true;
      setImmediate(() => {
        if (typeof this.onlogin === 'function') {
          this.onlogin(true, { error: 0 });
        }
      });
    },
    stop() {
      this._connected = false;
      calls.push({ method: 'stop' });
    },
    getConnID() {
      return 10001;
    },
    isReady() {
      return this._connected;
    },
  };

  const defaultMethods = {
    GetGlobalState: async () => ({
      retType: 0,
      s2c: { serverVer: 1012, qotLogined: true, trdLogined: true, localTime: 1700000000 },
    }),
    GetAccList: async () => ({
      retType: 0,
      s2c: {
        accList: [
          { accID: { low: 2001, high: 0, unsigned: true, toString: () => '2001' }, trdEnv: 0, trdMarketAuthList: [1, 2], accType: 1 },
          { accID: { low: 9001, high: 0, unsigned: true, toString: () => '9001' }, trdEnv: 1, trdMarketAuthList: [1, 2], accType: 1 },
        ],
      },
    }),
    GetFunds: async () => ({
      retType: 0,
      s2c: { funds: { totalAssets: 100000, cash: 50000, power: 200000 } },
    }),
    GetPositionList: async () => ({
      retType: 0,
      s2c: {
        positionList: [
          { positionID: 'p1', code: 'AAPL', name: 'Apple', qty: 10, canSellQty: 10, price: 230, costPrice: 200, val: 2300, plVal: 300, plRatio: 15 },
        ],
      },
    }),
    GetSecuritySnapshot: async () => ({
      retType: 0,
      s2c: {
        snapshotList: [
          {
            basic: {
              security: { market: 11, code: 'AAPL' },
              name: 'Apple Inc.',
              curPrice: 230.5,
              lastClosePrice: 225.0,
              openPrice: 226.0,
              highPrice: 231.0,
              lowPrice: 225.5,
              volume: 1000000,
              turnover: 230000000,
            },
          },
        ],
      },
    }),
    RequestHistoryKL: async () => ({
      retType: 0,
      s2c: {
        klList: [
          { time: '2026-12-08 00:00:00', openPrice: 226, highPrice: 231, lowPrice: 225, closePrice: 230.5, volume: 1000000, turnover: 230000000 },
        ],
      },
    }),
    Sub: async () => ({ retType: 0, s2c: {} }),
    GetOrderBook: async () => ({
      retType: 0,
      s2c: {
        svrRecvTimeBid: '2026-12-08 10:00:00',
        orderBookBidList: [{ price: 230.4, volume: 500, orederCount: 3 }],
        orderBookAskList: [{ price: 230.6, volume: 400, orederCount: 2 }],
      },
    }),
    GetUserSecurityGroup: async () => ({
      retType: 0,
      s2c: { groupList: [{ groupName: 'US Tech', groupType: 1 }] },
    }),
    GetUserSecurity: async () => ({
      retType: 0,
      s2c: {
        staticInfoList: [
          { basic: { security: { market: 11, code: 'AAPL' }, name: 'Apple', lotSize: 1 } },
        ],
      },
    }),
    GetOptionExpirationDate: async () => ({
      retType: 0,
      s2c: { dateList: [{ strikeTime: '2026-12-18', optionExpiryDateDistance: 10 }] },
    }),
    GetOptionChain: async () => ({
      retType: 0,
      s2c: {
        optionChain: [
          { strikeTime: '2026-12-18', option: [{ call: { basic: { security: { market: 11, code: 'AAPL261218C230000' } } }, put: null }] },
        ],
      },
    }),
    GetOrderList: async () => ({
      retType: 0,
      s2c: {
        orderList: [
          { orderID: 'ord-1', code: 'AAPL', trdSide: 1, orderType: 1, orderStatus: 5, qty: 10, price: 225 },
        ],
      },
    }),
    GetHistoryOrderList: async () => ({
      retType: 0,
      s2c: {
        orderList: [
          { orderID: 'ord-h1', code: 'AAPL', trdSide: 2, orderType: 1, orderStatus: 11, qty: 5, price: 230 },
        ],
      },
    }),
    GetMaxTrdQtys: async () => ({
      retType: 0,
      s2c: { maxTrdQtys: { maxCashBuy: 200, maxCashAndMarginBuy: 400, maxPositionSell: 10 } },
    }),
    UnlockTrade: async () => ({ retType: 0, s2c: {} }),
    PlaceOrder: async () => ({ retType: 0, s2c: { orderID: 'sim-order-123', orderIDEx: 'EX123' } }),
    ModifyOrder: async () => ({ retType: 0, s2c: { orderID: 'sim-order-123', orderIDEx: 'EX123' } }),
  };

  for (const [name, fn] of Object.entries({ ...defaultMethods, ...handlers })) {
    client[name] = async (req) => {
      calls.push({ method: name, req });
      return fn(req);
    };
  }

  return { client, calls };
}

test('parseSymbol normalizes both MARKET.CODE and CODE.MARKET formats and pads HK codes', () => {
  assert.deepEqual(parseSymbol('US.AAPL'), {
    market: 11,
    marketCode: 'US',
    code: 'AAPL',
    futuSymbol: 'US.AAPL',
    secMarket: 2,
    trdMarket: 'US',
  });
  assert.equal(parseSymbol('aapl.us').futuSymbol, 'US.AAPL');
  assert.equal(parseSymbol('700.HK').futuSymbol, 'HK.00700');
  assert.equal(parseSymbol('HK.700').code, '00700');
  assert.equal(parseSymbol('600519.SH').futuSymbol, 'SH.600519');
  assert.equal(parseSymbol('600519.SH').trdMarket, 'CN');

  assert.throws(() => parseSymbol('INVALID'), { errorCode: 'INVALID_PARAMS' });
  assert.throws(() => parseSymbol('XX.123'), { errorCode: 'INVALID_PARAMS' });
});

test('normalizeTradePasswordMd5 hashes plain text and preserves valid 32-char MD5', () => {
  const expected = crypto.createHash('md5').update('123456', 'utf8').digest('hex');
  assert.equal(normalizeTradePasswordMd5('123456'), expected);
  assert.equal(normalizeTradePasswordMd5(expected.toUpperCase()), expected);
});

test('all 11 read-only methods and health_check work via mock client', async () => {
  const { client, calls } = createMockClient();
  const service = createFutuService({ createClient: () => client });

  const hc = await service.handle('futu-opend/health_check', {});
  assert.equal(hc.ok, true);
  assert.equal(hc.serverVer, 1012);

  const accs = await service.handle('futu-opend/get_acc_list', {});
  assert.equal(accs.count, 2);
  assert.equal(accs.accounts[0].accId, '2001');
  assert.equal(accs.accounts[0].trdEnv, 'SIMULATE');

  const funds = await service.handle('futu-opend/account_funds', {});
  assert.equal(funds.trdEnv, 'SIMULATE');
  assert.equal(funds.accId, '2001');
  assert.equal(funds.funds.cash, 50000);

  const pos = await service.handle('futu-opend/positions', { symbols: ['AAPL.US'] });
  assert.equal(pos.count, 1);
  assert.equal(pos.positions[0].code, 'AAPL');

  const q = await service.handle('futu-opend/quote', { symbols: ['US.AAPL'] });
  assert.equal(q.count, 1);
  assert.equal(q.quotes[0].symbol, 'US.AAPL');
  assert.equal(q.quotes[0].changeVal, 5.5);

  const kl = await service.handle('futu-opend/candlesticks', { symbol: 'AAPL.US', period: 'day', count: 5 });
  assert.equal(kl.symbol, 'US.AAPL');
  assert.equal(kl.count, 1);

  const ob = await service.handle('futu-opend/order_book', { symbol: 'US.AAPL', num: 5 });
  assert.equal(ob.bids.length, 1);
  assert.equal(ob.bids[0].orderCount, 3);
  assert.ok(calls.some((c) => c.method === 'Sub'), 'order_book must subscribe before GetOrderBook');

  const wl = await service.handle('futu-opend/watchlist', {});
  assert.equal(wl.groupCount, 1);
  assert.equal(wl.groups[0].securities[0].symbol, 'US.AAPL');

  const expOnly = await service.handle('futu-opend/option_chain', { symbol: 'US.AAPL', only_expiration_dates: true });
  assert.equal(expOnly.expirationDateCount, 1);
  assert.equal(expOnly.chains, undefined);

  const chain = await service.handle('futu-opend/option_chain', { symbol: 'US.AAPL' });
  assert.equal(chain.chains.length, 1);

  const today = await service.handle('futu-opend/today_orders', {});
  assert.equal(today.orders[0].status, 'SUBMITTED');

  const hist = await service.handle('futu-opend/history_orders', { begin_time: '2026-12-01', end_time: '2026-12-08' });
  assert.equal(hist.orders[0].status, 'FILLED_ALL');

  const maxQty = await service.handle('futu-opend/max_trd_qtys', { symbol: 'US.AAPL', order_type: 'NORMAL', price: 225 });
  assert.equal(maxQty.maxTrdQtys.maxCashBuy, 200);
});

test('write methods enforce 4-layer isolation: TRADING_DISABLED, default SIMULATE, REAL_TRADING_DISABLED, TRADE_PASSWORD_MISSING, dry_run', async () => {
  const { client, calls } = createMockClient();
  const service = createFutuService({ createClient: () => client });

  // 1. Blocked when tradingEnabled is false
  await assert.rejects(
    () => service.handle('futu-opend/place_order', { symbol: 'US.AAPL', side: 'BUY', order_type: 'NORMAL', qty: 1, price: 220 }),
    { errorCode: 'TRADING_DISABLED' }
  );

  // 2. dry_run validates and returns preview without calling OpenD
  const dry = await service.handle('futu-opend/place_order', {
    symbol: 'AAPL.US',
    side: 'BUY',
    order_type: 'NORMAL',
    qty: 2,
    price: 220,
    dry_run: true,
    _options: { tradingEnabled: true, trdEnv: 'REAL' }, // even if read default is REAL, write defaults to SIMULATE!
  });
  assert.equal(dry.dryRun, true);
  assert.equal(dry.trdEnv, 'SIMULATE');
  assert.equal(calls.length, 0);

  // 3. SIMULATE order executes without trade_password or UnlockTrade
  const simRes = await service.handle('futu-opend/place_order', {
    symbol: 'US.AAPL',
    side: 'BUY',
    order_type: 'NORMAL',
    qty: 1,
    price: 220,
    _options: { tradingEnabled: true },
  });
  assert.equal(simRes.trdEnv, 'SIMULATE');
  assert.equal(simRes.orderId, 'sim-order-123');
  assert.equal(calls.some((c) => c.method === 'UnlockTrade'), false);

  // 4. REAL order blocked when allowRealTrading is false
  await assert.rejects(
    () =>
      service.handle(
        'futu-opend/place_order',
        {
          symbol: 'US.AAPL',
          side: 'BUY',
          order_type: 'NORMAL',
          qty: 1,
          price: 220,
          trd_env: 'REAL',
          _options: { tradingEnabled: true, allowRealTrading: false },
        },
        { trade_password: 'secret-pass' }
      ),
    { errorCode: 'REAL_TRADING_DISABLED' }
  );

  // 5. REAL order blocked when trade_password is missing
  await assert.rejects(
    () =>
      service.handle('futu-opend/cancel_order', {
        order_id: 'ord-1',
        trd_env: 'REAL',
        _options: { tradingEnabled: true, allowRealTrading: true },
      }),
    { errorCode: 'TRADE_PASSWORD_MISSING' }
  );

  // 6. REAL order unlocks trade with MD5 password and succeeds for place, modify, cancel
  const realPlace = await service.handle(
    'futu-opend/place_order',
    {
      symbol: 'US.AAPL',
      side: 'BUY',
      order_type: 'NORMAL',
      qty: 1,
      price: 220,
      trd_env: 'REAL',
      _options: { tradingEnabled: true, allowRealTrading: true },
    },
    { trade_password: 'my-secret-pwd' }
  );
  assert.equal(realPlace.trdEnv, 'REAL');
  const unlockCall = calls.find((c) => c.method === 'UnlockTrade');
  assert.ok(unlockCall, 'REAL write must call UnlockTrade');
  assert.equal(unlockCall.req.c2s.pwdMD5, normalizeTradePasswordMd5('my-secret-pwd'));

  const modRes = await service.handle(
    'futu-opend/modify_order',
    {
      order_id: 'sim-order-123',
      qty: 2,
      price: 221,
      trd_env: 'SIMULATE',
      _options: { tradingEnabled: true },
    }
  );
  assert.equal(modRes.orderId, 'sim-order-123');

  const cancelRes = await service.handle(
    'futu-opend/cancel_order',
    {
      order_id: 'sim-order-123',
      trd_env: 'SIMULATE',
      _options: { tradingEnabled: true },
    }
  );
  assert.equal(cancelRes.cancelled, true);
});

test('error messages never leak raw trade_password or its MD5 hash', async () => {
  const pwd = 'SuperSecretPassword999';
  const md5 = normalizeTradePasswordMd5(pwd);
  const { client } = createMockClient({
    UnlockTrade: async () => {
      throw { retType: -1, retMsg: `解锁失败: bad pwd ${pwd} / ${md5}` };
    },
  });
  const service = createFutuService({ createClient: () => client });

  await assert.rejects(
    () =>
      service.handle(
        'futu-opend/cancel_order',
        {
          order_id: 'ord-1',
          trd_env: 'REAL',
          _options: { tradingEnabled: true, allowRealTrading: true },
        },
        { trade_password: pwd }
      ),
    (err) => {
      assert.equal(err.errorCode, 'TRADE_UNLOCK_FAILED');
      assert.equal(err.message.includes(pwd), false, 'Error message must not leak raw password');
      assert.equal(err.message.includes(md5), false, 'Error message must not leak MD5 hash');
      return true;
    }
  );
});
