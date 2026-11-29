# Qoder 派单卡：资产全生命周期改版 · 批次 1（导航壳 + 职能口径）

> 基线：`main` @ `d38502b`，工作区干净。
> 基线质量：后端 139 文件 **1481 passed + 2 skipped**；前端 97 文件 **729 passed**；双端 `tsc` 0。
> 铁律：不 push、不 amend、不 reset；每个任务独立 commit；提交前隐私终检必须 0 命中。

## 0. 本轮只做两批，做完即停

| 批次 | 任务 | commit 建议 |
|---|---|---|
| A | T4 五项导航与旧路由重定向 | `feat: 五项导航与旧路由重定向（redesign-asset-lifecycle T4）` |
| B | T1–T3 技能职能九类口径（删 `workflow`、加 `research`） | `refactor: 技能职能改九类含研究调研（redesign-asset-lifecycle T1-T3）` |

**不要开始 T5 及以后**（收纳页、装配视图、资产清单、抽屉、诊断/分发迁移都不在本轮）。
两批都绿后，只更新 `tasks.md` 的勾选，**不要改 `HANDOFF.md`**（由维护者统一回写）。

## 1. 开工前必读（按顺序）

1. `AGENTS.md`（工作铁律）
2. `HANDOFF.md` §0（当前状态与八个易错点）
3. `设计文档/changes/redesign-asset-lifecycle/proposal.md`（26 条拍板决策）
4. 同目录 `specs/asset-lifecycle.spec.md` 的 **A 节（导航）** 与 **F 节（技能职能）**
5. 同目录 `tasks.md` 的 **T1–T4**

## 2. 批次 A：T4 导航数据与路由骨架

### 2.1 侧栏只留四项主入口

改 `web/src/components/layout/nav-items.ts`：

- `NAV_GROUPS` 改为四项、顺序固定：
  1. 资产收纳 `/intake`
  2. 资产查看 `/assets`
  3. 资产诊断 `/diagnosis`
  4. 分发同步 `/distribution`
- 四项都是**单链接**（`children: []`），不再有类别子项、不再有 `childSource`。
- 徽标 `badge: 'governance-pending'` 从旧「质量中心」挪到「资产诊断」。
- `SETTINGS_NAV.label` 由「设置」改为「系统设置」，路径仍 `/settings`。
- `resolveNavSummary` 的兜底改为 `NAV_GROUPS[0].label`（资产收纳）。

`web/src/components/layout/Sidebar.tsx` 同步收口：

- 不再调用 `useAssetCategories` / `resolveChildren`（类别筛选以后在资产查看页内做）。
- 删掉 `NavChildSource`、`asset-categories` 相关分支与 `NAV_HIDDEN_CATEGORY_CODES` 引用。
- 底部固定区保持：新手引导 / 系统设置 / 版本号。
- 旧一级名「总览 / 资产库 / 质量中心 / 连接与同步 / 活动」不得再出现。

### 2.2 新路由与旧地址重定向

改 `web/src/App.tsx`。所有旧地址一律 `<Navigate replace>`，未识别路径落 `/assets`。

**新路由（桥接版，页面本体先复用旧页面）**

| 路径 | 本轮先挂什么 |
|---|---|
| `/` | `<FirstRunGate><Navigate to="/assets" replace /></FirstRunGate>` |
| `/assets` | `Vault`（临时桥接，T9 再换真正的资产查看页） |
| `/intake` | `Import`（临时桥接，T5 再换三步收纳页） |
| `/diagnosis` | `QualityCenter` |
| `/diagnosis/batch` | `QualityBatch` |
| `/diagnosis/rules` | `QualityRules` |
| `/diagnosis/criteria` | `CriteriaView` |
| `/distribution` | `Sync`（临时桥接，T13 再合并成工具卡 + 待同步） |
| `/distribution/tools` | `Connections` |
| `/settings` | `Settings` |
| `/settings/activity` | `Activities` |
| `/identity` | `IdentityWorkbench`（不动） |
| `/projects` `/discover` `/duplicates` | 原页面，路径不变 |
| `/onboarding` | `Onboarding`（全屏，不套侧栏） |

**旧地址映射（全部 replace）**

| 旧地址 | 新地址 |
|---|---|
| `/vault` | `/assets` |
| `/vault/identity` | `/identity` |
| `/vault/criteria` | `/diagnosis/criteria` |
| `/vault/:category` | `/assets?category=:category`（保留其余 query） |
| `/rules` | `/assets?category=rule` |
| `/skills` | `/assets?category=skill` |
| `/mcp` | `/assets?category=mcp` |
| `/quality` `/quality/batch` `/quality/rules` `/quality/criteria` | 对应 `/diagnosis...` |
| `/governance` `/governance/*` | `/diagnosis` + 原后缀（保留 query/hash） |
| `/connections` | `/distribution/tools` |
| `/tools` | `/distribution/tools` |
| `/sync` `/swap` | `/distribution` |
| `/activities` | `/settings/activity` |
| `/import` | `/intake` |
| `/legacy/dashboard` | `/assets` |
| `*` | `/assets` |

