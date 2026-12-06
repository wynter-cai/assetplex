# Tasks · refine-ux-p0-p2

> 执行顺序即依赖顺序：T8（术语）必须最后做，T11（全量验证）收尾。
> 每个任务完成即本地 commit，不 push。commit 前缀见 AGENTS.md。

| # | 任务 | 档位 | 完成标准 | 回滚 |
|---|---|---|---|---|
| T1 | 收纳页改引导流 | S | spec 01 全部 Scenario 有测试覆盖；386 项下页面高度正常；零写入约束保持 | `git revert` 单 commit |
| T2 | 装配视图瘦身 | M | spec 02；四卡删除、内联摘要、默认展开三层、条目截断 | 同上 |
| T3 | 清单列与联动 | C | 「分发到」列头、未分发摘要可跳转、健康文案人话 | 同上 |
| T4 | 旧库入口下线 | C | `?view=legacy` 重定向、删入口按钮、外部类别不受影响 | 同上 |
| T5 | 诊断一次跑全 | M | spec 03；单按钮、结果不重复、禁用词清零 | 同上 |
| T6 | 分发口径与文案 | M | spec 04；摘要可加总、冲突区、无「待同步」 | 同上 |
| T7 | 设置锚点与搜索 | M | spec 05；六组导航、去路线图、回退搜索 | 同上 |
| T8 | 术语与工程话术清洗 | M | spec 06-C；全站用户可见文案统一 | 同上 |
| T9 | 引导深链与回看 | C | spec 06-D；`?step=N` 生效、刷新保持、步骤条可点 | 同上 |
| T10 | 体检报告降噪 | C | spec 06-E；开发者注释与遥测下沉 | 同上 |
| T11 | 全量验证与浏览器回环 | C | 后端 `npm test`、前端 `vitest run`、双端 tsc、tsup/vite build、privacy-check 全绿；1440/800 无横向溢出、控制台 0 error | — |

## 任务拆解要点

### T1 收纳页
- 保留 `IntakeState` 与 `bucketFor / pathFor / collectable` 数据层，新增视图层 `IntakeWizard`
- 新增分组派生：`groupByTool(rows)`，不在渲染里做重计算
- 重名「保留某版」= 把另一版加入 `skippedConflicts` 并记录选择，不新增后端字段
- 「两版都留」= 输入或自动生成后缀名（`-toolA`），走既有 rename 通道
- 组件拆分：`IntakeStepBar`、`ToolGroupCard`、`ConflictGroupCard`、`IntakeProgress`、`IntakeDone`

### T2 装配视图
- `AssemblySummary` 改为单行内联，新增 `TokenMixBar`（纯展示）
- `AssemblyLayerCard` 增加 `collapsible`，受控 open 状态由 `AssemblyView` 管
- 默认展开规则集中在常量 `DEFAULT_OPEN = new Set(['identity','memory','catalog'])`，用层 key 解析

### T5 诊断
- 复用 `estimateBatchDiagnosis` → 自动 `launch`（超门槛仍弹一次确认）
- 结果聚合：把 `items` 展平成 findings，按 severity 排序；分区容器降级为筛选 chip
- 删除「回显」「聚合」「规则集 v」等字符串，预算细节进 `<details>`

### T6 分发
- 摘要数字集中在 `summarizeImpact` 扩展或页面内 useMemo，保证可加总
- 冲突来源：`SyncPlan` 中 `conflicts` 字段（若无则展示「冲突数未知」，不编造）

### T7 设置
- 新增 `SettingsSectionNav`；每组 `<section id>` + `scrollIntoView`
- 用 `IntersectionObserver` 高亮当前组
- `VersionRollbackCard` 下拉改可搜索 combobox（复用现有 shadcn 组件，若无则原生 input + 过滤列表）
