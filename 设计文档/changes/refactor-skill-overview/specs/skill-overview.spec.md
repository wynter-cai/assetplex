# skill-overview.spec.md：技能资产口径与全貌看板

> capability: 技能资产口径（asset / workspace / environment）与技能页全貌看板
> 变更: refactor-skill-overview
> 取代: refactor-skill-asset-first-view 的「定义」节（资产含项目级技能）

## 定义

| 口径 | 判定 | 本机当期实测 |
|------|------|--------------|
| **资产 asset** | `inLibrary === true` 或 `origin === 'personal'`（TRAE / WorkBuddy / Qoder 个人目录） | 34（保险箱 34；个人目录未入库 0） |
| **工作区 workspace** | `origin === 'project'` 且未入库 | 69（工作区 A 62 / 工作区 B 4 / 工作区 C 1 / 工作区 D 1 / 工作区 E 1） |
| **环境 environment** | 未入库且出处为 marketplace / plugin / builtin | 346（市场 291 / 插件 38 / 内置 17） |

- 三集合互斥，并集 = 全量盘点（本机 449）
- 条目「是否入库」仍是独立轴，不因口径变化

## Scenario 1：默认资产只含保险箱与个人目录

- **Given** 本机盘点：保险箱 34、个人目录 0、工作区 69、环境 346
- **When** 用户打开技能页（未带筛选，前端请求 `scope=asset`）
- **Then** 页面显示「去重后共 34 个技能」；列表不出现工作区技能；看板 `total = 34`

## Scenario 2：工作区技能可查看、可收藏

- **Given** 存在 69 个未入库的项目级技能
- **When** 用户展开底部「工作区技能 69」
- **Then** 请求 `scope=workspace`，按工作区名分组展示（工作区 A 62、工作区 B 4、工作区 C 1、工作区 D 1、工作区 E 1）；卡片与资产列表同款，可点开详情
- **And When** 用户对其中 1 个点「收藏到我的库」并成功
- **Then** 该条从工作区列表移除，我的库 +1、资产总数 +1、工作区计数 -1，全量合计不变

## Scenario 3：工作区技能不进入资产统计与默认体检

- **Given** 69 个工作区技能未入库
- **When** 用户执行页头「全部体检」或读取看板统计
- **Then** 体检范围为资产 34；看板「资产技能 34 个」不包含工作区；工作区技能不消耗体检预算

## Scenario 4：看板来源 chips 一行展示，无空列

- **Given** 资产 34（我的库 34 / 个人目录 0）、工作区 69、环境 346
- **When** 看板渲染
- **Then** 顶部只出现一行来源 chips：`我的库 34`、`个人目录 0`、`工作区 69`、`本机环境 346`，不再出现「自建 / 平台自带 / 导入」三行左列，也不留空白列
- **And When** 点击「我的库」或「个人目录」
- **Then** 列表按 `status=in` / `status=out` 筛选，chip 呈选中态，再次点击取消
- **And When** 点击「工作区」或「本机环境」
- **Then** 展开底部对应折叠区（不切换资产视图），chip 呈展开态

## Scenario 5：用途单列紧凑展示，「其他」默认折叠

- **Given** 资产按用途分布：AI 集成 13、DevOps/部署 10、其他 4、文档写作 3、编码开发 2、浏览器自动化 1、工作流自动化 1
- **When** 看板渲染用途区
- **Then** 用途为单列行，行序固定；「其他 5」默认收起，行尾有展开控件，展开后列出该类技能且可点开详情

## Scenario 6：零值不展示

- **Given** 某用途分组内全部技能未体检
- **When** 渲染该分组行
- **Then** 只显示 `未体检 N`，不显示「有风险 0 · 需关注 0 · 健康 0」
- **And Given** 分组内既有已体检也有未体检
- **Then** 只显示计数大于 0 的状态项，未体检数大于 0 时照常显示

## Scenario 7：分组行动作收敛到展开区

- **Given** 任意用途分组行未展开
- **When** 渲染折叠态
- **Then** 行内只有：分组名、数量、最近更新日期、体检状态；不出现「诊断本类 / 分发本类」
- **And When** 展开该行
- **Then** 展开区头部出现「诊断本类 / 分发本类」，作用对象为该分组全部技能，行为与现状一致

## Scenario 8：计数同源且三口径闭合

- **Given** 任意筛选、搜索、库状态组合
- **When** 读取看板 chips 与列表 total
- **Then** chips 数字来自接口 `countByStatus / countByScope`，前端不自行累加；`asset + workspace + environment = 全量盘点数`；chips 合计与列表分面不得互相矛盾

## Scenario 9：旧调用零破坏

- **Given** 不带 `scope` 参数的 `GET /api/skills`（既有脚本与测试）
- **When** 请求到达
- **Then** 返回全量 449，行为等同 `scope=all`；响应 `countByScope` 为 `{asset, workspace, environment}` 三值；非法 scope → 400，错误消息沿用既有校验风格

## Scenario 10：环境口径不变

- **Given** 未入库的市场 / 插件 / 内置技能
- **When** 计算口径
- **Then** 仍为 `environment`，不进入 `workspace`；`scope=environment&provenance=marketplace` 仍返回「环境 ∩ 市场安装」

## Scenario 11：分类依据与详情徽章不受影响

- **Given** 条目携带 `provenanceGroup`（self / platform / imported）
- **When** 技能卡片与详情面板渲染
- **Then** 徽章与「来源：xx」展示保持现状；本次只移除看板的三分组行，不移除条目字段

## 非目标（Non-goals）

- 不采集技能调用频次，不引入「高频」排序
- 不自动把工作区技能沉淀进保险箱
- 不改扫描根、去重优先级、同名合并规则
- 不改诊断、分发、AI 归类的执行链路与计费口径
- 不调整其他资产类别（规则 / MCP / 人设 / 智能体等）的视图
