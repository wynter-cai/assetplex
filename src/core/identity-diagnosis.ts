/**
 * 身份诊断配置（redesign-identity-workbench T6）
 *
 * 配置 = 启用规则 + 诊断偏好 + 预算；规则可开关但安全规则（SEC-*）不可关闭，
 * 偏好只影响关注度与措辞（长度上限 600 字），规则与偏好指纹随报告披露。
 *
 * spec: 设计文档/changes/redesign-identity-workbench/specs/identity-diagnosis-prompt.spec.md
 * 预置文案事实源：prompt-design.md §6
 */

import { createHash } from 'node:crypto';
import { ruleAppliesToKind } from './diagnosis-static.js';
import type {
  DiagnosisConfig,
  DiagnosisConfigDefaults,
  DiagnosisPreset,
  DiagnosisRule,
  DiagnosisRuleOption,
  DiagnosisRuleSet,
  DiagnosisSuggestion,
  IdentityForm,
  RuleFinding,
} from './types.js';

/**
 * 身份档案单次发送字符预算（整条 user 消息口径，含规则块、偏好块与正文）。
 * 正文上限 IDENTITY_DOC_CHAR_LIMIT=6000，另有规则块 / 偏好块 / 行号等约 2-3k 拼装开销，
 * 预算必须覆盖「正文上限 + 拼装开销」，否则正文稍长的档案会被静默跳过 AI 诊断。
 */
export const IDENTITY_CHAR_BUDGET = 10000;

/** 偏好文本上限 */
export const PREFERENCE_MAX_CHARS = 600;

/** 安全规则前缀：不可关闭、不可从用户规则文件删除 */
const LOCKED_RULE_PREFIX = 'SEC-';

export const IDENTITY_DEFAULT_PREFERENCE = [
  '优先关注三件事：① 角色与受众是否具体到能指导行为；② 语气、边界、成功标准是否可验证；③ 是否混入了只在某个项目成立的信息。',
  '不要建议扩充篇幅；能删且不影响行为的行，建议删除。',
  '给出的改法要能被直接粘贴，不要写「建议更清晰」这类空话。',
].join('\n');

export const IDENTITY_STRICT_PREFERENCE = [
  '按最严格口径检查：任何无法被第三方验证的表述都算不合格；否定型约束必须配越界替代动作；成功标准必须可数。',
  '对含糊词（专业、高效、适当、尽量、必要时）逐处报出，并给出替换文本。',
  '宁可多报，也不要漏掉会导致行为漂移的表述。',
].join('\n');

export const IDENTITY_LIGHT_PREFERENCE = [
  '只看两类问题：会让 agent 做错事的（角色缺失、边界缺失、口径冲突），以及会泄密的（密钥、内网地址、真实客户名）。',
  '写法偏好类问题不要报；不要建议改结构或扩写。',
].join('\n');

export const IDENTITY_PRESETS: DiagnosisPreset[] = [
  { id: 'default', label: '默认', preference: IDENTITY_DEFAULT_PREFERENCE },
  { id: 'strict', label: '严格', preference: IDENTITY_STRICT_PREFERENCE },
  { id: 'light', label: '轻量', preference: IDENTITY_LIGHT_PREFERENCE },
];

/** 安全规则判定：SEC-* 即使在用户规则文件里被删除也仍然生效 */
export function isSecurityRuleId(ruleId: string): boolean {
  return ruleId.startsWith(LOCKED_RULE_PREFIX);
}

/** 适用于身份的规则：identity 类别 + appliesTo 含 identity 的跨资产规则；给 form 时只留该形态与通用规则 */
export function applicableIdentityRules(ruleSet: DiagnosisRuleSet, form?: IdentityForm): DiagnosisRule[] {
  return ruleSet.rules.filter(
    (rule) =>
      ruleAppliesToKind(rule, 'identity') && (form === undefined || rule.form === 'universal' || rule.form === form),
  );
}

export interface RuleOriginInfo {
  origin: 'builtin' | 'user';
  overridesBuiltin: boolean;
}

export interface BuildDefaultsOptions {
  /** 用户规则来源（来自规则合并层）；缺省全部按内置处理 */
  origins?: Map<string, RuleOriginInfo>;
  /** 形态判定结果；给定时只展示该形态适用的语义规则 */
  form?: IdentityForm;
}

/** 默认配置：本形态适用规则全部启用、默认预设偏好、默认预算 */
export function buildDiagnosisConfigDefaults(
  ruleSet: DiagnosisRuleSet,
  options: BuildDefaultsOptions = {},
): DiagnosisConfigDefaults {
  const applicable = applicableIdentityRules(ruleSet, options.form);
  const rules: DiagnosisRuleOption[] = applicable.map((rule) => {
    const origin = options.origins?.get(rule.id);
    return {
      id: rule.id,
      severity: rule.severity,
      mode: rule.mode,
      form: rule.form,
      category: rule.category,
      signal: rule.signal,
      recommendation: rule.recommendation,
      origin: origin?.origin ?? 'builtin',
      overridesBuiltin: origin?.overridesBuiltin ?? false,
      lockable: !isSecurityRuleId(rule.id),
    };
  });
  return {
    rules,
    presets: IDENTITY_PRESETS,
    config: {
      enabledRuleIds: rules.map((rule) => rule.id),
      preference: IDENTITY_DEFAULT_PREFERENCE,
      presetId: 'default',
      charBudget: IDENTITY_CHAR_BUDGET,
    },
    counts: {
      builtin: rules.filter((rule) => rule.origin === 'builtin').length,
      user: rules.filter((rule) => rule.origin === 'user').length,
      llm: rules.filter((rule) => rule.mode === 'llm').length,
      static: rules.filter((rule) => rule.mode === 'static').length,
      locked: rules.filter((rule) => !rule.lockable).length,
    },
  };
}

