'use strict';

const esbuild = require('esbuild');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const PLUGIN_NODE_DIR = path.join(ROOT, 'plugin', 'node');

async function build() {
  fs.mkdirSync(PLUGIN_NODE_DIR, { recursive: true });

  // Clean any stale native binaries if present; this plugin is strictly pure JS
  for (const entry of fs.readdirSync(PLUGIN_NODE_DIR)) {
    if (entry.endsWith('.node')) {
      fs.unlinkSync(path.join(PLUGIN_NODE_DIR, entry));
    }
  }

  await esbuild.build({
    entryPoints: [path.join(ROOT, 'src', 'worker-entry.js')],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node20',
    outfile: path.join(PLUGIN_NODE_DIR, 'worker.cjs'),
    legalComments: 'none',
  });

  const outFile = path.join(PLUGIN_NODE_DIR, 'worker.cjs');
  const sizeKb = (fs.statSync(outFile).size / 1024).toFixed(1);
  console.log(`Built pure-JS plugin/node/worker.cjs (${sizeKb} KiB) successfully.`);
}

build().catch((err) => {
  console.error(err);
  process.exit(1);
});
