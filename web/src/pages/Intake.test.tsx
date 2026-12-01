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
import type {
  DiscoveredItem,
  ImportResult,
  IntakeDecision,
  ScanWithInsights,
  ToolInventory,
} from '@/types/api';

vi.mock('@/lib/api', () => ({
  api: {
    scanToolsWithInsights: vi.fn(),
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

function makeDecision(over: Partial<IntakeDecision> = {}): IntakeDecision {
  return {
    tool: 'trae-demo',
    hubTargetPath: 'rules/demo-rule.md',
    absolutePath: 'd:/demo/toolA/rules/demo-rule.md',
    category: 'rule',
    disposition: 'new',
    reason: '箱内没有同名资产',
    ...over,
  };
}

function makeInsights(decisions: IntakeDecision[]): ScanWithInsights['insights'] {
  return {
    installedTools: ['trae-demo'],
    duplicateGroups: [],
    versionMismatchGroups: [],
    coverageGroups: [],
    intakeDecisions: decisions,
  };
}

beforeEach(() => {
  vi.mocked(api.scanToolsWithInsights).mockReset();
  vi.mocked(api.executeImport).mockReset();
  vi.mocked(api.executeImport).mockResolvedValue(makeResult());
});

describe('资产收纳页骨架（B1/B2/B5）', () => {
  it('三步流转：开始盘点 → 扫描进度 → 结果汇总与勾选 → 收进资产箱 → 逐项结果', async () => {
    const scan = deferred<ScanWithInsights>();
    vi.mocked(api.scanToolsWithInsights).mockReturnValue(scan.promise);
    const { container } = render(<Intake />);

    expect(screen.getByRole('button', { name: '开始盘点' })).toBeDefined();
    expect(api.scanToolsWithInsights).not.toHaveBeenCalled();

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
    vi.mocked(api.scanToolsWithInsights).mockResolvedValue({
      inventories: [makeInventory([makeItem()])],
    });
    const { unmount } = render(<Intake />);

    fireEvent.click(screen.getByRole('button', { name: '开始盘点' }));
    await screen.findByText('可收进 1 项');
    expect(api.executeImport).not.toHaveBeenCalled();
    expect(api.scanToolsWithInsights).toHaveBeenCalledTimes(1);

    unmount();
    render(<Intake />);

    expect(screen.getByRole('button', { name: '开始盘点' })).toBeDefined();
    expect(screen.queryByText('可收进 1 项')).toBeNull();
    expect(api.scanToolsWithInsights).toHaveBeenCalledTimes(1);
  });

  it('空态：全部已在箱内显示「没有新的可收进项」并提供「重新盘点」', async () => {
    vi.mocked(api.scanToolsWithInsights).mockResolvedValue({
      inventories: [makeInventory([makeItem({ conflict: 'exists', existingSize: 100 })])],
    });
    render(<Intake />);

    fireEvent.click(screen.getByRole('button', { name: '开始盘点' }));
    expect(await screen.findByText('没有新的可收进项')).toBeDefined();
    expect(screen.getByText('已在箱内 1 项')).toBeDefined();
    expect(screen.queryByRole('button', { name: '收进资产箱' })).toBeNull();
    expect(api.executeImport).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: '重新盘点' }));
    await waitFor(() => expect(api.scanToolsWithInsights).toHaveBeenCalledTimes(2));
  });
});

describe('资产收纳重复识别与部分失败（B3/B4）', () => {
  it('内容相同标「已在箱内」且默认不勾选', async () => {
    vi.mocked(api.scanToolsWithInsights).mockResolvedValue({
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
        ]),
      ],
      insights: makeInsights([
        makeDecision(),
        makeDecision({
          hubTargetPath: 'rules/existing.md',
          absolutePath: 'd:/demo/toolA/rules/existing.md',
          disposition: 'already-in-vault',
          reason: '内容与箱内资产相同',
        }),
      ]),
    });
    render(<Intake />);

    fireEvent.click(screen.getByRole('button', { name: '开始盘点' }));
    expect(await screen.findByText('已在箱内 1 项')).toBeDefined();
    expect(screen.getAllByText('内容与箱内资产相同').length).toBeGreaterThan(0);

    const boxes = Array.from(document.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'));
    expect(boxes).toHaveLength(2);
    expect(boxes[0].checked).toBe(true);
    expect(boxes[1].checked).toBe(false);
    expect(boxes[1].disabled).toBe(true);
    expect(api.executeImport).not.toHaveBeenCalled();
  });

  it('重名项需改名或跳过；改名后以新路径收进，不覆盖箱内文件', async () => {
    vi.mocked(api.scanToolsWithInsights).mockResolvedValue({
      inventories: [makeInventory([makeItem()])],
      insights: makeInsights([
        makeDecision({
          disposition: 'name-conflict',
          reason: '名称相同但内容不同，需改名或跳过，不得覆盖箱内资产',
        }),
      ]),
    });
    render(<Intake />);

    fireEvent.click(screen.getByRole('button', { name: '开始盘点' }));
    expect(await screen.findByText('重名 1 项')).toBeDefined();
    expect(
      screen.getAllByText('名称相同但内容不同，需改名或跳过，不得覆盖箱内资产').length,
    ).toBeGreaterThan(0);
    let box = screen.getByRole('checkbox') as HTMLInputElement;
    expect(box.checked).toBe(false);
    expect(box.disabled).toBe(true);
    expect(screen.queryByRole('button', { name: '收进资产箱' })).toBeNull();

    fireEvent.change(screen.getByRole('textbox', { name: '新名称' }), {
      target: { value: 'demo-rule-renamed.md' },
    });
    box = screen.getByRole('checkbox') as HTMLInputElement;
    expect(box.disabled).toBe(false);
    fireEvent.click(box);
    fireEvent.click(screen.getByRole('button', { name: '收进资产箱' }));

    await waitFor(() => expect(api.executeImport).toHaveBeenCalledTimes(1));
    const sent = vi.mocked(api.executeImport).mock.calls[0][0];
    expect(sent).toHaveLength(1);
    expect(sent[0].hubTargetPath).toBe('rules/demo-rule-renamed.md');
    expect(sent[0].strategy).not.toBe('overwrite');
  });

  it('重名项可跳过，跳过后不作为可收进项', async () => {
    vi.mocked(api.scanToolsWithInsights).mockResolvedValue({
      inventories: [makeInventory([makeItem()])],
      insights: makeInsights([makeDecision({ disposition: 'name-conflict' })]),
    });
    render(<Intake />);

    fireEvent.click(screen.getByRole('button', { name: '开始盘点' }));
    await screen.findByText('重名 1 项');
    fireEvent.click(screen.getByRole('button', { name: '跳过' }));

    expect(screen.getByText('没有新的可收进项')).toBeDefined();
    expect(api.executeImport).not.toHaveBeenCalled();
  });

  it('部分失败：其余入库、失败留原因、可只重试失败项', async () => {
    const items = Array.from({ length: 5 }, (_, index) =>
      makeItem({
        relativePath: `rules/item-${index + 1}.md`,
        hubTargetPath: `rules/item-${index + 1}.md`,
        absolutePath: `d:/demo/toolA/rules/item-${index + 1}.md`,
      }),
    );
    vi.mocked(api.scanToolsWithInsights).mockResolvedValue({
      inventories: [makeInventory(items)],
    });
    vi.mocked(api.executeImport)
      .mockResolvedValueOnce({
        success: false,
        created: 4,
        merged: 0,
        overwritten: 0,
        skipped: 0,
        errors: 1,
        items: [
          ...items.slice(0, 4).map((entry) => ({
            tool: entry.tool,
            hubTargetPath: entry.hubTargetPath,
            status: 'created' as const,
          })),
          {
            tool: items[4].tool,
            hubTargetPath: items[4].hubTargetPath,
            status: 'error' as const,
            message: '权限不足',
          },
        ],
      })
      .mockResolvedValueOnce({
        success: true,
        created: 1,
        merged: 0,
        overwritten: 0,
        skipped: 0,
        errors: 0,
        items: [
          {
            tool: items[4].tool,
            hubTargetPath: items[4].hubTargetPath,
            status: 'created',
          },
        ],
      });

    render(<Intake />);
    fireEvent.click(screen.getByRole('button', { name: '开始盘点' }));
    await screen.findByText('可收进 5 项');
    fireEvent.click(screen.getByRole('button', { name: '收进资产箱' }));

    await waitFor(() => expect(api.executeImport).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('权限不足')).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: '重试失败项' }));
    await waitFor(() => expect(api.executeImport).toHaveBeenCalledTimes(2));
    const retried = vi.mocked(api.executeImport).mock.calls[1][0];
    expect(retried).toHaveLength(1);
    expect(retried[0].hubTargetPath).toBe('rules/item-5.md');
    expect(screen.queryByText('权限不足')).toBeNull();
  });
});