export type ConfigValidation = { ok: true; config: DiagnosisConfig } | { ok: false; error: string };

const PRESET_IDS = ['default', 'strict', 'light'] as const;

function parseBudget(raw: unknown): number {
  if (typeof raw === 'number' && Number.isInteger(raw) && raw >= 500 && raw <= 20_000) return raw;
  return IDENTITY_CHAR_BUDGET;
}

/**
 * 校验并归一化配置：
 * - 未知 / 不适用规则编号忽略，SEC-* 强制保留；
 * - 全部可关闭规则被关闭 → 拒绝（不出现「0 条规则 → 健康」）；
 * - 偏好上限 600 字。
 */
export function validateDiagnosisConfig(
  raw: unknown,
  ruleSet: DiagnosisRuleSet,
  form?: IdentityForm,
): ConfigValidation {
  if (typeof raw !== 'object' || raw === null) return { ok: false, error: 'config 必须是 JSON 对象' };
  const p = raw as Record<string, unknown>;

  const applicable = applicableIdentityRules(ruleSet, form);
  const applicableIds = new Set(applicable.map((rule) => rule.id));
  const lockedIds = applicable.filter((rule) => isSecurityRuleId(rule.id)).map((rule) => rule.id);

  if (!Array.isArray(p['enabledRuleIds'])) return { ok: false, error: 'enabledRuleIds 必须是数组' };
  const requested = new Set(
    p['enabledRuleIds'].filter((id): id is string => typeof id === 'string' && applicableIds.has(id)),
  );
  for (const id of lockedIds) requested.add(id);

  const closeable = applicable.filter((rule) => !isSecurityRuleId(rule.id)).map((rule) => rule.id);
  if (closeable.length > 0 && closeable.every((id) => !requested.has(id))) {
    return { ok: false, error: '至少保留一条规则：不能关闭全部可关闭规则' };
  }

  if (p['preference'] !== undefined && typeof p['preference'] !== 'string') {
    return { ok: false, error: 'preference 必须是字符串' };
  }
  const preference = typeof p['preference'] === 'string' ? p['preference'] : '';
  if (preference.length > PREFERENCE_MAX_CHARS) {
    return {
      ok: false,
      error: `诊断偏好最多 ${PREFERENCE_MAX_CHARS} 字（当前 ${preference.length} 字）`,
    };
  }

  const rawPreset = p['presetId'];
  const presetId =
    typeof rawPreset === 'string' && (PRESET_IDS as readonly string[]).includes(rawPreset)
      ? (rawPreset as (typeof PRESET_IDS)[number])
      : 'custom';

  return {
    ok: true,
    config: {
      enabledRuleIds: applicable.filter((rule) => requested.has(rule.id)).map((rule) => rule.id),
      preference,
      presetId,
      charBudget: parseBudget(p['charBudget']),
    },
  };
}

/** 本次启用的规则（保持规则集顺序） */
export function enabledIdentityRules(
  ruleSet: DiagnosisRuleSet,
  config: DiagnosisConfig,
  form?: IdentityForm,
): DiagnosisRule[] {
  const enabled = new Set(config.enabledRuleIds);
  return applicableIdentityRules(ruleSet, form).filter(
    (rule) => enabled.has(rule.id) || isSecurityRuleId(rule.id),
  );
}

/** 被用户关闭的规则编号（安全规则永不出现） */
export function skippedIdentityRuleIds(
  ruleSet: DiagnosisRuleSet,
  config: DiagnosisConfig,
  form?: IdentityForm,
): string[] {
  const enabled = new Set(config.enabledRuleIds);
  return applicableIdentityRules(ruleSet, form)
    .filter((rule) => !isSecurityRuleId(rule.id) && !enabled.has(rule.id))
    .map((rule) => rule.id);
}

export function hashPreference(preference: string): string {
  return createHash('sha256').update(preference, 'utf-8').digest('hex').slice(0, 16);
}

/** 规则、形态与偏好指纹：任一项变化，上次结论过期、缓存失效 */
export function configFingerprint(
  ruleSetVersion: string,
  enabledRuleIds: string[],
  preference: string,
  form?: IdentityForm,
): string {
  const canonical = [
    ruleSetVersion,
    form ?? '',
    [...enabledRuleIds].sort().join(','),
    hashPreference(preference),
  ].join('\u0000');
  return createHash('sha256').update(canonical, 'utf-8').digest('hex').slice(0, 32);
}

/** 报告 id：配置指纹 + 正文 + 生成时间，便于回归比对 */
export function identityReportId(fingerprint: string, contentHash: string, generatedAt: string): string {
  return createHash('sha256').update([fingerprint, contentHash, generatedAt].join('\u0000'), 'utf-8').digest('hex').slice(0, 16);
}

/** finding → 前端建议（置信度只暴露高 / 中，low 归为中） */
export function suggestionFromFinding(finding: RuleFinding): DiagnosisSuggestion {
  return {
    id: finding.id,
    ruleId: finding.ruleId,
    severity: finding.severity,
    confidence: finding.confidence === 'high' ? 'high' : 'medium',
    title: finding.title,
    finding: finding.finding,
    impact: finding.impact,
    suggestion: finding.suggestion,
    evidence: finding.evidence.map((evidence) => ({
      ...(evidence.line === null ? {} : { line: evidence.line }),
      snippet: evidence.snippet,
    })),
    ...(finding.patch === undefined ? {} : { patch: finding.patch }),
    ...(finding.insufficientEvidence ? { insufficientEvidence: true } : {}),
  };
}
