/**
 * 精简人设诊断规则 · API 契约（规格用，不被运行时引用）
 *
 * 变更：trim-identity-diagnosis-rules
 * 说明：本文件只描述前后端约定，实现以 src/core/types.ts 与 web/src/types/api.ts 为准。
 * 兼容策略：字段只增不改；旧字段（counts.builtin）保留，但前端不再用它的总数做展示。
 */

/** 身份档案形态：AI 是谁 / 主人是谁 */
export type IdentityForm = 'persona' | 'user-profile';

/** 规则适用形态；本地规则对所有形态生效 */
export type DiagnosisRuleForm = IdentityForm | 'universal';

/** 形态判定来源 */
export type IdentityFormSource = 'declared' | 'heuristic' | 'manual';

export interface DiagnosisRuleContract {
  /** 新语义规则用 P-01…P-04 / U-01…U-04；本地规则沿用 ID-07/08/09、SEC-*、STL-*、VAG-01、DUP-01 */
  id: string;
  form: DiagnosisRuleForm;
  category: 'identity' | 'security' | 'cross';
  mode: 'static' | 'llm';
  severity: 'high' | 'medium' | 'low';
  /** 判定信号（一句话） */
  signal: string;
  /** 最小改法（一句话） */
  recommendation: string;
  origin: 'builtin' | 'user';
  overridesBuiltin: boolean;
  lockable: boolean;
}

/** GET /api/identity/diagnosis/config 的响应（在现有结构上新增 form 相关字段） */
export interface IdentityDiagnosisConfigResponse {
  detectedForm: IdentityForm;
  detectedBy: IdentityFormSource;
  /** 可读依据，例如「未出现『你是』类陈述」；用于界面披露，不展示规则编号串 */
  detectedReason: string;
  defaults: {
    /** 只含当前形态适用的 AI 规则 + 全部本地规则，共 13 条 */
    rules: DiagnosisRuleContract[];
    presets: Array<{ id: 'default' | 'light' | 'strict'; label: string; preference: string }>;
    /** llm=4、static=9；builtin 仅作兼容保留，前端展示改用 llm + static */
    counts: { builtin: number; user: number; llm: number; static: number; locked: number };
  };
  config: {
    enabledRuleIds: string[];
    preference: string;
    presetId: string;
    /** 整条 user 消息预算，默认 10000 */
    charBudget: number;
  };
  rulesVersion: string;
}

/** POST /preview 与 /run 请求体新增形态覆盖（缺省走声明 / 自动判定） */
export interface IdentityDiagnosisFormOverride {
  form?: IdentityForm;
}

/** /run 结果新增形态披露（与 detection 一致），其余字段不变 */
export interface IdentityDiagnosisFormDisclosure {
  detectedForm: IdentityForm;
  detectedBy: IdentityFormSource;
  detectedReason: string;
}

/**
 * 前端展示口径（不是接口字段，供实现对照）：
 * - 主文案：「AI 语义 4 条 · 本地 9 条」，合计 13；
 * - 折叠区优先渲染 form 命中的 AI 规则；
 * - 条数文案取 defaults.counts，不受折叠影响；
 * - 不得再出现「内置 16 条」。
 */
