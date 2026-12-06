/**
 * 资产收纳引导流测试（refine-ux-p0-p2 T1，spec 01）
 *
 * 覆盖：开始盘点只读 → 按工具分组 → 重名批量决策 → 收进 → 完成结算；
 * 以及步骤回看、空态、错误、部分失败重试。
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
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

function makeInventory(
  items: DiscoveredItem[],
  over: Partial<ToolInventory> = {},
): ToolInventory {
  return {
    toolName: 'trae-demo',
    displayName: 'TRAE Demo',
    installed: true,
    configDir: 'd:/demo/toolA',
    items,
    ...over,
  };
}

function makeResult(over: Partial<ImportResult> = {}): ImportResult {
  return {
    success: true,
    created: 1,
    merged: 0,
    overwritten: 0,
    skipped: 0,
    errors: 0,
    items: [{ tool: 'trae-demo', hubTargetPath: 'rules/demo-rule.md', status: 'created' }],
    ...over,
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

function withDecisions(
  inventories: ToolInventory[],
  decisions: IntakeDecision[],
): ScanWithInsights {
  return {
    inventories,
    insights: {
      installedTools: inventories.map((tool) => tool.toolName),
      duplicateGroups: [],
      versionMismatchGroups: [],
      coverageGroups: [],
      intakeDecisions: decisions,
    },
  };
}

function renderPage(): ReturnType<typeof render> {
  return render(
    <MemoryRouter initialEntries={['/intake']}>
      <Intake />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.mocked(api.scanToolsWithInsights).mockReset();
  vi.mocked(api.executeImport).mockReset();
  vi.mocked(api.executeImport).mockResolvedValue(makeResult());
});

describe('资产收纳 · 引导流', () => {
  it('开始盘点只读：未点击不扫描，点击后展示工具分组并可收进', async () => {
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
    const { container } = renderPage();

    expect(screen.getByRole('button', { name: '开始盘点' })).toBeDefined();
    expect(screen.getAllByText(/盘点只读/).length).toBeGreaterThan(0);
    expect(api.scanToolsWithInsights).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: '开始盘点' }));
    expect(screen.getByText(/正在盘点/)).toBeDefined();

    expect(await screen.findByText('共发现 3 项')).toBeDefined();
    expect(screen.getByText('待收进 1 项')).toBeDefined();
    expect(screen.getByText('重名 0 组')).toBeDefined();
    expect(screen.getByText('已在箱内 1 项')).toBeDefined();
    expect(screen.getByText('1 项待收进 · 1 项已在箱内')).toBeDefined();
    expect(screen.getAllByText('TRAE Demo').length).toBeGreaterThan(0);

    const boxes = Array.from(container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'));
    expect(boxes).toHaveLength(1);
    expect(boxes[0].checked).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: '收进 1 项并继续' }));
    await waitFor(() => expect(api.executeImport).toHaveBeenCalledTimes(1));
    const sent = vi.mocked(api.executeImport).mock.calls[0][0];
    expect(sent).toHaveLength(1);
    expect(sent[0].hubTargetPath).toBe('rules/demo-rule.md');

    expect(await screen.findByRole('heading', { name: '收进完成' })).toBeDefined();
    expect(screen.getByText('本次新收进')).toBeDefined();
    expect(screen.getByRole('button', { name: '查看装配视图' })).toBeDefined();
    expect(screen.getByRole('button', { name: '去分发' })).toBeDefined();
  });

  it('按工具分组：只展开前 3 条，其余折叠；已在箱内折成一行；全已收进标无需处理', async () => {
    const many = Array.from({ length: 5 }, (_, index) =>
      makeItem({
        relativePath: `rules/rule-${index + 1}.md`,
        hubTargetPath: `rules/rule-${index + 1}.md`,
        absolutePath: `d:/demo/toolA/rules/rule-${index + 1}.md`,
      }),
    );
    const already = Array.from({ length: 2 }, (_, index) =>
      makeItem({
        relativePath: `rules/existing-${index + 1}.md`,
        hubTargetPath: `rules/existing-${index + 1}.md`,
        absolutePath: `d:/demo/toolA/rules/existing-${index + 1}.md`,
        conflict: 'exists',
        existingSize: 10,
      }),
    );
    vi.mocked(api.scanToolsWithInsights).mockResolvedValue({
      inventories: [
        makeInventory([...many, ...already]),
        makeInventory(
          [
            makeItem({
              tool: 'buddy-demo',
              relativePath: 'rules/buddy-1.md',
              hubTargetPath: 'rules/buddy-1.md',
              absolutePath: 'd:/demo/toolB/rules/buddy-1.md',
              conflict: 'exists',
            }),
            makeItem({
              tool: 'buddy-demo',
              relativePath: 'rules/buddy-2.md',
              hubTargetPath: 'rules/buddy-2.md',
              absolutePath: 'd:/demo/toolB/rules/buddy-2.md',
              conflict: 'exists',
            }),
          ],
          { toolName: 'buddy-demo', displayName: 'Buddy Demo', configDir: 'd:/demo/toolB' },
        ),
      ],
    });
    const { container } = renderPage();

    fireEvent.click(screen.getByRole('button', { name: '开始盘点' }));

    expect(await screen.findByText('5 项待收进 · 2 项已在箱内')).toBeDefined();
    expect(screen.getByText('2 项全部已在箱内')).toBeDefined();
    expect(screen.getByText('无需处理')).toBeDefined();
    expect(screen.getByText('还有 2 项待收进，全部已勾选')).toBeDefined();
    expect(screen.getAllByText('2 项已在箱内（点击查看）')).toHaveLength(2);

    let boxes = Array.from(container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'));
    expect(boxes).toHaveLength(3);

    fireEvent.click(screen.getByRole('button', { name: '展开查看' }));
    boxes = Array.from(container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'));
    expect(boxes).toHaveLength(5);
    expect(screen.queryByText('还有 2 项待收进，全部已勾选')).toBeNull();

    fireEvent.click(screen.getAllByText('2 项已在箱内（点击查看）')[0]);
    expect(screen.getByText('rules/existing-1.md')).toBeDefined();
    expect(screen.getByText('rules/existing-2.md')).toBeDefined();
  });
});

describe('资产收纳 · 重名批量决策', () => {
  function conflictFixture(): ScanWithInsights {
    const conflictA = makeItem({
      relativePath: 'skills/sample/SKILL.md',
      hubTargetPath: 'skills/sample/SKILL.md',
      absolutePath: 'd:/demo/toolA/skills/sample/SKILL.md',
      category: 'skill',
    });
    const conflictB = makeItem({
      tool: 'buddy-demo',
      relativePath: 'skills/sample/SKILL.md',
      hubTargetPath: 'skills/sample/SKILL.md',
      absolutePath: 'd:/demo/toolB/skills/sample/SKILL.md',
      category: 'skill',
    });
    return withDecisions(
      [
        makeInventory([makeItem(), conflictA]),
        makeInventory([conflictB], {
          toolName: 'buddy-demo',
          displayName: 'Buddy Demo',
          configDir: 'd:/demo/toolB',
        }),
      ],
      [
        makeDecision(),
        makeDecision({
          hubTargetPath: 'skills/sample/SKILL.md',
          absolutePath: conflictA.absolutePath,
          category: 'skill',
          disposition: 'name-conflict',
          reason: '箱内已有同名版本',
        }),
        makeDecision({
          tool: 'buddy-demo',
          hubTargetPath: 'skills/sample/SKILL.md',
          absolutePath: conflictB.absolutePath,
          category: 'skill',
          disposition: 'name-conflict',
          reason: '箱内已有同名版本',
        }),
      ],
    );
  }

  it('保留某版：另一版记为历史，入库时显式覆盖同名文件', async () => {
    vi.mocked(api.scanToolsWithInsights).mockResolvedValue(conflictFixture());
    renderPage();

    fireEvent.click(screen.getByRole('button', { name: '开始盘点' }));

    expect(await screen.findByText('重名 1 组')).toBeDefined();
    expect(screen.getByText('2 个工具各有一版')).toBeDefined();
    expect(screen.getByText(/1 组重名待确认/)).toBeDefined();
    expect(screen.getByRole('button', { name: '保留 Buddy Demo 版' })).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: '保留 TRAE Demo 版' }));
    expect(screen.getByText(/已保留 TRAE Demo 版/)).toBeDefined();
    expect(screen.getByText(/已选 2 项待收进/)).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: '收进 2 项并继续' }));
    await waitFor(() => expect(api.executeImport).toHaveBeenCalledTimes(1));
    const sent = vi.mocked(api.executeImport).mock.calls[0][0];
    expect(sent).toHaveLength(2);
    const conflict = sent.find((item) => item.hubTargetPath === 'skills/sample/SKILL.md');
    expect(conflict?.strategy).toBe('overwrite');
  });

  it('两版都留：自动加工具后缀，不覆盖箱内文件', async () => {
    vi.mocked(api.scanToolsWithInsights).mockResolvedValue(conflictFixture());
    renderPage();

    fireEvent.click(screen.getByRole('button', { name: '开始盘点' }));
    await screen.findByText('重名 1 组');
    fireEvent.click(screen.getByRole('button', { name: '两版都留（重命名）' }));
    expect(screen.getByText(/已选 3 项待收进/)).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: '收进 3 项并继续' }));
    await waitFor(() => expect(api.executeImport).toHaveBeenCalledTimes(1));
    const sent = vi.mocked(api.executeImport).mock.calls[0][0];
    expect(sent).toHaveLength(3);
    const renamed = sent.filter((item) => item.hubTargetPath.startsWith('skills/sample/SKILL-'));
    expect(renamed).toHaveLength(2);
    expect(renamed.every((item) => item.strategy === undefined)).toBe(true);
  });

  it('全部跳过：不展示收进按钮，整组标记为已跳过', async () => {
    const onlyConflicts = conflictFixture();
    onlyConflicts.inventories = onlyConflicts.inventories.map((tool) => ({
      ...tool,
      items: tool.items.filter((item) => item.hubTargetPath.startsWith('skills/sample/')),
    }));
    vi.mocked(api.scanToolsWithInsights).mockResolvedValue(onlyConflicts);
    renderPage();

    fireEvent.click(screen.getByRole('button', { name: '开始盘点' }));
    await screen.findByText('重名 1 组');
    fireEvent.click(screen.getByRole('button', { name: '全部跳过' }));

    expect(screen.getByText('已跳过这组')).toBeDefined();
    expect(screen.queryByRole('button', { name: /收进 \d+ 项并继续/ })).toBeNull();
    expect(api.executeImport).not.toHaveBeenCalled();
  });
});

describe('资产收纳 · 步骤、空态与失败', () => {
  it('步骤条可回看已完成的步骤，未到达的步骤不可点', async () => {
    vi.mocked(api.scanToolsWithInsights).mockResolvedValue({
      inventories: [makeInventory([makeItem()])],
    });
    renderPage();

    fireEvent.click(screen.getByRole('button', { name: '开始盘点' }));
    await screen.findByText('共发现 1 项');

    fireEvent.click(screen.getByTestId('step-3'));
    expect(screen.getByText('共发现 1 项')).toBeDefined();

    fireEvent.click(screen.getByTestId('step-1'));
    expect(screen.getByRole('button', { name: '开始盘点' })).toBeDefined();
  });

  it('收进进行中不可回退', async () => {
    const run = deferred<ImportResult>();
    vi.mocked(api.scanToolsWithInsights).mockResolvedValue({
      inventories: [makeInventory([makeItem()])],
    });
    vi.mocked(api.executeImport).mockReturnValue(run.promise);
    renderPage();

    fireEvent.click(screen.getByRole('button', { name: '开始盘点' }));
    await screen.findByText('共发现 1 项');
    fireEvent.click(screen.getByRole('button', { name: '收进 1 项并继续' }));

    expect(screen.getByText(/正在收进 1 项/)).toBeDefined();
    fireEvent.click(screen.getByTestId('step-2'));
    expect(screen.getByText(/正在收进 1 项/)).toBeDefined();

    run.resolve(makeResult());
    expect(await screen.findByRole('heading', { name: '收进完成' })).toBeDefined();
  });

  it('空态：没有需要决定的新资产时给重新盘点出口', async () => {
    vi.mocked(api.scanToolsWithInsights).mockResolvedValue({
      inventories: [
        makeInventory([makeItem({ conflict: 'exists', existingSize: 100 })]),
      ],
    });
    renderPage();

    fireEvent.click(screen.getByRole('button', { name: '开始盘点' }));
    expect(await screen.findByText('没有需要你决定的新资产')).toBeDefined();
    expect(screen.queryByRole('button', { name: /收进 \d+ 项并继续/ })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '重新盘点' }));
    await waitFor(() => expect(api.scanToolsWithInsights).toHaveBeenCalledTimes(2));
  });

  it('盘点失败：展示可读错误与重新盘点', async () => {
    vi.mocked(api.scanToolsWithInsights).mockRejectedValue(new Error('磁盘不可读'));
    renderPage();

    fireEvent.click(screen.getByRole('button', { name: '开始盘点' }));
    expect(await screen.findByText(/磁盘不可读/)).toBeDefined();
    expect(screen.getByRole('button', { name: '重新盘点' })).toBeDefined();
  });

  it('部分失败：保留失败原因，可只重试失败项', async () => {
    const items = [
      makeItem(),
      makeItem({
        relativePath: 'rules/fail.md',
        hubTargetPath: 'rules/fail.md',
        absolutePath: 'd:/demo/toolA/rules/fail.md',
      }),
    ];
    vi.mocked(api.scanToolsWithInsights).mockResolvedValue({
      inventories: [makeInventory(items)],
    });
    vi.mocked(api.executeImport)
      .mockResolvedValueOnce({
        success: false,
        created: 1,
        merged: 0,
        overwritten: 0,
        skipped: 0,
        errors: 1,
        items: [
          { tool: 'trae-demo', hubTargetPath: 'rules/demo-rule.md', status: 'created' },
          {
            tool: 'trae-demo',
            hubTargetPath: 'rules/fail.md',
            status: 'error',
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
        items: [{ tool: 'trae-demo', hubTargetPath: 'rules/fail.md', status: 'created' }],
      });

    renderPage();
    fireEvent.click(screen.getByRole('button', { name: '开始盘点' }));
    await screen.findByText('共发现 2 项');
    fireEvent.click(screen.getByRole('button', { name: '收进 2 项并继续' }));

    expect(await screen.findByText(/权限不足/)).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: '重试失败项' }));
    await waitFor(() => expect(api.executeImport).toHaveBeenCalledTimes(2));
    const retried = vi.mocked(api.executeImport).mock.calls[1][0];
    expect(retried).toHaveLength(1);
    expect(retried[0].hubTargetPath).toBe('rules/fail.md');
    await waitFor(() => expect(screen.queryByText(/权限不足/)).toBeNull());
  });
});
