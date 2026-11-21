# 实施规格：身份工作台前端批次（T9-T14 / T17-T19）

> 行为真相：`specs/identity-workbench.spec.md` Requirement 1-9（已批准，本文件不重议方案）
> 视觉真相：`设计文档/prototypes/identity-workbench-prototype.html`
> 本文件只补「改哪些文件、拆哪些组件、怎么验收」，供执行时逐条对照。

## 范围

T9 路由与壳、T10 正文与编辑、T11 诊断面板、T12 建议与采纳、T13 版本历史、T14 分发与对账、T17 单一动作入口、T18 保存后的下一步、T19 排版基线。

不做：T8 后端版本对账落地、T15 首次外发确认（沿用现有 AI 配置门禁）、规则可视化编辑器、版本跨设备同步。

## 已定实现决策

- **D39 分发数据源**：T8 未落地，`DistributionOverview.installedVersion` 暂不可得。T14 改用
  `GET /api/distributions/tools`（类别支持矩阵）+ `GET /api/distributions`（`identity/profile.md` 的
  `synced / pending / conflict` 状态）合成目标列表：`synced` = 已是最新，其余 = 落后；
  UI 只显示「已是最新 / 旧版」，**不编造版本号与同步时间**。分发动作复用
  `POST /api/sync/run?backup=1&tool=<tool>`；T8 落地后只换数据源，不动 UI 结构。
- **D40 诊断结论与偏好持久化**：均在浏览器 localStorage（延续 D37），键
  `assetplex.identity.diagnosis.v1`（偏好）与 `assetplex.identity.last-diagnosis.v1`（上次结论摘要）。
  结论摘要含 `generatedAt / overall / suggestionCount / docLastModifiedAt`，与当前文档
  `lastModifiedAt` 不一致即判「待复检」。无记录时显示「未诊断」，不显示假状态。

## 文件清单

### 新增

| 文件 | 职责 |
|---|---|
| `web/src/pages/IdentityWorkbench.tsx` | 页面编排：文档查询、空态、主/右栏、抽屉开关；≤300 行 |
| `web/src/components/identity/IdentityHeader.tsx` | 页头 H1(24px) + 状态条 + 唯一主按钮 + 「更多」菜单（T9/T17/T18） |
| `web/src/components/identity/IdentityDocPanel.tsx` | Markdown 渲染态、按节折叠、源码模式、未保存提示、保存/取消（T10） |
| `web/src/components/identity/IdentityRail.tsx` | 右栏四块：诊断状态、版本、分发、补充来源；**零操作链接**（T9/T17） |
| `web/src/components/identity/DiagnosisDrawer.tsx` | 诊断抽屉壳：设置 / 运行 / 结果三阶段 + 常驻底栏（T11/T12） |
| `web/src/components/identity/DiagnosisSetup.tsx` | 诊断对象、规则开关、预设与偏好、成本行（T11） |
| `web/src/components/identity/SuggestionList.tsx` | 建议卡、证据、diff、全选/取消全选、逐条勾选（T12） |
| `web/src/components/identity/PromptPreviewDialog.tsx` | L1/L2 两层预览 + 各自「编辑」跳转（T11） |
| `web/src/components/identity/VersionHistoryDialog.tsx` | 版本列表、对比、回退（T13） |
| `web/src/components/identity/DistributeDialog.tsx` | 门禁提示、工具勾选、逐工具结果（T14） |
| `web/src/lib/identity-status.ts` | 纯函数：健康态、主按钮、落后工具文案 |
| `web/src/lib/identity-prefs.ts` | localStorage 读写：诊断偏好、上次结论摘要 |
| `web/src/lib/use-identity-workbench.ts` | 查询键、查询与变更封装、失效策略 |
| `web/src/lib/identity-status.test.ts` | 纯函数用例 |
| `web/src/lib/identity-prefs.test.ts` | localStorage 用例（读写/损坏降级） |
| `web/src/components/identity/*.test.tsx` | 页面与关键组件验收用例（见下） |

### 修改

| 文件 | 改动 |
|---|---|
| `web/src/App.tsx` | 新增 `/identity` → IdentityWorkbench；`/vault/identity` → `/identity` 替换式重定向；移除旧 `/identity` 反向重定向 |
| `web/src/components/layout/nav-items.ts` | 资产库组固定子项加「身份 `/identity`」 |
| `web/src/config/asset-categories.ts` | `NAV_HIDDEN_CATEGORY_CODES` 增加 `identity`（侧栏动态类别不再重复） |
| `web/src/pages/Vault.tsx` | `category === 'identity'` 时 `<Navigate to="/identity" replace />`；全部资产列表点身份条目跳工作台 |
| `web/src/lib/api.ts` | 新增 `ApiError(status)` + 9 个身份端点封装 |
| `web/src/lib/toast-store.ts` / `components/ui/toast.tsx` | 如现无 action/undo 能力，则最小扩展（向后兼容），供 T18「去分发」与撤销 |
| `web/src/App.routes.test.tsx` | 重定向表改为 `/vault/identity → /identity`；新增 `/identity` 渲染用例 |
| `web/src/pages/Vault.test.tsx` | 身份类别断言改为跳转断言 |
| `web/src/components/layout/Sidebar.test.tsx` | 断言固定「身份」直达链接存在 |