实现建议：写两个小的重定向组件，避免一长串重复 `<Navigate>`：

- `LegacyVaultRedirect`：用 `useLocation()` 读 `pathname` 与 `search`，按上表拼目标；`/vault/identity`、`/vault/criteria` 优先。
- `LegacyQualityRedirect`：把 `/quality` 或 `/governance` 前缀换成 `/diagnosis`，后缀与 `search/hash` 原样保留。

### 2.3 让 `Vault` 接受 `?category=`

`web/src/pages/Vault.tsx` 目前只认 `useParams().category`。做**最小改动**：

```ts
const categoryParam = params.category ?? searchParams.get('category') ?? undefined;
```

用 `categoryParam` 替换原来的 `selectedCategory` 来源，并让 `identity` 判断同时覆盖 query（`?category=identity` 也跳 `/identity`）。
**保留** `useParams` 分支，这样 `Vault.test.tsx` 里自建的 `/vault/:category` 路由仍能跑。

> 明确边界：本轮 `/assets` 就是旧资产库，**不做装配视图**。spec A3 的「默认选中装配视图」由 T9 交付，不在本轮验收。

### 2.4 批次 A 的测试改造（重点，别漏）

必须同步更新：

- `web/src/components/layout/Sidebar.test.tsx`：改写成四项主链接 + 底部「系统设置」；删除组展开/子项用例；保留并新增负向断言——旧一级名不出现、`/onboarding`、版本号仍在底部。
- `web/src/App.routes.test.tsx`：重写 `REDIRECTS` 表；`LocationProbe` 要同时显示 `pathname + search`，否则 `/assets?category=skill` 断言不到；未知路径断言改为落 `/assets`。
- `web/src/components/layout/AppLayout.test.tsx`：窄屏顶部条一级名改为新四项。

其余 11 个测试文件里出现旧路径（`Vault.test.tsx` 36 处、`Connections.test.tsx` 12 处等）**按失败逐条修**：

- 组件自带 `MemoryRouter` + 自建 `<Routes>` 的（如 `Vault.test.tsx`），路径可不动；
- 只有真的因为 `App.tsx` 路由变化而失败的，才改成新地址；
- 不许为了让测试过而删断言或放宽语义。

### 2.5 批次 A 验收

- spec A1：侧栏主区四项顺序正确，底部三项正确，旧一级名 0 出现。
- spec A2：上表每个旧地址都 replace 落到目标；`/vault/skill` 落到 `/assets?category=skill`。
- spec A3：`/` 在首跑守卫放行后落 `/assets`；首跑守卫本身不改。
- spec A4：800px 抽屉内顺序与桌面一致，`resolveNavSummary` 返回新一级名。
- 命令全绿（见第 4 节）。

## 3. 批次 B：T1–T3 技能职能九类口径

调整后闭集（仍 9 类）：
`coding / writing / browser / data / devops / ai-integration / design / research / other`

### 3.1 T1 后端闭集

改三个文件：

1. `src/core/skills-inventory.ts`
   - `SkillFunction` 联合类型：删 `'workflow'`，加 `'research'`。
   - `SKILL_FUNCTIONS` 数组同步（长度仍 9）。
   - `FUNCTION_KEYWORDS`：删除 `workflow` 条目；其关键词拆给 `devops`（工作流、自动化编排、定时任务、zapier、n8n、orchestrat）与 `browser`（网页流程类）；新增 `research`（调研、竞品分析、事实核查、资料搜集、deep research、市场研究、文献）。
2. `src/core/skill-catalog.ts`
   - `FUNCTION_LABELS`：删 `workflow`，加 `research: '研究调研'`。
3. `src/core/skill-ai-classification.ts`
   - `CATEGORY_DEFINITIONS`：删 workflow hint，加 research hint（资料搜集、竞品分析、事实核查、深度调研）。
   - 提示词仍写「九个分类」，不要出现 `workflow`。

### 3.2 T2 缓存读时归一（关键陷阱，必须按这个做）

现状：`src/core/skill-ai-cache.ts` 的 `sanitizeCacheEntries` 用 `SKILL_FUNCTIONS.includes(category)` 过滤。闭集一改，旧缓存里的 `workflow` 会被**直接丢掉**，等于静默丢失，而不是映射成 `devops`。

要求：

