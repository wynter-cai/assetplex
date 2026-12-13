/**
 * 重名决策台测试（refine-intake-v2 T6，spec 02 七个 Scenario）
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ConflictDecision } from './ConflictDecision';
import { MultiCopyList } from './MultiCopyList';
import { api } from '@/lib/api';
import type { ConflictGroup, ItemRow } from '@/lib/intake-plan';
import type { DiscoveredItem, OnboardingInsightCopy } from '@/types/api';

vi.mock('@/lib/api', () => ({
  api: {
    getDiffPair: vi.fn(),
    arbitrate: vi.fn(),
  },
}));

const TOOL_NAME: Record<string, string> = {
  'trae-cn': 'TRAE 中国版',
  workbuddy: 'WorkBuddy',
};

function makeRow(tool: string, over: Partial<DiscoveredItem> = {}): ItemRow {
  const item: DiscoveredItem = {
    absolutePath: `d:/demo/.${tool}/rules/coding-style.md`,
    relativePath: 'rules/coding-style.md',
    size: 2048,
    modified: '2026-10-01T00:00:00.000Z',
    category: 'rule',
    hubTargetPath: 'rules/coding-style.md',
    conflict: 'differs',
    tool,
    binary: false,
    ...over,
  };
  return { item, key: `${item.tool}:${item.absolutePath}`, bucket: 'conflict' };
}

function makeGroup(over: Partial<ConflictGroup> = {}): ConflictGroup {
  return {
    key: 'rules/coding-style.md',
    name: 'coding-style.md',
    category: 'rule',
    versions: [makeRow('trae-cn'), makeRow('workbuddy')],
    ...over,
  };
}

function makeCopies(): OnboardingInsightCopy[] {
  return [
    {
      tool: 'trae-cn',
      path: 'd:/demo/.trae-cn/rules/coding-style.md',
      size: 2048,
      modified: '2026-10-01T00:00:00.000Z',
      contentHash: 'a1b2c3d4e5',
    },
    {
      tool: 'workbuddy',
      path: 'd:/demo/.workbuddy/rules/coding-style.md',
      size: 3072,
      modified: '2026-10-02T00:00:00.000Z',
      contentHash: 'f6e5d4c3b2',
    },
  ];
}

function displayNameOf(tool: string): string {
  return TOOL_NAME[tool] ?? tool;
}

function renderDecision(
  over: Partial<React.ComponentProps<typeof ConflictDecision>> = {},
): { onDecide: ReturnType<typeof vi.fn> } {
  const onDecide = vi.fn();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ConflictDecision
        group={makeGroup()}
        displayNameOf={displayNameOf}
        copies={makeCopies()}
        onDecide={onDecide}
        {...over}
      />
    </QueryClientProvider>,
  );
  return { onDecide };
}

beforeEach(() => {
  vi.mocked(api.getDiffPair).mockReset();
  vi.mocked(api.arbitrate).mockReset();
  vi.mocked(api.getDiffPair).mockResolvedValue({
    leftPath: 'd:/demo/.trae-cn/rules/coding-style.md',
    rightPath: 'd:/demo/.workbuddy/rules/coding-style.md',
    leftContent: 'line-a\nline-b',
    rightContent: 'line-a\nline-c',
    truncated: { left: false, right: false },
  });
});

describe('Scenario 1：内容一致的重名组自动处理', () => {
  it('一致组只留一行折叠，不进决策台', () => {
    const group = makeGroup({ key: 'rules/same.md', name: 'same.md' });
    render(
      <MultiCopyList
        groups={[]}
        consistentGroups={[group]}
        coverage={[]}
        mismatchedCount={0}
        alreadyByTool={[]}
        choices={new Map()}
        kept={new Map()}
        drafts={new Map()}
        copiesFor={() => undefined}
        displayNameOf={displayNameOf}
        focusKey={null}
        onDecide={vi.fn()}
        onReset={vi.fn()}
      />,
    );

    expect(screen.getByText('1 组内容一致，箱内已有一份，不重复写入')).toBeDefined();
    expect(screen.queryByRole('button', { name: /查看详情/ })).toBeNull();
    expect(screen.queryByRole('button', { name: '合并' })).toBeNull();
  });
});

describe('Scenario 2：展开决策台（仅内容有差异的组）', () => {
  it('列出每个副本的版本号、体积、日期与完整路径', () => {
    renderDecision();

    expect(screen.getByText('TRAE 中国版')).toBeDefined();
    expect(screen.getByText('WorkBuddy')).toBeDefined();
    expect(screen.getByText('版本 a1b2c3')).toBeDefined();
    expect(screen.getByText('版本 f6e5d4')).toBeDefined();
    expect(screen.getByText('2.0 KB · 2026-10-01')).toBeDefined();
    expect(screen.getByText('3.0 KB · 2026-10-02')).toBeDefined();
    expect(screen.getByText('d:/demo/.trae-cn/rules/coding-style.md')).toBeDefined();
  });

  it('二进制文件不显示逐行差异', () => {
    renderDecision({
      group: makeGroup({
        versions: [
          makeRow('trae-cn', { binary: true }),
          makeRow('workbuddy', { binary: true }),
        ],
      }),
    });
    expect(screen.getByText('图片/二进制，无法逐行合并。')).toBeDefined();
    expect(screen.queryByRole('button', { name: '查看差异' })).toBeNull();
  });
});

describe('Scenario 3：差异视图', () => {
  it('按 pair 模式对比两份工具文件，并标明两侧来源', async () => {
    renderDecision();
    fireEvent.click(screen.getByRole('button', { name: '查看差异' }));

    await waitFor(() =>
      expect(api.getDiffPair).toHaveBeenCalledWith(
        'd:/demo/.trae-cn/rules/coding-style.md',
        'd:/demo/.workbuddy/rules/coding-style.md',
      ),
    );
    expect(await screen.findByText('line-c')).toBeDefined();
    expect(screen.getByText('收起差异')).toBeDefined();
  });

  it('内容被截断时明确提示', async () => {
    vi.mocked(api.getDiffPair).mockResolvedValue({
      leftPath: 'd:/demo/.trae-cn/rules/coding-style.md',
      rightPath: 'd:/demo/.workbuddy/rules/coding-style.md',
      leftContent: 'only-left',
      rightContent: 'only-right',
      truncated: { left: true, right: false },
    });
    renderDecision();
    fireEvent.click(screen.getByRole('button', { name: '查看差异' }));
    expect(await screen.findByText('内容过长，仅显示截断后的内容')).toBeDefined();
  });

  it('按定稿原型并排展示：共同行不高亮，只高亮本侧独有行', async () => {
    vi.mocked(api.getDiffPair).mockResolvedValue({
      leftPath: 'd:/demo/.trae-cn/rules/coding-style.md',
      rightPath: 'd:/demo/.workbuddy/rules/coding-style.md',
      leftContent: '## 共同\n- 左侧独有\n- 共同说明',
      rightContent: '## 共同\n- 右侧独有\n- 共同说明',
      truncated: { left: false, right: false },
    });
    renderDecision();
    fireEvent.click(screen.getByRole('button', { name: '查看差异' }));

    expect(await screen.findByText('差异对比（左右两版逐行对照）')).toBeDefined();
    const own = await screen.findByText('- 左侧独有');
    expect(own.closest('[data-diff-own="true"]')).not.toBeNull();
    const common = screen.getAllByText('- 共同说明')[0];
    expect(common.closest('[data-diff-own="true"]')).toBeNull();
    expect(screen.getAllByText('TRAE 中国版').length).toBeGreaterThan(0);
    expect(screen.getAllByText('WorkBuddy').length).toBeGreaterThan(0);
  });

  it('每侧只展示前 8 行，展开全部后可看到第 9 行', async () => {
    const leftLines = Array.from({ length: 9 }, (_, index) => `L${index + 1}`);
    const rightLines = Array.from({ length: 9 }, (_, index) => `R${index + 1}`);
    vi.mocked(api.getDiffPair).mockResolvedValue({
      leftPath: 'd:/demo/.trae-cn/rules/coding-style.md',
      rightPath: 'd:/demo/.workbuddy/rules/coding-style.md',
      leftContent: leftLines.join('\n'),
      rightContent: rightLines.join('\n'),
      truncated: { left: false, right: false },
    });
    renderDecision();
    fireEvent.click(screen.getByRole('button', { name: '查看差异' }));

    expect(await screen.findByText('L8')).toBeDefined();
    expect(screen.queryByText('L9')).toBeNull();
    expect(screen.getByText('R8')).toBeDefined();
    expect(screen.queryByText('R9')).toBeNull();

    fireEvent.click(screen.getAllByRole('button', { name: /内容过长，仅显示前 8 行/ })[0]);
    expect(screen.getByText('L9')).toBeDefined();
    expect(screen.queryByText('R9')).toBeNull();
  });

  it('前 8 行都相同但差异在后面时，默认从差异处开窗展示', async () => {
    const common = Array.from({ length: 10 }, (_, index) => `共同 ${index + 1}`);
    vi.mocked(api.getDiffPair).mockResolvedValue({
      leftPath: 'd:/demo/.trae-cn/rules/coding-style.md',
      rightPath: 'd:/demo/.workbuddy/rules/coding-style.md',
      leftContent: [...common, '- 左侧独有'].join('\n'),
      rightContent: [...common, '- 右侧独有'].join('\n'),
      truncated: { left: false, right: false },
    });
    renderDecision();
    fireEvent.click(screen.getByRole('button', { name: '查看差异' }));

    expect(await screen.findByText('- 左侧独有')).toBeDefined();
    expect(screen.getByText('- 右侧独有')).toBeDefined();
    expect(screen.getAllByText('… 前 8 行相同 …')).toHaveLength(2);
  });

  it('差异读取失败给出可读错误与重试', async () => {
    vi.mocked(api.getDiffPair).mockRejectedValue(new Error('文件已被移动'));
    renderDecision();
    fireEvent.click(screen.getByRole('button', { name: '查看差异' }));

    expect(await screen.findByText(/差异读取失败：文件已被移动/)).toBeDefined();
    expect(screen.getByRole('button', { name: /重试/ })).toBeDefined();
  });
});

describe('Scenario 4：五个动作', () => {
  it('保留某版只提交被选中的那一版', () => {
    const { onDecide } = renderDecision();
    fireEvent.click(screen.getByRole('button', { name: '保留 TRAE 中国版' }));
    expect(onDecide).toHaveBeenCalledWith({ choice: 'keep', keptKey: expect.stringContaining('trae-cn') });
  });

  it('合并只有一个入口，配置类直接走程序合并', () => {
    const { onDecide } = renderDecision({
      group: makeGroup({ key: 'rules/settings.json', versions: [
        makeRow('trae-cn', { hubTargetPath: 'rules/settings.json', relativePath: 'rules/settings.json' }),
        makeRow('workbuddy', { hubTargetPath: 'rules/settings.json', relativePath: 'rules/settings.json' }),
      ] }),
    });

    expect(screen.getAllByRole('button', { name: /合并/ }).length).toBe(1);
    fireEvent.click(screen.getByRole('button', { name: '合并' }));
    expect(onDecide).toHaveBeenCalledWith({ choice: 'merge', keptKey: expect.any(String) });
    expect(screen.getByText(/程序合并：配置文件按结构合并/)).toBeDefined();
  });

  it('跳过这组不产生写入计划', () => {
    const { onDecide } = renderDecision();
    fireEvent.click(screen.getByRole('button', { name: '跳过这组' }));
    expect(onDecide).toHaveBeenCalledWith({ choice: 'skip' });
  });

  it('文本类合并先告知调用次数，确认后才发起；草案确认前不产生写入', async () => {
    vi.mocked(api.arbitrate).mockResolvedValue({
      decision: 'merge',
      rationale: '两份内容互补',
      mergedContent: 'line-a\nline-b\nline-c',
      criteriaUsed: [],
      criteriaSkipped: 0,
      cached: false,
      model: 'demo-model',
      generatedAt: '2026-12-12T00:00:00.000Z',
    });
    const { onDecide } = renderDecision();

    fireEvent.click(screen.getByRole('button', { name: '合并' }));
    expect(screen.getByText(/将调用 1 次模型/)).toBeDefined();
    expect(api.arbitrate).not.toHaveBeenCalled();
    expect(onDecide).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: '继续合并' }));
    await waitFor(() => expect(api.arbitrate).toHaveBeenCalledTimes(1));
    const textarea = await screen.findByLabelText('合并后内容（未落盘）');
    expect((textarea as HTMLTextAreaElement).value).toContain('line-c');
    expect(screen.getByTestId('merge-rationale').textContent).toContain('两份内容互补');
    expect(onDecide).not.toHaveBeenCalled();

    fireEvent.change(textarea, { target: { value: 'line-a\nline-b' } });
    fireEvent.click(screen.getByRole('button', { name: '以此为准' }));
    expect(onDecide).toHaveBeenCalledWith({
      choice: 'merge',
      keptKey: expect.stringContaining('trae-cn'),
      mergeDraft: 'line-a\nline-b',
    });
  });

  it('模型未配置时降级为程序合并，不报红', async () => {
    vi.mocked(api.arbitrate).mockRejectedValue(new Error('AI 未配置'));
    const { onDecide } = renderDecision();

    fireEvent.click(screen.getByRole('button', { name: '合并' }));
    fireEvent.click(screen.getByRole('button', { name: '继续合并' }));

    await waitFor(() => expect(onDecide).toHaveBeenCalledWith({ choice: 'merge', keptKey: expect.any(String) }));
    expect(await screen.findByText('模型未配置，本次为程序合并')).toBeDefined();
  });

  it('模型返回非法时降级并说明原因', async () => {
    vi.mocked(api.arbitrate).mockResolvedValue({
      decision: 'keep-left',
      rationale: '内容冲突太大',
      criteriaUsed: [],
      criteriaSkipped: 0,
      cached: false,
      model: 'demo-model',
      generatedAt: '2026-12-12T00:00:00.000Z',
    });
    const { onDecide } = renderDecision();

    fireEvent.click(screen.getByRole('button', { name: '合并' }));
    fireEvent.click(screen.getByRole('button', { name: '继续合并' }));

    await waitFor(() => expect(onDecide).toHaveBeenCalledWith({ choice: 'merge', keptKey: expect.any(String) }));
    expect(await screen.findByText(/模型这次没给出可用结果（keep-left）/)).toBeDefined();
  });

  it('两版都留显示每个版本的最终文件名，可逐个改', () => {
    const { onDecide } = renderDecision();
    fireEvent.click(screen.getByRole('button', { name: /两版都留/ }));

    const traeInput = screen.getByLabelText('TRAE 中国版 最终文件名') as HTMLInputElement;
    expect(traeInput.value).toBe('rules/coding-style-trae-cn.md');
    fireEvent.change(traeInput, { target: { value: 'rules/my-tool.md' } });
    fireEvent.click(screen.getByRole('button', { name: '两版都留' }));

    const outcome = onDecide.mock.calls[0][0] as {
      choice: string;
      renames: Map<string, string>;
    };
    expect(outcome.choice).toBe('both');
    expect(Array.from(outcome.renames.values())).toContain('rules/my-tool.md');
    expect(Array.from(outcome.renames.values())).toContain('rules/coding-style-workbuddy.md');
  });
});

describe('Scenario 5 / 6：决策后收敛与全部跳过', () => {
  it('已决策的组折叠成一行结论并保留重新决定入口', () => {
    const onReset = vi.fn();
    render(
      <MultiCopyList
        groups={[makeGroup()]}
        consistentGroups={[]}
        coverage={[]}
        mismatchedCount={1}
        alreadyByTool={[]}
        choices={new Map([['rules/coding-style.md', 'skip' as const]])}
        kept={new Map()}
        drafts={new Map()}
        copiesFor={() => undefined}
        displayNameOf={displayNameOf}
        focusKey={null}
        onDecide={vi.fn()}
        onReset={onReset}
      />,
    );

    expect(screen.queryByText('待你决定')).toBeNull();
    expect(screen.getByText('本次跳过')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: '重新决定' }));
    expect(onReset).toHaveBeenCalled();
  });
});
