/**
 * 资产收纳页骨架测试（redesign-asset-lifecycle T5，spec B1/B2/B5 前半）
 *
 * 契约：三步状态机（开始盘点 → 扫描进度 → 结果与勾选 → 逐项结果）；
 * 结果页零写入；全部已在箱内时给空态与「重新盘点」。
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import Intake from './Intake';
import { api } from '@/lib/api';
import type { DiscoveredItem, ImportResult, ToolInventory } from '@/types/api';

vi.mock('@/lib/api', () => ({
  api: {
    scanTools: vi.fn(),
    executeImport: vi.fn(),
  },
}));

function makeItem(over: Partial<DiscoveredItem> = {}): DiscoveredItem {
  return {
    absolutePath: 'd:/demo/toolA/rules/demo-rule.md',
    relativePath: 'rules/demo-rule.md',
    size: 100,
    modified: '2026-10-01T00:00:00.000Z',
    category: 'rule',
    hubTargetPath: 'rules/demo-rule.md',
    conflict: 'none',
    tool: 'trae-demo',
    binary: false,
    ...over,
  };
}

function makeInventory(items: DiscoveredItem[]): ToolInventory {
  return {
    toolName: 'trae-demo',
    displayName: 'TRAE Demo',
    installed: true,
    configDir: 'd:/demo/toolA',
    items,
  };
}

function makeResult(): ImportResult {
  return {
    success: false,
    created: 1,
    merged: 0,
    overwritten: 0,
    skipped: 1,
    errors: 1,
    items: [
      { tool: 'trae-demo', hubTargetPath: 'rules/demo-rule.md', status: 'created' },
      { tool: 'trae-demo', hubTargetPath: 'rules/skip.md', status: 'skipped' },
      { tool: 'trae-demo', hubTargetPath: 'rules/fail.md', status: 'error', message: '权限不足' },
    ],
  };
}

function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void } {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((resolveFn) => {
    resolve = resolveFn;
  });
  return { promise, resolve };
}

beforeEach(() => {
  vi.mocked(api.scanTools).mockReset();
  vi.mocked(api.executeImport).mockReset();
  vi.mocked(api.executeImport).mockResolvedValue(makeResult());
});

describe('资产收纳页骨架（B1/B2/B5）', () => {
  it('三步流转：开始盘点 → 扫描进度 → 结果汇总与勾选 → 收进资产箱 → 逐项结果', async () => {
    const scan = deferred<{ inventories: ToolInventory[] }>();
    vi.mocked(api.scanTools).mockReturnValue(scan.promise);
    const { container } = render(<Intake />);

    expect(screen.getByRole('button', { name: '开始盘点' })).toBeDefined();
    expect(api.scanTools).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: '开始盘点' }));
    expect(screen.getByText(/正在盘点/)).toBeDefined();
    expect(api.executeImport).not.toHaveBeenCalled();

    scan.resolve({
      inventories: [
        makeInventory([
          makeItem(),
          makeItem({
            relativePath: 'rules/existing.md',
            hubTargetPath: 'rules/existing.md',
            absolutePath: 'd:/demo/toolA/rules/existing.md',
            conflict: 'exists',
            existingSize: 100,
          }),
          makeItem({
            relativePath: 'skills/demo/_icon.png',
            hubTargetPath: 'skills/demo/_icon.png',
            absolutePath: 'd:/demo/toolA/skills/demo/_icon.png',
            category: 'skill',
            binary: true,
          }),
        ]),
      ],
    });

    expect(await screen.findByText('可收进 1 项')).toBeDefined();
    expect(screen.getByText('已在箱内 1 项')).toBeDefined();
    expect(screen.getByText('跳过 1 项')).toBeDefined();
    expect(screen.getByText('rules/demo-rule.md')).toBeDefined();
    expect(screen.getAllByText('TRAE Demo').length).toBeGreaterThan(0);
    expect(screen.getAllByText('规则').length).toBeGreaterThan(0);

    const boxes = Array.from(container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'));
    expect(boxes).toHaveLength(3);
    expect(boxes[0].checked).toBe(true);
    expect(boxes[1].checked).toBe(false);
    expect(boxes[2].checked).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: '收进资产箱' }));
    await waitFor(() => expect(api.executeImport).toHaveBeenCalledTimes(1));
    const sent = vi.mocked(api.executeImport).mock.calls[0][0];
    expect(sent).toHaveLength(1);
    expect(sent[0].hubTargetPath).toBe('rules/demo-rule.md');

    expect(await screen.findByRole('heading', { name: '收进完成' })).toBeDefined();
    expect(screen.getByText('权限不足')).toBeDefined();
  });

  it('结果页零写入：未点「收进资产箱」不调用写接口，离开后需重新盘点', async () => {
    vi.mocked(api.scanTools).mockResolvedValue({
      inventories: [makeInventory([makeItem()])],
    });
    const { unmount } = render(<Intake />);

    fireEvent.click(screen.getByRole('button', { name: '开始盘点' }));
    await screen.findByText('可收进 1 项');
    expect(api.executeImport).not.toHaveBeenCalled();
    expect(api.scanTools).toHaveBeenCalledTimes(1);

    unmount();
    render(<Intake />);

    expect(screen.getByRole('button', { name: '开始盘点' })).toBeDefined();
    expect(screen.queryByText('可收进 1 项')).toBeNull();
    expect(api.scanTools).toHaveBeenCalledTimes(1);
  });

  it('空态：全部已在箱内显示「没有新的可收进项」并提供「重新盘点」', async () => {
    vi.mocked(api.scanTools).mockResolvedValue({
      inventories: [makeInventory([makeItem({ conflict: 'exists', existingSize: 100 })])],
    });
    render(<Intake />);

    fireEvent.click(screen.getByRole('button', { name: '开始盘点' }));
    expect(await screen.findByText('没有新的可收进项')).toBeDefined();
    expect(screen.getByText('已在箱内 1 项')).toBeDefined();
    expect(screen.queryByRole('button', { name: '收进资产箱' })).toBeNull();
    expect(api.executeImport).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: '重新盘点' }));
    await waitFor(() => expect(api.scanTools).toHaveBeenCalledTimes(2));
  });
});
