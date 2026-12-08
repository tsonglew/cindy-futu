'use strict';

// CRITICAL: Redirect console.log/info/warn/debug to stderr BEFORE loading futu-api,
// because futu-api writes diagnostic logs to console.log/console.debug, which would
// corrupt Cindy's json-rpc-stdio stdout framing.
const writeStderr = (...args) => {
  try {
    process.stderr.write(`[futu-opend] ${args.map((a) => (typeof a === 'string' ? a : String(a))).join(' ')}\n`);
  } catch {
    // ignore
  }
};
console.log = writeStderr;
console.info = writeStderr;
console.warn = writeStderr;
console.debug = () => {};

const readline = require('node:readline');
const futuApi = require('futu-api');
const { createFutuService, PluginError } = require('./futu-service');

const MAX_STDOUT_LINE_BYTES = 900 * 1024; // Stay safely under Cindy's 1MB stdout line limit

const FtWebsocket = futuApi && futuApi.default ? futuApi.default : futuApi;

const service = createFutuService({
  createClient: () => new FtWebsocket(),
});

function reply(message) {
  let line = JSON.stringify(message);
  if (Buffer.byteLength(line, 'utf8') > MAX_STDOUT_LINE_BYTES) {
    line = JSON.stringify({
      jsonrpc: '2.0',
      id: message.id ?? null,
      error: {
        code: -32000,
        message: '响应数据体积超过单次传输上限，请减少查询标的、期权链范围或 K 线数量后重试。',
        data: { errorCode: 'RESPONSE_TOO_LARGE' },
      },
    });
  }
  process.stdout.write(line + '\n');
}

async function handleLine(line) {
  const trimmed = line.trim();
  if (!trimmed) return;

  let request;
  try {
    request = JSON.parse(trimmed);
  } catch {
    reply({
      jsonrpc: '2.0',
      id: null,
      error: { code: -32700, message: 'Parse error' },
    });
    return;
  }

  const id = request.id ?? null;
  const method = request.method;
  const params = request.params;
  // Secrets are injected exclusively by Cindy host in request.cindy.secrets
  const secrets = request.cindy?.secrets;

  try {
    const result = await service.handle(method, params, secrets);
    reply({ jsonrpc: '2.0', id, result });
  } catch (err) {
    if (err instanceof PluginError) {
      reply({
        jsonrpc: '2.0',
        id,
        error: {
          code: -32000,
          message: err.message,
          data: {
            errorCode: err.errorCode,
            ...(err.details ? { details: err.details } : {}),
          },
        },
      });
      return;
    }

    reply({
      jsonrpc: '2.0',
      id,
      error: {
        code: -32603,
        message: err?.message || 'Internal worker error',
        data: { errorCode: 'WORKER_ERROR' },
      },
    });
  }
}

readline.createInterface({ input: process.stdin }).on('line', (line) => {
  handleLine(line).catch((err) => {
    process.stderr.write(`[futu-opend] unhandled line error: ${err?.message || err}\n`);
  });
});

process.on('SIGTERM', () => {
  service.close();
  process.exit(0);
});
process.on('SIGINT', () => {
  service.close();
  process.exit(0);
});
