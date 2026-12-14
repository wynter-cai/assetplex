# Tasks · refine-asset-view-detail

> 执行顺序即依赖顺序。T6 收尾做全量验证。
> 每个任务完成即本地 commit，不 push。commit 前缀与身份见 AGENTS.md §6。

| # | 任务 | 档位 | 完成标准 | 回滚 |
|---|---|---|---|---|
| T1 | 页头常驻与视图切换行重构 | M | spec 01 全部 Scenario 有测试；守卫用例锁住「清单视图下 H1 仍在」；工具按钮与视图标签同行 | `git revert` 单 commit |
| T2 | 详情浮层骨架 | M | spec 02 Scenario 1 / 11 / 12；居中大浮层 + 双栏；Esc/焦点/滚动位置三条既有用例保持绿 | 同上 |
| T3 | 左栏正文区 | M | spec 02 Scenario 2 / 3 / 13；Markdown 渲染去 frontmatter；阅读/源码切换 | 同上 |
| T4 | 右栏信息窄轨 | M | spec 02 Scenario 4 / 5 / 6；诊断摘要置顶、分发与版本默认折叠 | 同上 |
| T5 | 诊断视图接入 | M | spec 02 Scenario 7 / 8 / 10；`DiagnosisPanel` 复用、不 autoStart、`doctorSupported` 边界 | 同上 |
| T6 | 修复流四步 | M | spec 02 Scenario 9；步骤条、草案可编辑、确认屏左右对照 diff、完成屏撤销与复检 | 同上 |
| T7 | 全量验证 | C | 前端 `vitest run`、`tsc -b`、`vite build` 全绿；后端 `npm test` 不受影响；`node scripts/privacy-check.mjs` 退出码 0；1440/1024/800 三档无横向溢出、控制台 0 error | — |

## 任务拆解要点

### T1 页头与视图切换行

- 改动点：`web/src/pages/Assets.tsx`
  - `PageHeader` 从 `view === 'assembly' &&` 条件中移出，恒渲染；副标题文案「资产清单」→「清单视图」
  - `Tabs` 行右侧（`sm:` 以上）追加分隔线 + 视角 `role="group"`；`sm:` 以下折行，不挤压标签
  - 删除 `<section aria-label="工具切换">` 里的 `<span>装配视角</span>` 与其下方的 `<p>我的资产箱 = 完整来源…</p>`
  - 工具按钮仅在 `view === 'assembly'` 渲染；清单视图下不渲染（工具维度对清单无意义）
  - 保留：未连接工具的提示行、工具列表读取失败的 alert、`?category=` 外部类别分支、`?view=legacy` 重定向
- 测试：`web/src/pages/Assets.test.tsx` 内 5 条涉及「装配视角」`role="group"` 与说明文字的用例需同步改断言；新增两条守卫：
  - 切到清单视图后 `heading level=1 name=资产查看` 仍存在
  - 清单视图下 `queryByRole('group', { name: '装配视角' })` 为 null
- 注意：`aria-label="装配视角"` 的 group 语义保留（屏幕阅读器仍需要一个组名），只是不再渲染可见小标题

### T2 详情浮层骨架

- 改动点：`web/src/components/assets/AssetDetailDrawer.tsx`
  - 外层由 `flex justify-end` + `max-w-2xl` 改为居中：`items-center justify-center`，面板 `w-[min(1120px,92vw)] h-[88vh]`
  - 面板内 `flex` 两栏：左 `flex-1 min-w-0` 独立 `overflow-y-auto`；右 `w-[300px] shrink-0 border-l`
  - `<main>` 断点：`<1024px` 时 `flex-col`，右栏改为下方区块
  - 头部改为 sticky（或固定在面板顶部不参与左栏滚动）
  - 保留：`role="dialog" aria-modal="true" aria-label="资产详情"`、`useEscapeKey`、`returnFocusRef`、遮罩点击关闭
- 测试：`AssetDetailDrawer.test.tsx`、`Assets.test.tsx` 里按 `dialog name=资产详情` 查询的用例不改断言即可通过

### T3 左栏正文区

- 新增 `AssetDetailContent.tsx`（同目录）
  - 用 `components/common/Markdown.tsx` 的 `Markdown` + `stripFrontmatter` 渲染
  - 阅读/源码用两个按钮做 `aria-pressed` 切换，不用 Tabs（避免与页面级 Tabs 语义混淆）
  - 顶部一行：文件名 + 字数（`content.length`，千分位）
  - 源码态用 `<pre className="whitespace-pre-wrap font-mono">`，且显示未剥离的原文