- 新增读时归一函数（如 `normalizeLegacyCategory`）：
  - `'workflow'` → `'devops'`
  - 闭集外的其它未知值 → `null`（回退关键词规则）
  - 正常值原样返回
- 归一发生在**读取/查询**路径：`getCachedByHash` 或 `createAiLookup`（`src/core/skill-ai-classification.ts`）。
- **不得改写**用户缓存文件：读取时不能调用 `store.save`；`saveCacheEntry` 也不能因为一次写入顺手删掉旧 `workflow` 条目。为此存储层校验需允许 `workflow` 作为 legacy 值存在（例如独立 `LegacySkillFunction = SkillFunction | 'workflow'`），归一只在出口做。
- 测试覆盖三组：旧 `workflow` → `devops`；未知 `foo` → `null`；正常 `coding` 不变；读取不触发 `save`。

### 3.3 T3 前端标签与类型

同步改：

- `web/src/types/api.ts`：`SkillFunction` 删 `'workflow'`、加 `'research'`；所有 `countByFunction` 夹具形状同步。
- `web/src/components/skills/skill-labels.ts`：`FUNCTION_LABELS`（workflow→研究调研）与 `FUNCTION_ORDER`。
- `web/src/components/skills/skill-colors.ts`：`FUNCTION_COLORS` 的 `workflow` 键改 `research`，token 改 `--fn-research`；色相取一个与现有 8 色可区分的新值（`skill-colors.test.ts` / `contrast.test.ts` 会校验）。
- `web/src/index.css`：`--fn-workflow` 改名 `--fn-research`。
- 其余出现 `workflow` 的前端夹具（`SkillsView.test.tsx`、`SkillsViewFilters.test.tsx`、`SkillsViewAssetFirst.test.tsx`、`SkillsSelection.test.tsx`、`SkillsDegradation.test.tsx`、`SkillDetail.test.tsx`、`ScopeSkillsPanel.test.tsx`、`FunctionLegend.test.tsx`、`Vault.test.tsx`、`skill-colors.test.ts`、`contrast.test.ts`）：把「普通技能样例」里的 `workflow` 换成 `research`；**保留**后端专门的旧缓存迁移用例里的 `workflow`。
- 前端不得再出现文案「工作流自动化」。

### 3.4 批次 B 验收

- spec F1：闭集 9 类含 research、不含 workflow；界面无「工作流自动化」。
- spec F2：旧缓存 `workflow` 按 `devops` 展示与统计；未知值回退关键词；缓存文件未被改写。
- spec F3：手动分类不被 AI 覆盖；AI 只在显式触发时调用。
- spec F4：装配视图/清单/技能页三处统计同口径（本轮只需保证接口 `countByFunction` 与前端标签一致）。
- 非法值仍被拒绝并给出支持列表。

## 4. 命令与质量门（PowerShell 5.1，禁 `npx`、禁 `&&`）

后端（仓库根）：

```powershell
node node_modules/vitest/vitest.mjs run
node node_modules/typescript/bin/tsc -b
node node_modules/tsup/dist/cli-default.js
node scripts/privacy-check.mjs
```

前端（`web/`）：

```powershell
node node_modules/vitest/vitest.mjs run
node node_modules/typescript/bin/tsc -b
node node_modules/vite/bin/vite.js build
```

要求：双端测试全绿、双端 `tsc` 0、双构建成功、隐私终检退出码 0。
每批做完各自跑一遍全量；不要只跑改动文件。

## 5. 停手上报条件（不要硬扛）

出现任一条，立即停手并在回报里写明，不要自行扩边界：

1. 改动需要新建 `Intake.tsx` / `Assets.tsx` / 装配视图等 T5 以后的产物。
2. 旧路由重定向导致超过 20 个与导航无关的测试失败，且原因不是断言路径。
3. 需要改静态诊断规则、分发写库链路、身份诊断逻辑。
4. 需要改 spec 的行为定义（只能勾 tasks，不能改 spec 的 Scenario）。
5. 发现基线测试本身有失败（先报告，不要顺手修无关用例）。

## 6. 完成后回报模板

```
批次 A（T4）
- commit: <sha>
- 改动文件: <列表>
- 后端: <x passed + y skipped / 文件数>
- 前端: <x passed / 文件数>
- tsc: 后端 0 / 前端 0
- 构建: tsup <结果> / vite <结果>
- 隐私终检: <0 命中 / commit 数>
- 未决问题: <无 / 列表>

批次 B（T1–T3）
- 同上

自查
- 旧一级名是否 0 出现：<是/否>
- 旧地址是否全部 replace：<是/否，逐条列例外>
- 缓存文件是否未被改写：<是/否，用例名>
```
