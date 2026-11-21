/**
 * 身份工作台的状态推导（redesign-identity-workbench T9/T17/T18）
 *
 * 全部为纯函数：页面只渲染结果，不就地 if/else 拼状态，便于单测与口径统一。
 */

export type IdentityHealth = 'unknown' | 'healthy' | 'needs-attention' | 'at-risk' | 'stale';

/** 上次诊断摘要（存浏览器 localStorage，见 identity-prefs） */
export interface LastDiagnosis {
  generatedAt: string;
  overall: 'healthy' | 'needs-attention' | 'at-risk';
  suggestionCount: number;
  /** 诊断时文档的 lastModifiedAt：与当前不一致即视为结论过期 */
  docLastModifiedAt: string;
}

/** 健康态：未诊断 / 健康 / 需关注 / 有风险 / 待复检 */
export function deriveHealth(
  last: LastDiagnosis | null,
  docLastModifiedAt: string,
): IdentityHealth {
  if (last === null) return 'unknown';
  if (last.docLastModifiedAt !== docLastModifiedAt) return 'stale';
  return last.overall;
}

export interface HealthMeta {
  label: string;
  tone: 'ok' | 'warn' | 'danger' | 'muted';
  note: string;
}

export function describeHealth(health: IdentityHealth, suggestionCount: number): HealthMeta {
  switch (health) {
    case 'healthy':
      return { label: '健康', tone: 'ok', note: '没有需要处理的问题' };
    case 'needs-attention':
      return { label: '需关注', tone: 'warn', note: `${suggestionCount} 个建议待处理` };
    case 'at-risk':
      return { label: '有风险', tone: 'danger', note: `${suggestionCount} 个高风险建议` };
    case 'stale':
      return { label: '待复检', tone: 'warn', note: '正文在上次诊断后有变更，建议重新诊断' };
    case 'unknown':
      return { label: '未诊断', tone: 'muted', note: '还没有诊断过这份档案' };
  }
}

export interface NextAction {
  kind: 'diagnose' | 'distribute';
  label: string;
  primary: boolean;
}

/**
 * 页头唯一主按钮（spec Requirement 8.1）
 *
 * - 健康且全部工具最新：降级为次要「重新诊断」
 * - 健康但有工具落后：主按钮「分发到 N 个工具」
 * - 其余（未诊断 / 需关注 / 待复检）：主按钮「AI 深度诊断」
 */
export function nextAction(input: { health: IdentityHealth; pending: number }): NextAction {
  if (input.health === 'healthy' && input.pending === 0) {
    return { kind: 'diagnose', label: '重新诊断', primary: false };
  }
  if (input.health === 'healthy' && input.pending > 0) {
    return { kind: 'distribute', label: `分发到 ${input.pending} 个工具`, primary: true };
  }
  return { kind: 'diagnose', label: 'AI 深度诊断', primary: true };
}

/** 右栏落后工具说明；没有落后时给出确定结论，不写空话 */
export function outdatedToolsText(
  tools: ReadonlyArray<{ toolName: string; outdated: boolean }>,
): string {
  const names = tools.filter((tool) => tool.outdated).map((tool) => tool.toolName);
  if (names.length === 0) return '全部工具都是当前版本';
  return `${names.join('、')} 还是旧版`;
}
