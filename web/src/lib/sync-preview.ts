/**
 * 分发影响预览分类（redesign-asset-lifecycle T19，spec H2）
 *
 * 纯逻辑：数据全部来自既有 /sync/plan 的 SyncPlanItem（action / targetExists /
 * warning / reason），不重算口径、不重写写库判断——与 sync-engine plan 的判定一致。
 *
 * H2：同步前展示影响预览：新增 / 覆盖 / 跳过及原因；确认后才写入。
 */

import type { SyncPlan, SyncPlanItem } from '@/types/api';

export type SyncPreviewKind = 'add' | 'overwrite' | 'skip';

export interface SyncPreviewEntry {
  tool: string;
  /** 条目相对路径（Hub 侧），供清单逐行回显 */
  path: string;
  kind: SyncPreviewKind;
  /** skip 原因或覆盖预警原文（来自计划，不加工） */
  reason?: string;
}

export interface SyncPreviewSummary {
  add: number;
  overwrite: number;
  skip: number;
}

/** 单条计划条目 → 预览分类（唯一口径，页面与对话框共用） */
export function classifyPlanItem(tool: string, entry: SyncPlanItem): SyncPreviewEntry {
  const path = entry.item.relativePath || '(根)';
  if (entry.action === 'skip') {
    return { tool, path, kind: 'skip', reason: entry.reason ?? '无需变更' };
  }
  // 非跳过且带覆盖预警 = 目标已有非 symlink 文件、同步后将覆盖（sync-engine 唯一判定）
  if (entry.warning) {
    return { tool, path, kind: 'overwrite', reason: entry.warning };
  }
  return { tool, path, kind: 'add' };
}

/** 一组工具计划 → 逐条预览清单（含跳过项，按 新增→覆盖→跳过 排序） */
export function buildSyncPreview(plans: SyncPlan[]): SyncPreviewEntry[] {
  const order: Record<SyncPreviewKind, number> = { add: 0, overwrite: 1, skip: 2 };
  return plans
    .flatMap((plan) => plan.items.map((entry) => classifyPlanItem(plan.tool, entry)))
    .sort((a, b) => order[a.kind] - order[b.kind]);
}

/** 三类计数（对话框摘要行用） */
export function previewSummary(entries: SyncPreviewEntry[]): SyncPreviewSummary {
  const summary: SyncPreviewSummary = { add: 0, overwrite: 0, skip: 0 };
  for (const entry of entries) summary[entry.kind] += 1;
  return summary;
}
