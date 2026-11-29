# tasks: refactor-skill-overview

> 级别：M ｜ 流程：每个 T 先写失败测试（RED）→ 最小实现（GREEN）→ 全绿后重构
> 完成判定：`npm test` / `npm run typecheck` / `npm run build` / 前端 `vite build` 全绿

## T1 core：deriveScope 改为三口径

- [x] RED：`tests/unit/skill-provenance.test.ts` 改写 `deriveScope` 用例
  - `origin=vault` → asset（无论 provenance）
  - `origin=personal` 未入库 → asset
  - `origin=project` 未入库 → workspace
  - `origin=project` 已入库 → asset
  - marketplace/plugin/builtin 未入库 → environment
- [x] GREEN：[skill-provenance.ts](src/core/skill-provenance.ts) `deriveScope(origin, provenance, inLibrary)`，`SkillAssetScope` 加 `workspace`
- [x] 同步 `skills-inventory.ts` / `skill-listing.ts` 的调用点

## T2 core：列表 scope 与分面计数扩为三值

- [x] RED：`tests/unit/core/skills-inventory.test.ts`
  - `scope=workspace` 只返回项目级未入库
  - `countByScope` 为 `{asset, workspace, environment}` 且三者合计 = 全量
  - 搜索/职能筛选联动后仍闭合
- [x] GREEN：`skill-listing.ts` 的 `SKILL_SCOPE_FILTERS`、`countByScope`、`matchesScope`

## T3 core：看板聚合去三分组、补 chips 数据

- [x] RED：`tests/unit/core/skill-catalog.test.ts`
  - 响应不再有 `groups.provenance` / `countByProvenanceGroup`
  - 新增 `countByStatus`、`countByScope`
  - 用途分组行为不变
- [x] GREEN：`skill-catalog.ts` / `skill-catalog-types.ts`
- [x] 保留条目级 `provenanceGroup`（卡片与详情徽章仍在用，见 spec Scenario 11）

## T4 server + 前端类型：接口契约对齐

- [x] RED：`tests/unit/server/skills-routes.test.ts`、`tests/unit/server/skills-catalog-route.test.ts`
  - `scope=workspace` 正常返回；非法 scope 400
  - catalog 响应含 `countByStatus / countByScope`，不含 `countByProvenanceGroup`
- [x] GREEN：[routes/skills.ts](src/server/routes/skills.ts) 响应字段；`web/src/types/api.ts` 同步 `SkillAssetScope`、`SkillListResult.countByScope`、`SkillCatalogOverview`
- [x] `web/src/lib/api.ts` 的 `listSkills` 参数类型支持 `scope: 'workspace'`

## T5 web：看板重写为 chips + 单列用途

- [x] RED：重写 `web/src/components/skills/SkillCatalogBoard.test.tsx`
  - 渲染 4 个 chips：我的库 / 个人目录 / 工作区 / 本机环境，数量来自 overview
  - 用途为单列，行序固定
  - 「其他」默认折叠，点击展开
  - 全部未体检时只出现「未体检 N」，不出现「有风险 0」
  - 折叠行无「诊断本类 / 分发本类」，展开后出现
- [x] GREEN：重写 [SkillCatalogBoard.tsx](web/src/components/skills/SkillCatalogBoard.tsx)
- [x] 样式约束：不再使用 `md:grid-cols-2` 承载两组分类；行高紧凑（`py-1` 级）

## T6 web：工作区折叠入口 + SkillsView 接线

- [x] RED：`web/src/components/skills/ScopeSkillsPanel.test.tsx`
  - `scope=environment` 按出处分组（市场 → 插件 → 内置）
  - `scope=workspace` 按 `workspaceName` 分组
  - 未展开不发请求
- [x] GREEN：`EnvSkillsPanel.tsx` 泛化为 `ScopeSkillsPanel`（scope / 标题 / 说明 / 分组键由 props 决定）
- [x] GREEN：[SkillsView.tsx](web/src/components/skills/SkillsView.tsx) 两个折叠区状态与 chips 点击接线（我的库/个人目录 → status 筛选；工作区/环境 → 展开对应折叠区）

## T7 既有用例按新口径改写

- [x] `web/src/components/skills/SkillsViewFilters.test.tsx`、`SkillsSelection.test.tsx`、`SkillsDegradation.test.tsx`、`SkillDetail.test.tsx`、`web/src/pages/Vault.test.tsx`、`web/src/components/doctor/SkillsCheckupSection.test.tsx`
- [x] 所有 `countByScope: { asset, environment }` fixture 补 `workspace`
- [x] 删除随接口下线的 `countByProvenanceGroup` / `groups.provenance` 断言

## T8 验证与实机核对

- [x] `npm test`
- [x] `npm run typecheck`
- [x] `npm run build`
- [x] `cd web; node node_modules/typescript/bin/tsc -b`
- [x] `cd web; node node_modules/vite/bin/vite.js build`
- [x] 启动 UI 后核对：资产 34 / 工作区 69 / 环境 346，合计 449；默认列表首屏无 `工作区 A` 技能
- [x] `node scripts/privacy-check.mjs` 退出码 0

