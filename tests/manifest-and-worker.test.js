'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { READ_METHODS, WRITE_METHODS } = require('../src/futu-service');

const ROOT = path.resolve(__dirname, '..');
const PLUGIN_DIR = path.join(ROOT, 'plugin');

function listAllFiles(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...listAllFiles(full));
    } else {
      results.push(full);
    }
  }
  return results;
}

test('ghost.json v1.0.0 satisfies third-party declaration, icon, pure-JS, approval, and secretBindings isolation', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(PLUGIN_DIR, 'ghost.json'), 'utf8'));
  assert.equal(manifest.schemaVersion, 3);
  assert.equal(manifest.id, 'futu-opend');
  assert.equal(manifest.id.startsWith('cindy-'), false, 'Plugin id must not start with cindy-');
  assert.equal(manifest.name, '富途 OpenD 第三方客户端');
  assert.equal(manifest.command, 'futu');
  assert.equal(manifest.version, '1.0.0');
  assert.equal(manifest.settingsHtml, 'settings.html');
  assert.equal(manifest.icon, 'assets/icon.png');

  // Icon exists and is <= 180 KiB
  const iconPath = path.join(PLUGIN_DIR, manifest.icon);
  assert.ok(fs.existsSync(iconPath), 'Icon file must exist');
  const iconSize = fs.statSync(iconPath).size;
  assert.ok(iconSize > 1000 && iconSize <= 180 * 1024, `Icon size (${iconSize}) must be <= 180 KiB`);

  // Third-party / unofficial declaration across all user-facing docs & metadata
  assert.match(manifest.description, /第三方|非官方/);
  assert.match(manifest.whenToUse, /第三方|非官方/);
  assert.match(fs.readFileSync(path.join(PLUGIN_DIR, 'README.md'), 'utf8'), /Third-Party|Unofficial/i);
  assert.match(fs.readFileSync(path.join(PLUGIN_DIR, 'README.zh-CN.md'), 'utf8'), /第三方|非官方/);
  assert.match(fs.readFileSync(path.join(PLUGIN_DIR, 'settings.html'), 'utf8'), /第三方|非官方/);
  assert.match(fs.readFileSync(path.join(PLUGIN_DIR, 'manual', 'usage', 'MANUAL.md'), 'utf8'), /Third-Party|unofficial/i);

  const enLocale = JSON.parse(fs.readFileSync(path.join(PLUGIN_DIR, 'locales', 'en.json'), 'utf8'));
  assert.equal(enLocale.name, 'Unofficial Futu OpenD Client');
  assert.match(enLocale.description, /Third-party|unofficial/i);

  // All 14 tools present
  const toolNames = manifest.tools.map((t) => t.name).sort();
  assert.deepEqual(toolNames, [
    'account_funds',
    'cancel_order',
    'candlesticks',
    'get_acc_list',
    'history_orders',
    'max_trd_qtys',
    'modify_order',
    'option_chain',
    'order_book',
    'place_order',
    'positions',
    'quote',
    'today_orders',
    'watchlist',
  ]);

  // All 3 write tools must declare approval: "each-call"
  for (const writeToolName of ['place_order', 'modify_order', 'cancel_order']) {
    const tool = manifest.tools.find((t) => t.name === writeToolName);
    assert.equal(tool.approval, 'each-call', `${writeToolName} must require each-call approval`);
  }

  // Verify secretBindings isolation
  const bindings = new Map(manifest.node.secretBindings.map((b) => [b.key, b]));
  assert.deepEqual([...bindings.keys()], ['ws_key', 'trade_password']);

  // trade_password must ONLY be bound to write methods, NEVER to read methods
  const tradeBindingMethods = bindings.get('trade_password').methods;
  assert.deepEqual([...tradeBindingMethods].sort(), [...WRITE_METHODS].sort());
  for (const rm of READ_METHODS) {
    assert.equal(tradeBindingMethods.includes(rm), false, `trade_password must not bind read method ${rm}`);
  }

  // trade_password and ws_key must NOT be in setup.requires
  const requires = manifest.setup?.requires || [];
  const reqJson = JSON.stringify(requires);
  assert.equal(reqJson.includes('trade_password'), false, 'trade_password must not be required in setup.requires');

  // Verify locales align with manifest tools and secretBindings
  for (const localeFile of Object.values(manifest.locales)) {
    const loc = JSON.parse(fs.readFileSync(path.join(PLUGIN_DIR, localeFile), 'utf8'));
    for (const toolName of Object.keys(loc.tools || {})) {
      assert.ok(toolNames.includes(toolName), `Unknown tool in ${localeFile}: ${toolName}`);
    }
    for (const key of Object.keys(loc.node?.secretBindings || {})) {
      assert.ok(bindings.has(key), `Unknown secretBinding in ${localeFile}: ${key}`);
    }
  }

  // Pure-JS audit: zero .node native binaries under plugin/
  const allPluginFiles = listAllFiles(PLUGIN_DIR);
  const nativeFiles = allPluginFiles.filter((f) => f.endsWith('.node'));
  assert.deepEqual(nativeFiles, [], 'Plugin must be pure JS with zero .node native binaries');
});