- 移除 `AssetEditor` 在此处的复用（它带编辑态、保存回调与医生面板，浮层里全是无用参数）；`AssetEditor` 本身不动，资产库其它页继续用
- 测试：新建 `AssetDetailContent.test.tsx`，覆盖渲染、frontmatter 剥离、两态切换、长文本不溢出

### T4 右栏信息窄轨

- 新增 `AssetDetailMeta.tsx`（同目录），把现有 `dl` 与分发区块搬进去并重排：
  - 顺序：诊断摘要 → 基本信息 → 分发（折叠）→ 版本历史（折叠）
  - 诊断摘要读 `api.getDoctorSummary({ kind, hubRelativePath })`，四态文案复用 `DiagnosisSummaryBar` 的判定口径（可直接复用该组件，避免两套人话）
  - 分发折叠头一行：`synced/total 已分发`；展开后沿用现有逐工具列表 + `DistributionBadge`
  - 版本历史折叠头一行：`N 个版本`（未展开不请求 `getAssetVersions`，保持既有惰性）
- 保留测试锚点：`data-testid="asset-detail-meta"`、`data-testid="asset-detail-distribution"`、`distribution-row-*`、`复制绝对路径` 按钮的 `break-all whitespace-normal`
- `mcp` 等不支持诊断的类别：诊断区只渲染一行「该类别暂不支持诊断」

### T5 诊断视图接入

- 在浮层主区加视图状态 `'content' | 'diagnose'`，由顶部主按钮「去诊断」切换，不写 URL（刷新后回到正文态）
- `kind` 由 `asset.category` 映射到 `DoctorAssetKind`；映射表放 `asset-list-model.ts`，不散落在组件里
- 挂载 `<DiagnosisPanel kind={kind} hubRelativePath={asset.hubPath} />`
  - **不传 `autoStart`**：切视图不产生模型调用
  - **不传 `onDistribute`**：分发不在本视图推进（D5 与需求口径一致：分发是后一步）
- 顶部主按钮：诊断视图下不渲染；正文视图下按 `doctorSupported` 判定是否渲染
- 测试：新增用例锁两条硬约束——切到诊断视图后 `doctorDiagnose` 未被调用；`mcp` 类别下 `queryByRole('button', { name: '去诊断' })` 为 null

### T6 修复流四步

- 直接复用现成 `components/doctor/FixFlow` + `FixFlowViews`（`select → drafting → draft → confirm → applying → result` 状态机已完整），**不重写修复逻辑**
- 需要补的只有样式与主按钮层级（对齐原型）：
  - `SelectView` 的「生成修复草案」由默认尺寸小按钮改为**该步唯一实心主按钮**，右对齐在勾选列表末尾；左侧加一行说明「草案阶段库内零变化，只有确认后才落盘」
  - `DraftView` 的「应用并分发」改文案「下一步：确认应用」（它只是进入确认屏，不落盘，原名有歧义）
  - `ConfirmView` 主按钮保留「确认应用并分发 / 确认应用（只改库）」二态（D6 保持现状）
  - 新增四步指示条 `FixStepBar`（纯展示，`current` 由 `FixFlow` 的 `view.kind` 派生）：`1 选定问题 › 2 草案 › 3 确认应用 › 4 完成`
  - `ResultView` 补「重新复检」入口（现只在复检失败时出现重试）
- 硬约束：`FixFlow` 现有的 advisory-only 红线（`select`/`draft`/`confirm` 阶段库内零变化）不得改动；`FixFlow.tsx` 已近 300 行上限，新增展示件必须放 `FixFlowViews.tsx` 或新文件
- 测试：`FixFlow.test.tsx` 既有用例保持绿；新增两条——四步条在 `select` 时高亮第一步；`draftError` 时仍可「返回重选」

### T7 全量验证

- `cd web; npx vitest run`、`node node_modules/typescript/bin/tsc -b`、`node node_modules/vite/bin/vite.js build`
- 后端 `npm test`（本轮不动后端，跑一遍防回归）
- `node scripts/privacy-check.mjs` 退出码 0（规格与测试夹具一律用中性示例名）
- 浏览器回环：1440 / 1024 / 800 三档；两种视图切换看不出页头跳动；浮层打开长正文（≥2000 字）无双层滚动条
