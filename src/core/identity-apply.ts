/**
 * 身份诊断报告留档与采纳应用（redesign-identity-workbench T7）
 *
 * - 报告：run 返回的 suggestions 连同 reportId 落盘，apply 按 id 取回，不重跑模型；
 * - 采纳：按用户勾选顺序逐条替换原文（before 必须逐字命中），先应用先生效；
 * - 失败如实报告：原文已变化 / 条目不存在 / 该条没有可替换片段，都不静默跳过。
 *
 * spec: 设计文档/changes/redesign-identity-workbench/api-contract.ts「采纳与应用」
 */

import type { DiagnosisSuggestion } from './types.js';
import type { VersionFs } from './identity-versions.js';

/** 报告目录（版本根内；listIdentityVersions 只认纯数字目录，不会误读） */
export const IDENTITY_REPORTS_DIR = 'reports';

const REPORT_ID_PATTERN = /^[a-f0-9]{16}$/;

export interface IdentityReportRecord {
  reportId: string;
  generatedAt: string;
  /** 生成报告时的正文哈希，供前端提示「正文已变更，建议先复检」 */
  contentHash: string;
  suggestions: DiagnosisSuggestion[];
}

function reportPath(reportId: string): string {
  return `${IDENTITY_REPORTS_DIR}/${reportId}.json`;
}

export function isValidReportId(raw: unknown): raw is string {
  return typeof raw === 'string' && REPORT_ID_PATTERN.test(raw);
}

export function saveIdentityReport(fs: VersionFs, record: IdentityReportRecord): void {
  if (!isValidReportId(record.reportId)) throw new Error(`非法报告 id：${String(record.reportId)}`);
  fs.writeText(reportPath(record.reportId), JSON.stringify(record));
}

/** 读取报告；文件缺失、JSON 损坏或结构不合规一律当不存在 */
export function readIdentityReport(fs: VersionFs, reportId: string): IdentityReportRecord | null {
  if (!isValidReportId(reportId)) return null;
  const text = fs.readText(reportPath(reportId));
  if (text === null) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof raw !== 'object' || raw === null) return null;
  const p = raw as Record<string, unknown>;
  if (!Array.isArray(p['suggestions'])) return null;
  if (typeof p['generatedAt'] !== 'string' || typeof p['contentHash'] !== 'string') return null;
  return {
    reportId,
    generatedAt: p['generatedAt'],
    contentHash: p['contentHash'],
    suggestions: p['suggestions'] as DiagnosisSuggestion[],
  };
}

/** 报告存储抽象：路由注入 Node 实现，测试用内存实现 */
export interface IdentityReportStore {
  save(record: IdentityReportRecord): void;
  read(reportId: string): IdentityReportRecord | null;
}

export interface ApplyOutcome {
  content: string;
  applied: string[];
  failed: Array<{ suggestionId: string; reason: string }>;
}

/**
 * 按顺序应用选中建议的 patch：
 * - 用户可对某条的 after 二次编辑（overrides 优先）；
 * - before 为空或找不到 → 该条失败，继续处理后面的条目；
 * - after 为空串表示删除该段。
 */
export function applySuggestionPatches(
  content: string,
  suggestions: DiagnosisSuggestion[],
  suggestionIds: string[],
  overrides: Array<{ suggestionId: string; after: string }> = [],
): ApplyOutcome {
  const byId = new Map(suggestions.map((item) => [item.id, item]));
  const overrideById = new Map(overrides.map((item) => [item.suggestionId, item.after]));
  let next = content;
  const applied: string[] = [];
  const failed: ApplyOutcome['failed'] = [];

  for (const id of suggestionIds) {
    if (applied.includes(id)) continue;
    const suggestion = byId.get(id);
    if (suggestion === undefined) {
      failed.push({ suggestionId: id, reason: '报告里找不到该条建议（可能已过期）' });
      continue;
    }
    const patch = suggestion.patch;
    if (patch === undefined || patch.before.trim() === '') {
      failed.push({ suggestionId: id, reason: '该条没有可直接替换的原文片段' });
      continue;
    }
    const index = next.indexOf(patch.before);
    if (index < 0) {
      failed.push({ suggestionId: id, reason: '原文片段已变化，找不到可替换的位置' });
      continue;
    }
    const after = overrideById.has(id) ? (overrideById.get(id) ?? '') : patch.after;
    next = `${next.slice(0, index)}${after}${next.slice(index + patch.before.length)}`;
    applied.push(id);
  }

  return { content: next, applied, failed };
}