test('settings.js stores secrets via /secrets and non-sensitive OpenD config + switches via /kv', () => {
  const settingsJs = fs.readFileSync(path.join(PLUGIN_DIR, 'settings.js'), 'utf8');
  assert.match(settingsJs, /ws_key/);
  assert.match(settingsJs, /trade_password/);
  assert.match(settingsJs, /tradingEnabled/);
  assert.match(settingsJs, /allowRealTrading/);
  assert.match(settingsJs, /fetch\('\/secrets\/'/);
  assert.doesNotMatch(settingsJs, /trade_password.*\/kv|ws_key.*\/kv/);
});

test('built pure-JS plugin/node/worker.cjs enforces guards and supports dry_run over real stdio', async () => {
  const workerPath = path.join(PLUGIN_DIR, 'node', 'worker.cjs');
  assert.ok(fs.existsSync(workerPath), 'Run npm run build before running tests');

  const child = spawn(process.execPath, [workerPath], {
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  const responses = [];
  let buffer = '';
  child.stdout.on('data', (chunk) => {
    buffer += chunk.toString('utf8');
    let idx;
    while ((idx = buffer.indexOf('\n')) !== -1) {
      const line = buffer.slice(0, idx).trim();
      buffer = buffer.slice(idx + 1);
      if (line) responses.push(JSON.parse(line));
    }
  });

  const sendAndWait = (payload) =>
    new Promise((resolve, reject) => {
      const targetCount = responses.length + 1;
      const timer = setTimeout(() => reject(new Error('Worker response timeout')), 5000);
      const check = () => {
        if (responses.length >= targetCount) {
          clearTimeout(timer);
          resolve(responses[targetCount - 1]);
        } else {
          setTimeout(check, 20);
        }
      };
      child.stdin.write((typeof payload === 'string' ? payload : JSON.stringify(payload)) + '\n');
      check();
    });

  try {
    // 1. Parse error
    const r1 = await sendAndWait('{not-json');
    assert.equal(r1.error.code, -32700);

    // 2. Write method blocked when tradingEnabled is false
    const r2 = await sendAndWait({
      jsonrpc: '2.0',
      id: 2,
      method: 'futu-opend/place_order',
      params: { symbol: 'US.AAPL', side: 'BUY', order_type: 'NORMAL', qty: 1, price: 220 },
    });
    assert.equal(r2.error.data.errorCode, 'TRADING_DISABLED');

    // 3. REAL write blocked when allowRealTrading is false
    const r3 = await sendAndWait({
      jsonrpc: '2.0',
      id: 3,
      method: 'futu-opend/place_order',
      params: {
        symbol: 'US.AAPL',
        side: 'BUY',
        order_type: 'NORMAL',
        qty: 1,
        price: 220,
        trd_env: 'REAL',
        _options: { tradingEnabled: true, allowRealTrading: false },
      },
      cindy: { secrets: { trade_password: 'test-password' } },
    });
    assert.equal(r3.error.data.errorCode, 'REAL_TRADING_DISABLED');

    // 4. REAL write blocked when trade_password is missing
    const r4 = await sendAndWait({
      jsonrpc: '2.0',
      id: 4,
      method: 'futu-opend/cancel_order',
      params: {
        order_id: '12345',
        trd_env: 'REAL',
        _options: { tradingEnabled: true, allowRealTrading: true },
      },
    });
    assert.equal(r4.error.data.errorCode, 'TRADE_PASSWORD_MISSING');

    // 5. dry_run succeeds over real stdio and defaults to SIMULATE
    const r5 = await sendAndWait({
      jsonrpc: '2.0',
      id: 5,
      method: 'futu-opend/place_order',
      params: {
        symbol: 'AAPL.US',
        side: 'BUY',
        order_type: 'NORMAL',
        qty: 10,
        price: 225.5,
        dry_run: true,
        _options: { tradingEnabled: true },
      },
    });
    assert.equal(r5.result.dryRun, true);
    assert.equal(r5.result.trdEnv, 'SIMULATE');
    assert.equal(r5.result.preview.symbol, 'US.AAPL');
  } finally {
    child.kill();
  }
});
