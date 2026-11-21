/**
 * redesign-identity-workbench 的 API 契约（实现前先对齐，前端与后端共用）
 *
 * 约定：
 * - 所有路径均为 Hub 相对路径（如 identity/profile.md），不接受绝对路径。
 * - 版本号为单调递增整数；回退也生成新版本号，不覆盖历史。
 * - 诊断配置参与指纹计算；指纹变化视为上次结论过期。
 */

// ── 身份档案 ────────────────────────────────────────────────

export interface IdentityDoc {
  /** 主档案 Hub 相对路径 */
  hubPath: string;
  /** 展示名（默认取文件标题，缺失时取文件名） */
  name: string;
  /** Markdown 正文 */
  content: string;
  /** 行数 / 字符数（成本披露用） */
  lines: number;
  chars: number;
  lastModifiedAt: string;
  /** 当前版本号 */
  currentVersion: number;
  /** 同目录下的补充来源，不参与默认诊断 */
  supplements: IdentitySupplement[];
}

export interface IdentitySupplement {
  hubPath: string;
  sourceTool: string;
  importedAt: string;
  chars: number;
}

// ── 版本 ───────────────────────────────────────────────────

export type IdentityVersionOrigin = 'manual' | 'diagnosis-apply' | 'restore' | 'import';

export interface IdentityVersion {
  version: number;
  createdAt: string;
  origin: IdentityVersionOrigin;
  /** 人话摘要，如「AI 诊断采纳 2 条」「手动编辑」「回退自 v2」 */
  summary: string;
  /** 生成该版本的诊断报告 id（仅 diagnosis-apply 有） */
  reportId?: string;
  /** 回退来源版本号（仅 restore 有） */
  restoredFrom?: number;
  chars: number;
}

export interface IdentityVersionList {
  currentVersion: number;
  versions: IdentityVersion[];
  /** 保留上限，用于在历史列表里说明「只保留最近 N 版」 */
  retain: number;
}

export interface IdentityVersionDetail extends IdentityVersion {
  content: string;
  /** 与当前版本的统一 diff（前端渲染用） */
  diffFromCurrent?: string;
}

// ── 诊断配置 ───────────────────────────────────────────────

export type DiagnosisRuleMode = 'static' | 'llm';
export type DiagnosisSeverity = 'high' | 'medium' | 'low';

export interface DiagnosisRuleOption {
  id: string;
  severity: DiagnosisSeverity;
  mode: DiagnosisRuleMode;
  category: string;
  /** 判定信号（一句话） */
  signal: string;
  /** 建议改法（一句话） */
  recommendation: string;
  origin: 'builtin' | 'user';
  overridesBuiltin: boolean;
  /** 安全规则不可关闭 */
  lockable: boolean;
}

export interface DiagnosisPreset {
  id: 'default' | 'strict' | 'light';
  label: string;
  preference: string;
}

export interface DiagnosisConfig {
  /** 生效规则编号；未列出的可关闭规则视为关闭 */
  enabledRuleIds: string[];
  /** 诊断偏好文本；空串表示无偏好 */
  preference: string;
  /** 命中的预设；用户手改后为 custom */
  presetId: DiagnosisPreset['id'] | 'custom';
  /** 单次字符预算 */
  charBudget: number;
}

export interface DiagnosisConfigDefaults {
  rules: DiagnosisRuleOption[];
  presets: DiagnosisPreset[];
  config: DiagnosisConfig;
  /** 实际生效的拆分统计 */
  counts: {
    builtin: number;
    user: number;
    llm: number;
    static: number;
    locked: number;
  };
}

// ── 提示词预览（零成本，不调用模型） ──────────────────────

export interface PromptPreviewRequest {
  config: DiagnosisConfig;
}

export interface PromptSegment {
  layer: 'L0' | 'L1' | 'L2' | 'DOC';
  label: string;
  editable: boolean;
  text: string;
}

export interface PromptPreviewResponse {
  segments: PromptSegment[];
  /** 拼装后的完整 system / user，与实际请求逐字一致 */
  system: string;
  user: string;
  sentChars: number;
  model: string;
  /** 是否发送全文（超过预算时按节截断） */
  fullDocument: boolean;
  truncatedSections?: string[];
}

// ── 诊断运行 ───────────────────────────────────────────────

export interface DiagnosisRunRequest {
  hubPath: string;
  config: DiagnosisConfig;
  /** 上次报告 id；用于「同配置复用」判定 */
  previousReportId?: string;
  /** 忽略缓存，强制重跑 */
  force?: boolean;
}

export interface DiagnosisEvidence {
  line?: number;
  snippet: string;
}

export interface DiagnosisSuggestion {
  id: string;
  ruleId: string;
  severity: DiagnosisSeverity;
  confidence: 'high' | 'medium';
  title: string;
  finding: string;
  impact: string;
  suggestion: string;
  evidence: DiagnosisEvidence[];
  /** 原文 → 建议后的替换对，供前端 diff 与一键采纳 */
  patch?: { before: string; after: string };
  /** 证据不足时不得以确定语气呈现 */
  insufficientEvidence?: boolean;
}

export interface DiagnosisRunResult {
  reportId: string;
  overall: 'healthy' | 'needs-attention' | 'at-risk';
  mechanicalOnly: boolean;
  suggestions: DiagnosisSuggestion[];
  /** 被跳过的规则（用户关闭） */
  skippedRuleIds: string[];
  /** 模型非法输出被丢弃的条数 */
  rejectedCount: number;
  disclosure: {
    rulesVersion: string;
    preferenceHash: string;
    rulesFingerprint: string;
    model: string;
    sentChars: number;
    fullDocument: boolean;
    generatedAt: string;
    cached: boolean;
  };
}

// ── 采纳与应用 ─────────────────────────────────────────────

export interface ApplySuggestionsRequest {
  hubPath: string;
  reportId: string;
  /** 采纳的建议 id 列表，按顺序应用 patch */
  suggestionIds: string[];
  /** 用户可能在建议文本上二次编辑 */
  overrides?: Array<{ suggestionId: string; after: string }>;
}

export interface ApplySuggestionsResponse {
  version: IdentityVersion;
  content: string;
  /** 供 undo 使用 */
  undoToken: string;
  /** 应用后仍有未分发工具 */
  pendingDistribution: number;
}

export interface UndoResponse {
  restoredVersion: number;
  content: string;
}

// ── 回退 ───────────────────────────────────────────────────

export interface RestoreVersionRequest {
  hubPath: string;
  version: number;
}

export interface RestoreVersionResponse {
  version: IdentityVersion;
  content: string;
  pendingDistribution: number;
}

// ── 分发对账 ───────────────────────────────────────────────

export interface DistributionTarget {
  toolId: string;
  toolName: string;
  /** 该工具当前持有的版本；从未同步为 null */
  installedVersion: number | null;
  lastSyncedAt: string | null;
  /** 是否落后于当前版本 */
  outdated: boolean;
  supported: boolean;
}

export interface DistributionOverview {
  currentVersion: number;
  targets: DistributionTarget[];
  /** 落后工具数，用于页头待办角标 */
  pending: number;
}

export interface DistributeRequest {
  hubPath: string;
  version: number;
  toolIds: string[];
}

export interface DistributeResult {
  toolId: string;
  ok: boolean;
  message?: string;
  syncedVersion?: number;
}
