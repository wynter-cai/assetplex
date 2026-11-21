# 派单卡：redesign-identity-workbench T1-T6（后端批次）

> 直接粘给新窗口的 AI。它不知道本轮对话，所有上下文都在这张卡和 HANDOFF 里。

## 你的任务

接手 AssetPlex 身份工作台的后端批次，只做 T1–T6。设计已定稿并获维护者批准，不需要再讨论方案，直接 TDD 实施。

## 开工前必读（按顺序）

1. `HANDOFF.md` 第 5 节「2026-11-21 身份工作台」+ 第 6 节环境坑
2. `AGENTS.md`（铁律：SDD、TDD、类型安全、提交与隐私）
3. `设计文档/changes/redesign-identity-workbench/proposal.md`
4. `设计文档/changes/redesign-identity-workbench/specs/identity-workbench.spec.md`
5. `设计文档/changes/redesign-identity-workbench/specs/identity-diagnosis-prompt.spec.md`
6. `设计文档/changes/redesign-identity-workbench/tasks.md`（T1–T6 是本次范围）
7. `设计文档/changes/redesign-identity-workbench/api-contract.ts`
8. `设计文档/changes/redesign-identity-workbench/prompt-design.md`（§3–§4 是提示词事实源）
9. `.trae/schedule/queue.md` 与 `.trae/schedule/decisions.md`

## 范围（硬边界）

开工前先做 T0：把本轮设计产物（`设计文档/changes/redesign-identity-workbench/` 全部文件 + `设计文档/prototypes/identity-workbench-prototype.html`）作为一个 `docs:` commit 提交，让工作区干净；同样要跑隐私终检、不 push。

做：T1 契约落地、T2 版本存储、T3 主档案解析、T4 提示词拼装、T5 身份文档与版本路由、T6 诊断配置与预览路由。

不做：

- 不碰前端 UI（T1 只允许改 `web/src/types/api.ts` 这类类型文件）
- 不启动 T7 及以后
- 不改扫描器、同步引擎、技能/智能体视图
- 不 push，不 tag，不发布

时间到或 T6 做完就停，不要为了填满时间往下做。

## 执行纪律

- 严格 Red→Green→Refactor：先写失败测试，再写最少实现
- 禁止 `any` / `@ts-ignore`；公共函数显式返回类型
- 单文件 ≤300 行，单函数 ≤50 行
- 先跑一次后端基线（HANDOFF 的 1382+1 停在 11-18，已过期，以实跑为准），数字写进台账
- 每完成一个任务：跑相关测试 + `tsc -b`，更新 `queue.md` 该行状态为「跑着/待验收」并附证据
- 槽末（或 T6 完成）跑一次后端全量 + tsc + tsup 构建

## 提交规则（已授权）

- 允许本地 commit，一个任务一个 commit，禁止 push
- 提交前必须跑 `node scripts/privacy-check.mjs`，退出码 0 才提交
- 只 `git add` 本任务相关文件，禁用 `git add -A`
- 格式：`feat: <中文描述>（redesign-identity-workbench T<n>）`
- PowerShell 5.1：多行 commit message 用 here-string `$msg = @'...'@; git commit -m $msg`

## 遇到要拍板的事

不要停住等人，也不要静默替维护者决定：

1. 把问题、两个选项、你的推荐写进 `.trae/schedule/decisions.md`
2. 在 `queue.md` 对应行标注「跑着（等你定：X）」
3. 跳到下一个不依赖它、状态为「待排」的任务继续
4. 如果所有剩余任务都被它挡住，停下来写交班

## 台账与交班

- 每任务回写 `queue.md`：状态 + 证据（测试文件、通过数、commit hash）
- 槽末写 `.trae/schedule/reports/2026-11-21-身份工作台-T1-T6.md`，只写：
  - 干了什么（≤3 行）
  - 产物路径与 commit
  - 等你拍板（≤3）
  - 出事/风险（≤2）
- 更新 `HANDOFF.md` 第 5 节的当前进度与本批次状态

## 排班与台账

按 `night-shift` skill 的流程执行：只从 `queue.md` 的「待排」取活，一块干完就回写状态与证据，再取下一块；槽末交班。本卡已把范围、边界和回报格式写死，与 skill 冲突时以本卡为准。

本批是后端，不涉及界面。等做到 T9 以后的前端任务时，按 spec Requirement 9 校验字号与底栏换行（正文 14 / 次要 13 / 标注不小于 12 / 卡片标题 16 / 页面标题 24，抽屉 ≥640px，底栏按钮不换行），不需要额外 skill。

## 完成回报格式

三行以内说清：做了什么、测试与提交证据、卡在哪。不要复述方案，不要贴大段日志。
