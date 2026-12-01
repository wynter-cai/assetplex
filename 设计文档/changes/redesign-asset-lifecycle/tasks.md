# tasks: redesign-asset-lifecycle

> 规格：`specs/asset-lifecycle.spec.md` ｜ proposal：`../proposal.md`
> 铁律：每个任务先写失败测试（TDD），再写实现；一个任务一个 commit；后端 `npm test`、双端 `tsc`、`tsup`/`vite build` 全绿才算完成。
> 命令约定（PowerShell 5.1）：不用 `npx`；后端 `npm test` / `npm run typecheck` / `npm run build`；前端 `cd web` 后用 `node node_modules/vitest/vitest.mjs run`、`node node_modules/typescript/bin/tsc -b`、`node node_modules/vite/bin/vite.js build`。

## 阶段 0 — 职能分类口径（P1 最前，阻塞装配与清单）

### [x] T1 后端九类闭集：移除 workflow、新增 research

- 改动：`src/core/skills-inventory.ts`（`SkillFunction`、`SKILL_FUNCTIONS`、关键词规则）、`src/core/skill-catalog.ts`（`FUNCTION_LABELS`）、`src/core/skill-ai-classification.ts`（`CATEGORY_DEFINITIONS`）
- 规则：`workflow` 的关键词（工作流、自动化编排、zapier、n8n、定时任务）拆给 `devops` 与 `browser`；`research` 关键词覆盖调研、竞品分析、事实核查、deep research
- 测试：`tests/unit/core/skills-inventory.test.ts`、`skill-catalog.test.ts`、`skill-ai-classification.test.ts` —— 先加「九类含 research 不含 workflow」「关键词样例归到预期类」的失败用例
- 验收：闭集长度 9；非法值仍被拒绝并给出支持列表

### [x] T2 AI 分类缓存读时归一

- 改动：`src/core/skill-ai-cache.ts` 或 `createAiLookup`（`skill-ai-classification.ts`）
- 规则：读到 `workflow` 映射为 `devops`；读到闭集外未知值返回 `null`（回退关键词）；**不改写** `skill-ai-classifications.json`
- 测试：`tests/unit/core/skill-ai-cache.test.ts`、`skills-inventory.test.ts` —— 旧缓存/脏缓存/正常值三组用例

### [x] T3 前端标签与类型同步

- 改动：`web/src/components/skills/skill-labels.ts`、`web/src/types/api.ts`、`web/src/index.css`（`--fn-workflow` → `--fn-research`）、所有引用 `FUNCTION_LABELS/FUNCTION_ORDER` 的组件无需逻辑改动
- 测试：更新既有夹具中的 `countByFunction` 形状与 `functionCategory: 'workflow'` 样例（`SkillsView.test.tsx`、`SkillsViewFilters.test.tsx`、`SkillsSelection.test.tsx` 等）
- 验收：前端全部测试绿；九类筛选选项渲染正确，无「工作流自动化」

## 阶段 1 — 导航 + 收纳 + 查看（P1）

### [x] T4 导航数据与路由骨架

- 改动：`web/src/components/layout/nav-items.ts`（五项：资产收纳 `/intake`、资产查看 `/assets`、资产诊断 `/diagnosis`、分发同步 `/distribution`）、`web/src/App.tsx`（新路由 + 旧地址重定向 + `/` → `/assets`）、`web/src/components/layout/Sidebar.tsx`（底部「设置」→「系统设置」）
- 测试：`web/src/components/layout/Sidebar.test.tsx`、`web/src/App.routes.test.tsx` —— 五项顺序、旧地址 replace 跳转、窄屏摘要
- 验收：Scenario A1/A2/A3/A4；不新增错误路由

### [ ] T5 第 1 步：收纳页骨架（复用现有扫描）

- 改动：新增 `web/src/pages/Intake.tsx`，复用 `Import.tsx` 的扫描/预览/执行链路与 `api` 方法；路由 `/intake`；资产查看空态与首页入口指向它
- 测试：`web/src/pages/Intake.test.tsx` —— 三步状态机、预览零写入（mock 断言无写调用）
- 验收：Scenario B1/B2/B5 的前半段

### [ ] T6 收纳重复识别与部分失败

- 改动：`src/core/import-*`（或现有 onboarding insights）补充 content hash 比对与「已在箱内 / 重名」标记；前端结果页展示标记与默认勾选规则
- 测试：后端 `tests/unit/core/*import*` + 前端 `Intake.test.tsx`
- 验收：Scenario B3/B4；同内容不重复入库，重名不覆盖

### [x] T7 装配数据层（core 纯逻辑 + 接口）

- 改动：新增 `src/core/assembly-view.ts`（六层聚合、层内条目、token 估算、支持三态）、`src/server/routes/assembly.ts`、`src/server/index.ts` 注册 `GET /api/assembly`
- 依赖：`estimateTokens`（`src/core/diagnosis-evidence.ts`）、现有资产清单与技能清单、`distribution-tools` 的支持矩阵
- 测试：`tests/unit/core/assembly-view.test.ts`、`tests/unit/server/assembly-route.test.ts` —— 层顺序固定、合计口径、未知层显示 unknown、1000 资产 P95 预算
- 验收：Scenario C1/C2/C7

### [x] T8 工具装载画像（支持三态）

