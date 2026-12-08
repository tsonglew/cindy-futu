'use strict';

(function () {
  const SECRET_KEYS = ['ws_key', 'trade_password'];
  const channel = new BroadcastChannel('futu-opend');
  let pendingHealthCheckId = null;

  function $(id) {
    return document.getElementById(id);
  }

  function setStatus(elId, text, kind) {
    const el = $(elId);
    if (!el) return;
    el.textContent = text || '';
    el.className = 'status' + (kind ? ' ' + kind : '');
  }

  async function refreshSecrets() {
    try {
      const resp = await fetch('/secrets');
      if (!resp.ok) return;
      const list = await resp.json();
      const map = new Map();
      if (Array.isArray(list)) {
        for (const item of list) {
          if (item && item.key) map.set(item.key, item);
        }
      }
      for (const key of SECRET_KEYS) {
        const badge = $('status-' + key);
        const info = map.get(key);
        if (!badge) continue;
        if (info && info.saved) {
          badge.textContent = info.tail ? '已保存 (…' + info.tail + ')' : '已保存';
          badge.className = 'badge saved';
        } else {
          badge.textContent = '未配置';
          badge.className = 'badge';
        }
      }
    } catch {
      // Ignore transient fetch errors
    }
  }

  async function saveSecret(key) {
    const input = $('secret-' + key);
    const val = input ? input.value.trim() : '';
    if (!val) {
      setStatus('secret-msg', '请先输入 ' + key + ' 的值再保存。', 'err');
      return;
    }
    try {
      const resp = await fetch('/secrets/' + encodeURIComponent(key), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ value: val }),
      });
      if (!resp.ok) {
        setStatus('secret-msg', '保存 ' + key + ' 失败（HTTP ' + resp.status + '）。', 'err');
        return;
      }
      if (input) input.value = '';
      setStatus('secret-msg', key + ' 已安全保存至 Cindy 密钥存储。', 'ok');
      await refreshSecrets();
    } catch (err) {
      setStatus('secret-msg', '保存失败：' + (err && err.message ? err.message : String(err)), 'err');
    }
  }

  async function clearSecret(key) {
    try {
      const resp = await fetch('/secrets/' + encodeURIComponent(key), {
        method: 'DELETE',
      });
      if (!resp.ok) {
        setStatus('secret-msg', '清除 ' + key + ' 失败（HTTP ' + resp.status + '）。', 'err');
        return;
      }
      const input = $('secret-' + key);
      if (input) input.value = '';
      setStatus('secret-msg', key + ' 已清除。', 'ok');
      await refreshSecrets();
    } catch (err) {
      setStatus('secret-msg', '清除失败：' + (err && err.message ? err.message : String(err)), 'err');
    }
  }

  async function loadPrefs() {
    try {
      const resp = await fetch('/kv');
      if (!resp.ok) return;
      const cfg = await resp.json();
      if ($('pref-host')) $('pref-host').value = (cfg && cfg.host) || '127.0.0.1';
      if ($('pref-port')) $('pref-port').value = (cfg && cfg.port) || 33333;
      if ($('pref-enableSsl')) $('pref-enableSsl').checked = Boolean(cfg && cfg.enableSsl === true);
      if ($('pref-trdEnv')) $('pref-trdEnv').value = cfg && cfg.trdEnv === 'REAL' ? 'REAL' : 'SIMULATE';
      if ($('pref-trdMarket')) $('pref-trdMarket').value = (cfg && cfg.trdMarket) || 'US';
      if ($('pref-accId')) $('pref-accId').value = (cfg && cfg.accId) || '';
      if ($('pref-tradingEnabled')) $('pref-tradingEnabled').checked = Boolean(cfg && cfg.tradingEnabled === true);
      if ($('pref-allowRealTrading')) $('pref-allowRealTrading').checked = Boolean(cfg && cfg.allowRealTrading === true);
    } catch {
      if ($('pref-host')) $('pref-host').value = '127.0.0.1';
      if ($('pref-port')) $('pref-port').value = 33333;
    }
  }

  async function savePrefs() {
    const hostVal = ($('pref-host') && $('pref-host').value.trim()) || '127.0.0.1';
    const portNum = Number($('pref-port') && $('pref-port').value);
    if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
      setStatus('pref-msg', '端口号必须是 1–65535 之间的整数。', 'err');
      return;
    }

    const payload = {
      host: hostVal,
      port: portNum,
      enableSsl: Boolean($('pref-enableSsl') && $('pref-enableSsl').checked),
      trdEnv: $('pref-trdEnv') && $('pref-trdEnv').value === 'REAL' ? 'REAL' : 'SIMULATE',
      trdMarket: ($('pref-trdMarket') && $('pref-trdMarket').value) || 'US',
      accId: ($('pref-accId') && $('pref-accId').value.trim()) || '',
      tradingEnabled: Boolean($('pref-tradingEnabled') && $('pref-tradingEnabled').checked),
      allowRealTrading: Boolean($('pref-allowRealTrading') && $('pref-allowRealTrading').checked),
    };

    try {
      const resp = await fetch('/kv', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!resp.ok) {
        setStatus('pref-msg', '保存配置失败（HTTP ' + resp.status + '）。', 'err');
        return;
      }
      channel.postMessage({ type: 'settings-changed' });
      const tradeState = !payload.tradingEnabled
        ? '交易写开关关闭'
        : payload.allowRealTrading
          ? '交易写开关已开（含实盘）'
          : '交易写开关已开（仅模拟盘）';
      setStatus('pref-msg', '配置已保存（' + tradeState + '）。', 'ok');
    } catch (err) {
      setStatus('pref-msg', '保存配置失败：' + (err && err.message ? err.message : String(err)), 'err');
    }
  }

  function testConnection() {
    const btn = $('test-conn');
    if (btn) btn.disabled = true;
    pendingHealthCheckId = 'hc-' + Date.now();
    setStatus('pref-msg', '正在检测 Futu OpenD 只读连接…', '');
    channel.postMessage({ type: 'health-check', requestId: pendingHealthCheckId });

    const currentId = pendingHealthCheckId;
    setTimeout(function () {
      if (pendingHealthCheckId === currentId) {
        pendingHealthCheckId = null;
        if (btn) btn.disabled = false;
        setStatus('pref-msg', '连接检测超时，请确认 Futu OpenD 已启动并监听对应 WebSocket 端口。', 'err');
      }
    }, 17000);
  }

  channel.onmessage = function (event) {
    const data = event && event.data;
    if (!data || data.type !== 'health-check-result') return;
    if (pendingHealthCheckId && data.requestId !== pendingHealthCheckId) return;
    pendingHealthCheckId = null;
    const btn = $('test-conn');
    if (btn) btn.disabled = false;
    if (data.ok) {
      const r = data.result || {};
      const detail =
        'OpenD 连接成功（' +
        (r.endpoint || '') +
        (r.serverVer ? '，版本 ' + r.serverVer : '') +
        '，行情：' +
        (r.qotLogined ? '已登录' : '未登录') +
        '，交易：' +
        (r.trdLogined ? '已登录' : '未登录') +
        '）。';
      setStatus('pref-msg', detail, 'ok');
    } else {
      setStatus('pref-msg', data.message || '连接失败，请检查 OpenD 运行状态与端口配置。', 'err');
    }
  };

  for (const key of SECRET_KEYS) {
    const saveBtn = $('save-' + key);
    const clearBtn = $('clear-' + key);
    if (saveBtn) saveBtn.addEventListener('click', function () { saveSecret(key); });
    if (clearBtn) clearBtn.addEventListener('click', function () { clearSecret(key); });
  }

  if ($('save-prefs')) $('save-prefs').addEventListener('click', savePrefs);
  if ($('test-conn')) $('test-conn').addEventListener('click', testConnection);

  refreshSecrets();
  loadPrefs();
})();
