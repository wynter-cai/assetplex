# 任务：add-vault-root-setting

| ID | 任务 | 验证方式 |
|----|------|----------|
| T1 | `src/utils/paths.ts` 增加指针文件解析、智能默认根目录、来源描述、缓存重置；`getHubRoot()` 走新优先级 | `tests/unit/utils/paths.test.ts` 新增场景全绿 |
| T2 | 新增 `src/core/vault-root.ts`：`getVaultRootInfo()`、`changeVaultRoot({path,migrate})`、路径校验（相对路径/子父目录/非空目录/已有资产库接管） | 新增 `tests/unit/core/vault-root.test.ts` |
| T3 | `src/server/routes/hub.ts` 增加 `GET /api/hub/vault-root`、`PUT /api/hub/vault-root`、`POST /api/hub/vault-root/open`；切换成功后 `hubContext.reloadConfig()` | 路由测试 / 手工回环 |
| T4 | 收敛重复根目录解析：`core/config.ts`、`node-ai-classify-store.ts`、`node-skill-override-store.ts`、`node-skill-summary-store.ts`、`node-workspaces.ts` 改走 `getHubRoot()` | `grep "assetplex'" src` 无残留硬编码 |
| T5 | `web`：api + types 增加资产库位置接口；设置页新增「资产库位置」卡片（查看/修改/迁移/打开） | `web` 组件测试通过 |
| T6 | 资产编辑面板「新建」显示将落盘的绝对路径 | `web` 测试 + 手工观察 |
| T7 | CLI `ui` / `init` 首次运行把智能默认根目录写入指针，保证路径稳定 | 手工：删指针后启动，指针出现 |
| T8 | 全量验证：后端测试、双端 tsc、vite build、隐私终检；本机把资产库从 C 盘迁到 `D:\AssetPlex` 并复核资产数 | 命令输出 + 界面复核 |
