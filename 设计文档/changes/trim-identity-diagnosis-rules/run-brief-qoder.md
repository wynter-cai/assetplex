# Qoder 派单卡：人设诊断收尾（trim-identity-diagnosis-rules T6–T8 + T10）

> 基线：`main` @ `05179f6`，工作区干净。不要 push，不要动其他 change。
> 开工前必读：`AGENTS.md`、`HANDOFF.md` §0、本目录 `proposal.md` / `specs/identity-diagnosis-rules.spec.md` / `tasks.md`。

## 已完成（不要重做）

T1–T5、T9、T11、T12 已实现并提交：
`1b8ef08`（规则集/形态判定/提示词）、`62711fe`（诊断设置按形态展示）。
当前基线：后端 1481 passed + 2 skipped，前端 729 passed，双端 tsc 0。

## 待做

| 任务 | 要做什么 | 验收 |
|---|---|---|
| T6 | 正文被截断时返回**未发送的节名**；命中保密类措辞且落在被截断段时，提示「保密底线可能未被检查」，不得返回「全部通过」 | 单测覆盖：超预算正文、保密措辞在被截断段、未截断不误报 |
| T7 | 中英混写重复判定：同一含义的中英文双写识别为重复表述并给合并建议；仅单语不误报、不重复计数 | 单测三类：同义双写命中、仅中文不报、仅英文不报 |
| T8 | 评测集新增「保密底线位置」「中英混写」两例；跑改前/改后基线，记录 precision、recall、耗时到 `eval/baseline-2026-11-29.md` | `IDENTITY_EVAL=1` 跑通；precision ≥70%、recall ≥60% |
| T10 | 文档回写：规则集版本号、prompt-design 形态章节、验收记录、HANDOFF 当前进度 | 路径可查；隐私终检 0 命中 |

## 边界（越界即停手上报）

- 不改静态规则实现，只改「是否进提示词 / 是否披露」
- 不动分发链路与写库链路
- 不改已有 30 条评测样本的语义，只新增
- 不改前端 UI（本轮只做后端与评测）

## TDD 与命令（PowerShell 5.1，禁 npx / `&&`）

1. 先写失败用例，再写实现
2. 后端相关用例：`node node_modules/vitest/vitest.mjs run tests/unit/core/...`
3. 收尾全量：`npm test`、`npm run typecheck`、`npm run build`
4. 提交前：`node scripts/privacy-check.mjs`，退出码必须为 0
5. 每个 T 一个 commit，格式：`feat: <中文描述>（trim-identity-diagnosis-rules T6）`

## 已知偏差（不要自行改）

深诊单次实测 60–110s，未达 R4.2 的 <60s；`reasoning_effort` 已用 medium，再降速只能换 low 档，属产品取舍，需要时先上报，不要擅自改。

## 完成后回报

- 每个 T 的 commit SHA 与改动文件
- 后端/前端测试数字、tsc 与构建结果、隐私终检结果
- T8 基线的 precision / recall / 耗时
- 未决问题（如有）
