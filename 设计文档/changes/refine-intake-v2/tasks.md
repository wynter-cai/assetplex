# Tasks · refine-intake-v2

> 执行顺序即依赖顺序。T1 是纯文案修正，可先独立提交；T2–T6 为收纳重排；T7 收尾。
> 每个任务完成即本地 commit，不 push。commit 格式见 AGENTS.md §6。

| # | 任务 | 档位 | 完成标准 | 回滚 |
|---|---|---|---|---|
| T1 | 导航与文案修正 | X | 侧栏「分发同步」、装配视角标签与说明；全站「分发分发」0 命中；相关测试断言同步更新 | 单 commit revert |
| T2 | 后端只读 diff-pair 接口 | C | `GET /api/sync/diff-pair` 契约与单测（正常 / 越界 403 / 不存在 404）；不写盘 | 单 commit revert |
| T3 | 入库覆盖前快照 | C | spec 04 四个 Scenario 有测试；复用 `snapshotAssetVersion()`；快照失败只警告不阻断 | 单 commit revert |
| T4 | 展示层资产可读名 | C | 纯函数 `friendlyAssetName(hubTargetPath, tool, category)` + 单测；收纳与装配视图接入；原名降为次要行 | 单 commit revert |
| T5 | 收纳四步重排（盘点 → 结果 → 收纳 → 完成） | S | spec 01 全部 Scenario 有测试；每步都有「上一步」；内容一致的组自动合并；复现用例（190 已在箱内 + 4 组重名）不再死路 | 单 commit revert |
| T6 | 重名决策台（五个动作） | S | spec 02 全部 Scenario 有测试；复用 `DiffView` / `ArbitrationPanel`；合并单入口按类型分流；未配置模型可降级；确认前零写入 | 单 commit revert |
| T7 | 全量验证与浏览器回环 | C | 后端 `npm test`、`npm run typecheck`、`npm run build`；前端 `vitest run`、`tsc -b`、`vite build`；privacy-check 0 命中；1440/800 无横向溢出、控制台 0 error | — |

## 任务拆解要点

### T1 文案
- `web/src/components/layout/nav-items.ts:54` 与文件头注释一起改
- `web/src/pages/Assets.tsx:174-175` 标签 + `aria-label`
- 顺手清 `Distribution.tsx` / `ToolSyncCard.tsx` / `SyncDistribute.tsx` / `AgentDetail.tsx` / `AgentsView.tsx` 里的「分发分发」注释
- 测试断言：`Sidebar.test.tsx`、`Assets.test.tsx`、`Distribution.test.tsx`、`nav-items` 相关
- 注意 `forbidden-terms.test.ts` 现有断言，不要引入新禁用词

### T2 diff-pair
- 两个路径都必须是绝对路径且在 `homedir()` 下，越界 403；任一不存在 404
- 返回结构与 `/sync/diff` 对齐（两侧内容 + 截断标记），前端复用同一个 `DiffView`
- 只读：任何情况下不写盘

### T3 覆盖前快照
- 位置：`src/core/sync-engine.ts` 的 import 路径，`writeHubFile` 之前
- 条件：目标已存在 **且**（`strategy='overwrite'` 或 `strategy='merge'`）
- 先例：`src/server/routes/doctor-fix.ts:105` 的 `snapshotAssetVersion()` 调用
- 同批次同一路径只快照一次（用 Set 去重）
- 入库结果条目加可选 `snapshot?: { version: number }` 与 `snapshotWarning?: string`

### T4 可读名
- 规则：命中 UUID 形态（`[0-9a-f]{8}-…`）→「<类别名> · <工具名> 会话记忆」；其余用文件名去扩展名
- 工具名走 `toolDisplayName()`，不硬编码中文
- 原名放次要行，可复制；`hubTargetPath` 一律不改

### T5 四步重排
- 保留 `IntakeState` 与 `intake-plan.ts` 派生函数，只重排视图层
- 新增组件：`IntakeStepBar`（沿用 `StepIndicator`）、`IntakeScanStep`（与新手引导 `ScanScreen` 同构）、`IntakeResultStep`、`AssetCompositionCard`、`MultiCopyList`、`IntakeCollectStep`、`IntakeDoneStep`、`IntakeBackButton`、`PendingConflictDialog`
- **盘点步直接复用新手引导 `ScanScreen` 的排版与文案**：建议把它的展示层抽成共享组件，两处共用，避免再漂一套
- **文案全部按 spec 01 末尾「文案基线」表落地**，不自行改写；改文案要在 spec 里先改基线表
- **资产构成固定六行**（身份 / 技能 / 记忆 / MCP 工具 / 子智能体 / 其他），顺序固定、0 值也显示，图标走统一图标映射
- **收进拦截**：`PendingConflictDialog` 的触发条件是「存在内容有差异且未决策的组」；三个动作分别是「回去先处理 / 跳过这些，继续收进 / 取消」；选择继续时第 3 步结果必须出现「因未决重名跳过 N 组」
- 「其余 N 组」「已在箱内 N 项」「内容一致 N 组」的折叠状态放组件内 state，不进 `IntakeState`
- **死路修复**：底部行动条按「有可收进项 → 收进 N 项 / 无但有未决差异组 → 先处理 N 组重名 / 都无 → 重新盘点」三分支派生，禁止出现无按钮分支
- **上一步**：第 2/3/4 步都有；第 3 步写入进行中禁用
- **完成步**：三个并列出口 `/assets`、`/diagnosis`、`/distribution`；回退降为文字链

### T6 决策台
- 组件：`ConflictDecision`（替代现有 `ConflictGroupCard` 的决策区，卡片外壳保留）
- 一致性判定：按 `contentHash` 分组，全部相同直接判「已自动合并」，不进决策台
- 状态机：`undecided → diff-open → action-chosen（overwrite/merge/skip）→ draft-confirmed`
- 合并单入口的分流规则写成纯函数 `mergePlanFor(category, hubTargetPath)` → `'ai' | 'rule'`，可单测
- AI 分支调 `api.arbitrate()`，草案进可编辑 `Textarea`；模型未配置或输出非法 → 退回 `mergeFile` 规则合并并标注
- `strategy='merge'` 时，未采纳草案则显式不传 `mergeDraft`（走机械合并）
- 两版都留：显示最终文件名并允许逐个改名，复用 `suffixedPath()`
