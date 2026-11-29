# proposal: refactor-skill-overview（技能资产口径收窄 + 全貌看板重排）

> 级别：M（资产口径变更 + 看板结构重排，涉及 core / server / web 三层）
> 状态：待审核
> 依赖：refactor-skill-catalog（看板与分类聚合）、refactor-skill-asset-first-view（资产/环境视图分层）

---

## 为什么做（维护者原话）

> 「技能看板非常混乱，左侧的卡片太多空白了，浪费了很多空间」
> 「这个平台要纳管的应该是高频使用的技能，以自建的为主，包括让 AI 创建的技能，以及让 AI 从 GitHub 等市场上下载的技能」

整理成一句话：**看板把「散落在各项目工作区里的技能副本」也算成了自建资产，数量虚高且不可行动；布局又是两列不等高，左列空一片。**

## 现状核对（2026-11-22 本机实测，非估算）

`GET /api/skills` 全量 449 个（同名去重后）：

| 口径 | 数量 | 构成 |
|------|------|------|
| asset（当前） | 103 | 保险箱 34 + **项目级 69** |
| environment | 346 | 市场 291 + 插件 38 + 内置 17 |

项目级 69 个的来源分布：

| 工作区（脱敏） | 技能数 | 说明 |
|--------|--------|------|
| 工作区 A | 62 | 一套从 GitHub 拿的通用技能包（agent-* / clean-code / tdd-workflow…） |
| 工作区 B | 4 | 项目自用 |
| 工作区 C | 1 | 项目自用 |
| 工作区 D | 1 | 项目自用 |
| 工作区 E | 1 | 项目自用（Qoder） |

四个根因：

1. **口径失真**：`deriveScope` 把 `origin=project` 也算资产，于是「自建 103」里 67% 是一个 GitHub 技能包 + 四个项目目录的副本，不是维护者要纳管的高频资产。
2. **分类塌陷**：关键词分类对英文技能包命中率低，全量「其他 42」；按资产口径重算后「其他」只剩 4，但看板仍把 9 类平铺展示。
3. **布局浪费**：看板是 `md:grid-cols-2`，左列「按来源」只有 3 行、右列「按用途」9 行，左列下方大片空白。
4. **信息噪声**：分组行一行塞了数量、最近更新、四项体检分布、两个按钮；103 个全部未体检，于是每行都在显示「有风险 0 · 需关注 0 · 健康 0 · 未体检 N」。

## 目标

| # | 目标 | 用户可见结果 |
|---|------|-------------|
| G1 | 资产口径 = 真正在用的 | 资产 = 保险箱 + 个人目录（TRAE / WorkBuddy / Qoder）；本机实测 103 → 34 |
| G2 | 工作区技能不丢、不冒充 | 项目级 69 个移入「工作区技能」折叠入口，可按工作区分组查看并收藏；收藏后进我的库 |
| G3 | 来源一眼看清 | 看板顶部一行 chips：我的库 34 / 个人目录 0 / 工作区 69 / 本机环境 346，无空列 |
| G4 | 用途单列可扫读 | 用途改为单列紧凑行，只显示非零体检状态；「其他」默认折叠 |
| G5 | 行内动作收敛 | 分组行只留名称/数量/最近更新/体检状态，诊断本类、分发本类移入展开区 |

## 非目标

- ❌ 不采集真实调用频次：本机没有技能调用日志，本期「高频」以「保险箱 / 个人目录」为口径，不新增采集链路
- ❌ 不改扫描目录、去重规则、收藏与写库链路
- ❌ 不改五值出处（self / marketplace / plugin / builtin / github）推导
- ❌ 不自动跑 AI 归类；AI 归类仍是显式按钮
- ❌ 不做工作区技能的批量迁移或自动收藏

## 关键决策

- **D1 三口径互斥穷尽**：`asset = 已入库 ∪ 个人目录未入库`；`workspace = 项目级未入库`；`environment = 市场/插件/内置未入库`。三者并集 = 全量盘点。
- **D2 工作区技能可见可收藏**：底部新增「工作区技能 N」折叠入口，按 `workspaceName` 分组；展开才查询（`scope=workspace`），收藏后该条从工作区移除、我的库 +1，全量合计不变。
- **D3 看板只讲资产内部结构**：来源 chips 里的工作区/环境只作入口与计数，不参与用途分类行；用途行只统计资产。
- **D4 移除误导性三分组**：看板不再渲染「自建 / 平台自带 / 导入」三行，接口不再返回 `groups.provenance` 与 `countByProvenanceGroup`；条目级 `provenanceGroup` 保留（卡片/详情徽章仍在用）。
- **D5 零值不展示**：分组内全部未体检时只显示「未体检 N」，不输出四个 0。
- **D6 计数同源**：chips 数字来自列表接口的 `countByStatus / countByScope`（分面口径），前端不二次估算；`asset + workspace + environment = 全量`。

## 影响面

| 层 | 变更 |
|----|------|
| `src/core/` | `deriveScope` 增加 `origin` 入参并返回三值；`skill-listing` 的 scope 集合与 `countByScope` 扩为三值；`skill-catalog` 移除来源三分组聚合 |
| `src/server/` | `GET /api/skills?scope=workspace` 支持；catalog 响应增 `countByStatus / countByScope`，去 `groups.provenance / countByProvenanceGroup` |
| `web/` | `SkillCatalogBoard` 重写为 chips + 单列用途；`EnvSkillsPanel` 泛化为按 scope 折叠（环境 / 工作区）；`SkillsView` 接线两个入口 |
| 不动 | 扫描来源根、去重优先级、收藏写链路、诊断与分发链路、AI 归类 |

## 风险与缓解

| 风险 | 缓解 |
|------|------|
| 口径变更让「资产 103 → 34」看起来像丢数据 | 工作区 69 有独立入口与计数，三口径合计仍等于全量 449；文案明确「工作区技能不计入资产」 |
| 既有测试大量按「project=asset」编写 | 本次变更是 spec 决策，按新口径改写用例并在 tasks 中逐项列出 |
| 体检范围随之缩小 | 这是预期行为：体检只针对资产（34）；工作区技能收藏后才进入体检范围 |
| 看板 chips 与列表数字漂移 | chips 只用接口分面计数，组件测试锁定 `asset+workspace+environment = total` |

## 回滚

- 口径：`deriveScope` 恢复二值 + `skill-listing` 恢复 `{asset, environment}`，工作区入口下线，看板恢复两列。
- 看板：单组件改动，revert 即回到旧布局；接口删字段需同步回滚 server 与 web 类型。

## Definition of Done

1. spec 全部 Scenario 可手工复验；看板与折叠入口有组件测试
2. `npm test`、`npm run typecheck`、后端 `npm run build`、前端 `vite build` 全绿
3. 实机核对：资产 34、工作区 69、环境 346，三者合计 449
4. 无新增 `any` / `@ts-ignore`；`node scripts/privacy-check.mjs` 退出码 0
