# Qoder 派单卡 · 批次 2（T7–T8 装配数据层）

> 基线：`main` @ `08f64f7`，工作区干净。T1–T4 已完成。
> 基线质量：后端 1493 passed + 2 skipped；前端 743 passed；双端 tsc 0。
> 铁律：不 push、不 amend、不 reset；TDD；一个任务一个 commit；提交前隐私终检 0 命中。

## 0. 本轮范围

只做 **T7 装配数据层** 与 **T8 工具装载画像**。**不做 T9 的装配视图 UI**，不改前端。
做完即停，更新 `tasks.md` 的 T7、T8 勾选，不改 `HANDOFF.md`。

## 1. 必读

1. `设计文档/changes/redesign-asset-lifecycle/specs/asset-lifecycle.spec.md` —— **C 节（装配视图）**
2. `设计文档/changes/redesign-asset-lifecycle/tasks.md` —— T7、T8
3. `设计文档/changes/redesign-asset-lifecycle/proposal.md` —— 决策 6–8
4. `src/core/diagnosis-evidence.ts` —— `estimateTokens` 的口径
5. `src/core/adapters/base.ts`、`registry.ts`、各适配器 —— 现有 5 个内置适配器
6. `src/server/routes/assets.ts`、`distribution-tools.ts` —— 现有清单与矩阵口径

## 2. 六层定义与数据来源（硬性，先照这个做）

固定顺序，不可变：

| key | 中文 | 装载 | 数据来源 | token 估算对象 |
|---|---|---|---|---|
| `identity` | 身份 | 常驻 | 类别 `identity` 的资产 | 正文 |
| `memory` | 记忆 | 常驻 | 类别 `memory` 的资产；区分文件型/云端型 | 正文；云端型为 `null` |
| `catalog` | 能力目录 | 常驻 | 技能的名称 + 描述（不含正文） | 名称 + 描述 |
| `tools` | 工具目录 | 常驻 | 类别 `mcp` 的服务器/工具清单 | 名称 + 描述 |
| `body` | 按需正文 | 按需 | 技能正文、规则正文 | 正文 |
| `deep` | 深度资源 | 按需 | 技能的 `references/`、`scripts/`、`assets/` | 资源内容；拿不到则 `null` |

约束：

- 层顺序固定，不因数据多少变化，不提供排序。
- 估算不出来一律 `null`，界面以后显示「—」；**不得用 0 冒充**。
- `/api/assembly` 请求内**不调用 LLM**、**不做全量重扫**；复用现有资产/技能清单缓存。1000 个资产下 P95 < 500ms。

## 3. 接口契约（新增）

`GET /api/assembly?tool=<id>`，`tool` 省略或 `vault` 表示「我的资产箱」。

```ts
type AssemblyLayerKey = 'identity' | 'memory' | 'catalog' | 'tools' | 'body' | 'deep';
type LayerSupport = 'supported' | 'unsupported' | 'unknown';
type LayerMode = 'always' | 'on-demand';

interface AssemblyItem {
  id: string;
  name: string;
  category: string;
  path?: string;
  tokens: number | null;
}

interface AssemblyLayer {
  key: AssemblyLayerKey;
  label: string;
  mode: LayerMode;
  support: LayerSupport;
  /** support !== 'supported' 时必须给出可读原因 */
  reason?: string;
  count: number;
  tokens: number | null;
  items: AssemblyItem[];
}

interface AssemblyResponse {
  tool: { id: string; name: string };
  layers: AssemblyLayer[];          // 固定六层顺序
  /** 前四层中常驻部分之和；任一层为 null 时不计入 */
  totalAlwaysTokens: number;
  /** 因无法估算而未计入合计的层 key */
  incompleteLayers: AssemblyLayerKey[];
}
```

口径：

- `vault` 视图六层全部按资产箱数据聚合。
- 工具视图只返回**该工具实际装载的条目**，不得用资产箱数据补齐。
- `unsupported` / `unknown` 层：`items` 为空、`tokens` 为 `null`、`count` 为 0，并给出 `reason`。
- `totalAlwaysTokens` 只累加前四层中 `tokens !== null` 的部分；未知层记入 `incompleteLayers`。

## 4. T8 工具装载画像（关键，别再用反推冒充）

新增 `src/core/assembly-profile.ts`：

```ts
interface LayerProfile {
  support: LayerSupport;
  reason?: string;
}
type ToolLayerProfile = Record<AssemblyLayerKey, LayerProfile>;
```

规则：

1. 默认值一律 `unknown`，原因写「该工具未提供此层信息」。
2. 只有拿到**具体证据**才标 `supported`：适配器确实会读写该类别，或适配器文档/实现里有明确机制。
3. 只有确认机制不存在才标 `unsupported`，并写明原因（例如「云端记忆，本机不可读取」）。
4. **不许因为“资产箱里有这个类别”就推断工具支持**；也不许把 `resolveHubItems` 的类型缺失直接判成 `unsupported`（那是当前 `buildSupportMatrix` 的旧问题，本批不要沿用）。
5. 当前内置适配器以 `registerBuiltinAdapters()` 为准（现有 5 个：TRAE CN / Claude Code / Codex / WorkBuddy / Qoder）。**不要虚构第 6 个工具**；未来新增适配器未声明时自动落 `unknown`。
6. 云端记忆：现有适配器若没有云端记忆来源，就不要伪造条目；但画像与测试要支持 `unsupported + reason` 这一形态（spec C4）。
7. 本批不改 `GET /api/distributions/tools` 的既有返回形状；装配画像只服务 `/api/assembly`。

## 5. 测试要求

后端新增/扩展：

- `tests/unit/core/assembly-view.test.ts`
  - 六层顺序固定
  - 前四层常驻合计口径；`null` 层不计入且进 `incompleteLayers`
  - 估算不出来返回 `null` 而不是 0
  - 1000 个资产的构造用例，断言不触发全量重扫与 P95 预算（可测纯函数耗时）
- `tests/unit/core/assembly-profile.test.ts`
  - 现有 5 个适配器逐一断言：未声明层为 `unknown`，且 reason 可读
  - 不出现「资产箱有类别 ⇒ 工具 supported」
  - 云端记忆形态：`unsupported` + 原因，不产生伪造条目
- `tests/unit/server/assembly-route.test.ts`
  - `tool` 省略 = vault；未知工具 id 返回可读错误或 unknown，不 500
  - 响应 JSON 形状与上面契约一致

不新增前端测试；不改前端文件。

## 6. 边界

不要做 T9 UI、不要做 T10–T12、不要改九类职能、不要改诊断/分发写库链路、不要改 `HANDOFF.md`、不要改 spec 的 Scenario。

## 7. 质量门与收尾

后端（仓库根）：

```powershell
node node_modules/vitest/vitest.mjs run
node node_modules/typescript/bin/tsc -b
node node_modules/tsup/dist/cli-default.js
node scripts/privacy-check.mjs
```

前端（`web/`）也要跑一遍，确认未被影响：

```powershell
node node_modules/vitest/vitest.mjs run
node node_modules/typescript/bin/tsc -b
node node_modules/vite/bin/vite.js build
```

收尾：

- 只勾 `tasks.md` 的 T7、T8。
- 一个 commit：`feat: 装配数据层与工具装载三态画像（redesign-asset-lifecycle T7-T8）`
- 回报：commit sha、改动文件、双端测试数、tsc/构建、隐私终检、C1/C2/C3/C7 各一句验证结论、画像中每个适配器的三态结论、任何偏离。

若遇阻（需要 UI、需要改 spec、需要改分发写库、或画像证据不足），停手报告，不要自行扩边界或编造支持关系。
