# cindy-futu (`futu-opend`)

第三方/非官方富途 OpenD（Futu OpenD）Cindy 插件源码仓库（非富途官方出品）。

## 目录结构

- `src/futu-service.js`：Futu OpenD 协议封装、标的解析与四重权限隔离核心逻辑
- `src/worker-entry.js`：Cindy `json-rpc-stdio` Worker 入口（含 stdout 保护，将 `futu-api` 日志重定向至 stderr）
- `scripts/build.js`：`esbuild` 纯 JS 打包脚本，产物输出至 `plugin/node/worker.cjs`（无任何原生 `.node` 二进制）
- `plugin/`：Cindy 插件源码目录（`ghost.json`、`main.js`、`settings.html`、`settings.js`、`locales/`、`manual/`、`assets/icon.png`）
- `tests/`：单元测试、权限隔离审计与真实 stdio worker 集成测试

## 开发与验证

```bash
npm install
npm run build
npm test
```
