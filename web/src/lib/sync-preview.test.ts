/**
 * 分发影响预览分类测试（redesign-asset-lifecycle T19，spec H2）
 *
 * 断言重点：新增 / 覆盖 / 跳过三分类及原因全部取自计划原文；
 * 覆盖判定与 sync-engine 的覆盖预警同口径；排序与计数稳定。
 */

import { describe, it, expect } from 'vitest';
import { buildSyncPreview, classifyPlanItem, previewSummary } from './sync-preview';
import type { SyncPlan, SyncPlanItem } from '@/types/api';

function planItem(overrides: Partial<SyncPlanItem> = {}): SyncPlanItem {
  return {
    item: { type: 'skill', relativePath: 'skills/demo/SKILL.md', absolutePath: 'hub/skills/demo/SKILL.md' },
    target: { tool: 'trae-cn', targetPath: 'tool/skills/demo', strategy: 'symlink', isDirectory: true },
    action: 'symlink',
    ...overrides,
  } as SyncPlanItem;
}

const plan = (tool: string, items: SyncPlanItem[]): SyncPlan => ({ tool, toolInstalled: true, items });

describe('classifyPlanItem（单条分类）', () => {
  it('非跳过且无预警 → 新增，不带原因', () => {
    const entry = classifyPlanItem('trae-cn', planItem());
    expect(entry.kind).toBe('add');
    expect(entry.path).toBe('skills/demo/SKILL.md');
    expect(entry.reason).toBeUndefined();
  });

  it('带覆盖预警 → 覆盖，原因取预警原文，不加工', () => {
    const entry = classifyPlanItem(
      'trae-cn',
      planItem({ warning: '目标路径已有非 symlink 文件，分发后将覆盖' }),
    );
    expect(entry.kind).toBe('overwrite');
    expect(entry.reason).toBe('目标路径已有非 symlink 文件，分发后将覆盖');
  });

  it('action=skip → 跳过，原因取计划原文', () => {
    const entry = classifyPlanItem('trae-cn', planItem({ action: 'skip', reason: '已是正确符号链接，跳过' }));
    expect(entry.kind).toBe('skip');
    expect(entry.reason).toBe('已是正确符号链接，跳过');
  });

  it('skip 无原因时给兜底文案，不留空', () => {
    const entry = classifyPlanItem('trae-cn', planItem({ action: 'skip' }));
    expect(entry.kind).toBe('skip');
    expect(entry.reason).toBeTruthy();
  });
});

describe('buildSyncPreview（整批清单）', () => {
  it('多工具合并成清单，按 新增→覆盖→跳过 排序', () => {
    const entries = buildSyncPreview([
      plan('trae-cn', [
        planItem({ action: 'skip', reason: '已是正确符号链接，跳过' }),
        planItem({ item: { type: 'skill', relativePath: 'skills/b', absolutePath: 'hub/b' } } as Partial<SyncPlanItem> as SyncPlanItem),
      ]),
      plan('workbuddy', [
        planItem({
          item: { type: 'rule', relativePath: 'rules/r.md', absolutePath: 'hub/r.md' },
          action: 'copy',
          warning: '目标路径已有非 symlink 文件，分发后将覆盖',
        } as Partial<SyncPlanItem> as SyncPlanItem),
      ]),
    ]);
    expect(entries.map((e) => e.kind)).toEqual(['add', 'overwrite', 'skip']);
    expect(entries[0].tool).toBe('trae-cn');
    expect(entries[1].tool).toBe('workbuddy');
  });

  it('空计划返回空清单', () => {
    expect(buildSyncPreview([{ tool: 'qoder', toolInstalled: true, items: [] }])).toEqual([]);
  });
});

describe('previewSummary（三类计数）', () => {
  it('按 kind 计数，互不混算', () => {
    const entries = buildSyncPreview([
      plan('trae-cn', [
        planItem(),
        planItem({ warning: '覆盖' }),
        planItem({ action: 'skip', reason: '跳过' }),
        planItem({ item: { type: 'skill', relativePath: 'skills/c', absolutePath: 'hub/c' } } as Partial<SyncPlanItem> as SyncPlanItem),
      ]),
    ]);
    expect(previewSummary(entries)).toEqual({ add: 2, overwrite: 1, skip: 1 });
  });
});