- 改动：新增 `src/core/assembly-profile.ts`（每工具每层的 `supported/unsupported/unknown` 静态声明，缺失即 unknown）；由 `/api/assembly` 输出；声明为云端型的记忆来源标 `unsupported` 且注明原因（当前 6 个适配器均无云端记忆，先留契约与测试，不虚构工具）
- 测试：`tests/unit/core/assembly-profile.test.ts` —— 六个适配器逐一断言，不允许用资产箱数据兜底
- 验收：Scenario C3/C4/C5；UI 文案由接口 reason 驱动

### [x] T9 装配视图 UI

- 改动：新增 `web/src/pages/Assets.tsx`（视图切换 + 工具切换）与 `web/src/components/assembly/*`（层卡、token 合计、按需/常驻标签、空态）
- 测试：`web/src/pages/Assets.test.tsx`、`web/src/components/assembly/AssemblyView.test.tsx` —— 六层顺序、合计、工具切换、不可接管文案
- 验收：Scenario C1–C6；1440/800 两档无溢出

### [x] T10 资产清单接口扩展

- 改动：`src/server/routes/assets.ts` —— 返回分布摘要（`synced/total` 与逐工具原因）、诊断角标（复用治理快照只读缓存）、技能职能字段；不新增 LLM 调用
- 测试：`tests/unit/server/assets-routes.test.ts`（若无则新建）—— 分布口径与分发页一致、未诊断显示未诊断
- 验收：Scenario D2/D1 的数据前提

### [x] T11 资产清单 UI

- 改动：`web/src/components/assets/AssetTable.tsx`、`AssetFilters.tsx`（类别动态、职能动态聚合 >6 折叠、来源）、搜索与排序、两种空态
- 测试：`web/src/components/assets/*.test.tsx` —— 列渲染、筛选叠加、空态区分、职能折叠
- 验收：Scenario D1/D3/D4/D5/D7

### [x] T12 资产详情抽屉与深链

- 改动：`web/src/components/assets/AssetDetailDrawer.tsx`（复用 `AssetEditor` 只读态与 `DistributionBadge`）、`useAssetDeepLink` 支持 `/assets?asset=<id>`
- 测试：抽屉内容、`?asset=` 刷新恢复、资产不存在提示、Esc 关闭焦点归还
- 验收：Scenario D6/E1/E3；P2 的 E2 增强留空位不实现

### [ ] T13 诊断与分发页迁移（功能不降级）

- 改动：`/diagnosis/*` 挂现有 `QualityCenter/QualityBatch/QualityRules/CriteriaView/Duplicates`；`/distribution` 新建合并页（工具卡 + 待同步，复用 `Connections` 与 `Sync` 组件）；`/distribution/tools` 保留连接管理
- 测试：路由测试 + 现有页面测试路径断言更新
- 验收：Scenario G1/H1；所有旧能力可达

### [ ] T14 系统设置迁移

- 改动：`Settings.tsx` 增加「版本与回退」分区占位与「操作记录」入口（`/settings/activity`）；模型、资产箱目录、脚本开关保持
- 测试：`Settings.test.tsx` 四个分区与说明文案
- 验收：Scenario I1

### [ ] T15 一期验收

- 双端全量测试、`tsc`、构建、隐私终检
- 浏览器回环：A/B/C/D 全部 Scenario，1440 + 800 截图留档（不入库）
- 更新 `HANDOFF.md` 进度与 `ACCEPTANCE.md`（放本变更目录）

## 阶段 2 — 资产诊断四类 + 版本回退（P2）

### [ ] T16 诊断页重构为四类对象

- 复用 `add-diagnosis-rules` 的规则集与 `add-asset-doctor` 的执行器；新增对象分区与「开始诊断」按钮（手动触发）
- 测试：不点按钮零调用；四类分区渲染；批量前三类、技能单条

### [ ] T17 问题结构统一与忽略清单

- 每条问题固定四段：证据 / 依据 / 建议 / 应用·忽略；忽略复用现有忽略清单（路径+规则+内容哈希）

### [ ] T18 简单版本管理

- `core/asset-version.ts` + 存储目录（资产箱内 `governance/versions/` 或既有位置），整文件快照、保留上限、回退前自动存当前版本
- 应用建议 → 留版本 → 写入 → 可回退；测试覆盖回退链

## 阶段 3 — 分发同步增强（P3）

### [ ] T19 影响预览

- 同步前新增/覆盖/跳过清单与原因；确认后执行，逐项回显

### [ ] T20 记忆抽取预览

- `core/memory-extract.ts`：按目标工具格式生成预览文本与目标路径；**不写入**；不支持记忆的目标显示原因并禁用

## 阶段 4 — 引导整合（P4，待定）

### [ ] T21 引导与新 IA 对齐

- 首跑向导结束页指向 `/assets` 装配视图；引导步骤文案与新五页一致；是否改版待维护者拍板后再拆任务

## 提交建议（一期）

| commit | 内容 |
|---|---|
| 1 | T1–T3 职能分类口径 |
| 2 | T4 导航与路由 |
| 3 | T5–T6 收纳 |
| 4 | T7–T9 装配视图 |
| 5 | T10–T12 资产清单与抽屉 |
| 6 | T13–T14 诊断/分发/设置迁移 |
| 7 | T15 验收记录与文档 |