### 删除

- `web/src/pages/Identity.tsx`（旧「文件列表 + 编辑器」形态，T9 后无路由引用）

## 组件契约（关键）

```ts
// lib/identity-status.ts
export type IdentityHealth = 'unknown' | 'healthy' | 'needs-attention' | 'at-risk' | 'stale';
export interface LastDiagnosis {
  generatedAt: string;
  overall: 'healthy' | 'needs-attention' | 'at-risk';
  suggestionCount: number;
  docLastModifiedAt: string;
}
export function deriveHealth(last: LastDiagnosis | null, docLastModifiedAt: string): IdentityHealth;
export function nextAction(input: { health: IdentityHealth; pending: number }):
  { kind: 'diagnose' | 'distribute'; label: string; primary: boolean };
export function outdatedToolsText(tools: ReadonlyArray<{ toolName: string; outdated: boolean }>): string;
```

```ts
// lib/api.ts 追加
getIdentityDoc(): Promise<IdentityDoc>;
listIdentityVersions(): Promise<IdentityVersionList>;
getIdentityVersion(version: number): Promise<IdentityVersionDetail>;
restoreIdentityVersion(version: number): Promise<RestoreVersionResponse>;
undoIdentity(version: number): Promise<UndoResponse>;
getIdentityDiagnosisConfig(): Promise<DiagnosisConfigDefaults>;
previewIdentityPrompt(config: DiagnosisConfig): Promise<PromptPreviewResponse>;
runIdentityDiagnosis(body: DiagnosisRunRequest): Promise<DiagnosisRunResult>;
applyIdentitySuggestions(body: ApplySuggestionsRequest): Promise<ApplySuggestionsResponse>;
```

## 逐任务验收（对应 tasks.md）

- **T9**：三处入口（侧栏、`/identity`、`/vault/identity`）都到工作台；旧页面与资产列表卡片不再出现身份。测试：`App.routes.test.tsx` 重定向 + `IdentityWorkbench` 渲染。
- **T10**：渲染态可读、按节折叠；编辑出现未保存标记；有改动离开/Esc 先确认；保存生成新版本号；撤销恢复并移除本次版本。测试：`IdentityDocPanel.test.tsx`。
- **T11**：三块设置；规则开关计数实时、`SEC-*` 锁定；预设可恢复；偏好 600 上限；成本行未配 AI 显示「本次仅静态检查」；预览弹层只含 L1/L2 且「编辑」能回到对应控件；底栏单行。测试：`DiagnosisSetup.test.tsx` + `PromptPreviewDialog.test.tsx`。
- **T12**：证据含行号、diff 并排、全选文案「取消全选」与「已选 N / M 条」同步、0 条禁用、采纳后正文变化、历史出现「采纳 N 条」。测试：`SuggestionList.test.tsx`。
- **T13**：倒序列表、当前版标记、对比、回退生成新版本且历史保留。测试：`VersionHistoryDialog.test.tsx`。
- **T14**：滞后工具默认勾选；逐工具成功/失败原因；完成后右栏与待办数更新；正文在上次诊断后变更时弹窗顶部提示先复检。测试：`DistributeDialog.test.tsx`。
- **T17**：任一状态只有一个主按钮；「更多」不重复主按钮动作；右栏无操作链接。测试：`IdentityHeader.test.tsx`。
- **T18**：采纳保存后 toast 提供「去分发」；手动保存提示「建议复检后再分发」，主按钮回诊断。测试：`IdentityWorkbench.test.tsx`。
- **T19**：正文 14 / 次要 13 / 标注 ≥12 / 卡片标题 16 / 页面标题 24；行高 ≥1.6；无 <12px。测试：组件快照类断言 + 人工 100% 缩放走查。

## 验证命令

```powershell
cd web
npx vitest run
node node_modules/typescript/bin/tsc -b
node node_modules/vite/bin/vite.js build
cd ..
node scripts/privacy-check.mjs
```

每个任务独立 commit，格式 `feat: <中文描述>（redesign-identity-workbench T<n>）`；不 push。

## 风险

1. T14 缺 `installedVersion`，只能表达「最新 / 旧版」；T8 落地后替换数据源即可。
2. 旧 `Vault.test.tsx` 与 `App.routes.test.tsx` 有身份类别断言，T9 会同步改写，不保留旧行为。
3. `toast` 若需扩展 action/undo，必须先补 `toast-store.test.ts` 再改组件。
