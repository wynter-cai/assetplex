/**
 * 分发同步合并页测试（redesign-asset-lifecycle T13-2）
 *
 * spec: specs/asset-lifecycle.spec.md Scenario H1
 * 断言重点：上半已连接工具卡（连接状态 / 各类别同步数 / 能力支持），
 * 下半待同步清单与一键同步入口，工具连接管理入口在 /distribution/tools。
 * 数字一律取接口，未连接与读不到时不编数字（spec 不变量 5）。
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within, type RenderResult } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import Distribution from './Distribution';
import { api } from '@/lib/api';
import type {
  AssetWriteToolCandidate,
  SyncPlan,
  ToolAssetCounts,
  ToolStatus,
} from '@/types/api';

vi.mock('@/lib/api', () => ({
  api: {
    getTools: vi.fn(),
    getSyncPlan: vi.fn(),
    runSync: vi.fn(),
    getToolDetail: vi.fn(),
    getDistributionTools: vi.fn(),
    getAssetCategories: vi.fn(),
  },
}));

const TOOLS: ToolStatus[] = [
  { name: 'trae-cn', installed: true, configDirExists: true, configDir: 'demo/trae', enabled: true, version: '3.2.1' },
  { name: 'workbuddy', installed: true, configDirExists: true, configDir: 'demo/wb', enabled: true },
  { name: 'qoder', installed: true, configDirExists: true, configDir: 'demo/qoder', enabled: true },
  { name: 'codex', installed: false, configDirExists: false, configDir: 'demo/codex', enabled: false },
];

function counts(overrides: Partial<ToolAssetCounts> = {}): ToolAssetCounts {
  return {
    byCategory: {
      skill: { library: 8, synced: 6, pendingImport: 0 },
      rule: { library: 4, synced: 4, pendingImport: 1 },
    },
    projectCount: null,
    partial: false,
    failedTools: [],
    generatedAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

function matrix(supported: string[]): AssetWriteToolCandidate['supportMatrix'] {
  const all = ['identity', 'rule', 'skill', 'mcp', 'memory', 'agent'];
  return all.reduce<AssetWriteToolCandidate['supportMatrix']>((acc, code) => {
    acc[code as keyof AssetWriteToolCandidate['supportMatrix']] = supported.includes(code)
      ? { supported: true }
      : { supported: false, reason: `此工具不支持${code}类别，已跳过` };
    return acc;
  }, {} as AssetWriteToolCandidate['supportMatrix']);
}

const CANDIDATES: AssetWriteToolCandidate[] = [
  { name: 'trae-cn', displayName: 'TRAE 中国版', installed: true, supportMatrix: matrix(['identity', 'rule', 'skill', 'memory', 'agent']), projectLevel: false },
  { name: 'workbuddy', displayName: 'WorkBuddy', installed: true, supportMatrix: matrix(['identity', 'rule', 'skill', 'mcp', 'memory', 'agent']), projectLevel: false },
  { name: 'qoder', displayName: 'Qoder', installed: true, supportMatrix: matrix(['identity', 'rule', 'skill', 'mcp', 'memory', 'agent']), projectLevel: true, projectCount: 2 },
  { name: 'codex', displayName: 'OpenAI Codex', installed: false, supportMatrix: matrix(['identity', 'rule', 'skill']), projectLevel: false },
];

function planItem(type: string, relativePath: string, action: string, warning?: string): SyncPlan['items'][number] {
  return {
    item: { type, relativePath, absolutePath: `hub/${relativePath}` },
    target: { tool: 'trae-cn', targetPath: 'tool/skills', strategy: 'symlink', isDirectory: true },
    action,
    warning,
  } as unknown as SyncPlan['items'][number];
}

const PLANS: SyncPlan[] = [
  {
    tool: 'trae-cn',
    toolInstalled: true,
    items: [
      planItem('skill', 'skills/demo-skill/SKILL.md', 'symlink'),
      planItem('rule', 'rules/demo.md', 'copy', '目标已存在，将被覆盖'),
      planItem('identity', 'identity/profile.md', 'skip'),
    ],
  },
  { tool: 'workbuddy', toolInstalled: true, items: [] },
  { tool: 'qoder', toolInstalled: true, items: [] },
];

function renderPage(
  plans: SyncPlan[] = PLANS,
  toolCounts: ToolAssetCounts | null = counts(),
): RenderResult {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  vi.mocked(api.getSyncPlan).mockResolvedValue({ plans });
  vi.mocked(api.getToolDetail).mockImplementation(async (name: string) => ({
    tool: TOOLS.find((tool) => tool.name === name) ?? TOOLS[0],
    assetCounts: name === 'trae-cn' ? toolCounts : null,
  }));
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/distribution']}>
        <Distribution />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.getTools).mockResolvedValue({ tools: TOOLS });
  vi.mocked(api.getDistributionTools).mockResolvedValue({ tools: CANDIDATES });
  vi.mocked(api.getAssetCategories).mockResolvedValue({ categories: [], declaredAt: '' });
  vi.mocked(api.runSync).mockResolvedValue({ results: [] } as never);
});

describe('分发同步页 · 已连接工具卡（spec H1 上半）', () => {
  it('已连接工具成卡展示连接状态，未连接工具不进卡区并如实计数', async () => {
    renderPage();
    expect(await screen.findByTestId('distribution-tool-card-trae-cn')).toBeInTheDocument();
    expect(screen.getByTestId('distribution-tool-card-workbuddy')).toBeInTheDocument();
    expect(screen.getByTestId('distribution-tool-card-qoder')).toBeInTheDocument();
    expect(screen.queryByTestId('distribution-tool-card-codex')).toBeNull();
    expect(screen.getByText('另有 1 个工具未连接：OpenAI Codex')).toBeInTheDocument();
    expect(within(screen.getByTestId('distribution-tool-card-trae-cn')).getByText('已连接')).toBeInTheDocument();
  });

  it('卡内各类别同步数取接口数字，并给出待同步项数', async () => {
    renderPage();
    const card = await screen.findByTestId('distribution-tool-card-trae-cn');
    expect(await within(card).findByTestId('tool-sync-skill')).toHaveTextContent('技能 已分发 6 / 我的库 8');
    expect(within(card).getByTestId('tool-sync-rule')).toHaveTextContent('规则 已分发 4 / 我的库 4');
    expect(within(card).getByText('2 项待分发')).toBeInTheDocument();
    expect(within(card).getByText('其中 1 处冲突')).toBeInTheDocument();
    expect(within(card).getByText('上次分发：暂无记录')).toBeInTheDocument();
    expect(within(card).getByTestId('tool-progress')).toHaveTextContent('已分发 10 / 12');
  });

  it('计数读不到时显示「分发状态暂不可用」，不用 0 冒充', async () => {
    const { container } = renderPage(PLANS, null);
    const card = await screen.findByTestId('distribution-tool-card-trae-cn');
    expect(await within(card).findByText('分发状态暂不可用')).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/已分发 0/);
  });

  it('能力支持给出支持类别数与不支持原因', async () => {
    renderPage();
    const card = await screen.findByTestId('distribution-tool-card-trae-cn');
    expect(await within(card).findByTestId('tool-support')).toHaveTextContent('支持 5/6 类');
    expect(within(card).getByText('不支持 MCP')).toBeInTheDocument();
  });

  it('项目级工具按项目表达，不铺类别数字与不支持徽章', async () => {
    renderPage();
    const card = await screen.findByTestId('distribution-tool-card-qoder');
    expect(await within(card).findByTestId('tool-sync-project')).toHaveTextContent('按项目分发 · 已接入 2 个项目');
    expect(within(card).queryByTestId('tool-support')).toBeNull();
    expect(within(card).queryAllByText(/^不支持 /)).toHaveLength(0);
  });
});

describe('分发同步页 · 待同步清单与一键同步（spec H1 下半）', () => {
  it('待同步清单渲染逐工具条目与动作说明', async () => {
    renderPage();
    const section = await screen.findByTestId('distribution-pending');
    expect(await within(section).findByText('skills/demo-skill/SKILL.md')).toBeInTheDocument();
    expect(within(section).getByText('目标已存在，将被覆盖')).toBeInTheDocument();
    // skip 项不进入待同步清单
    expect(within(section).queryByText('identity/profile.md')).toBeNull();
  });

  it('一键同步先弹影响预览，确认后才调用同步接口', async () => {
    renderPage();
    const button = await screen.findByRole('button', { name: /确认分发/ });
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);
    // 确认前零写入
    expect(api.runSync).not.toHaveBeenCalled();
    expect(await screen.findByTestId('sync-preview-dialog')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('sync-confirm'));
    await waitFor(() => expect(api.runSync).toHaveBeenCalledWith(['trae-cn'], false, { backup: true }));
  });

  it('取消影响预览后不执行同步', async () => {
    renderPage();
    const button = await screen.findByRole('button', { name: /确认分发/ });
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);
    fireEvent.click(await screen.findByRole('button', { name: '取消' }));
    expect(api.runSync).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(screen.queryByTestId('sync-preview-dialog')).not.toBeInTheDocument(),
    );
  });

  it('预览开关打开后一键同步走 dryRun，不弹确认框', async () => {
    renderPage();
    fireEvent.click(await screen.findByRole('switch', { name: '预览模式' }));
    const button = await screen.findByRole('button', { name: /只看差异/ });
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);
    expect(screen.queryByTestId('sync-preview-dialog')).toBeNull();
    await waitFor(() => expect(api.runSync).toHaveBeenCalledWith(['trae-cn'], true, { backup: true }));
  });

  it('没有待同步内容时给出最新态说明并禁用一键同步', async () => {
    renderPage([{ tool: 'workbuddy', toolInstalled: true, items: [] }]);
    expect(await screen.findByText('所有已连接工具均已是最新状态')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /确认分发/ })).toBeDisabled();
  });

  it('默认全部有待同步项的工具被勾选，取消勾选后只推剩余工具', async () => {
    renderPage([
      { tool: 'trae-cn', toolInstalled: true, items: [planItem('skill', 'skills/demo-skill/SKILL.md', 'symlink')] },
      { tool: 'workbuddy', toolInstalled: true, items: [planItem('rule', 'rules/other.md', 'copy')] },
    ]);
    const wbToggle = await screen.findByRole('checkbox', { name: /WorkBuddy/ });
    expect(wbToggle).toBeChecked();
    fireEvent.click(wbToggle);
    const button = screen.getByRole('button', { name: /确认分发/ });
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);
    fireEvent.click(await screen.findByTestId('sync-confirm'));
    await waitFor(() => expect(api.runSync).toHaveBeenCalledWith(['trae-cn'], false, { backup: true }));
  });

  it('影响范围逐字显示，与同步页同一口径', async () => {
    renderPage();
    expect(await screen.findByText('2 项待分发 · 1 处冲突')).toBeInTheDocument();
  });
});

describe('分发影响预览（redesign-asset-lifecycle T19，spec H2）', () => {
  it('预览框按 新增/覆盖/跳过 分类并展示原因，跳过项也进预览', async () => {
    renderPage();
    const run = await screen.findByRole('button', { name: /确认分发/ });
    await waitFor(() => expect(run).toBeEnabled());
    fireEvent.click(run);
    const dialog = await screen.findByTestId('sync-preview-dialog');
    // 分类标签与条目（精确匹配徽章文案，不与摘要行混算）
    expect(within(dialog).getByText('新增')).toBeInTheDocument();
    expect(within(dialog).getByText('覆盖')).toBeInTheDocument();
    expect(within(dialog).getByText('跳过')).toBeInTheDocument();
    // 新增条目
    expect(within(dialog).getByText('skills/demo-skill/SKILL.md')).toBeInTheDocument();
    // 覆盖条目带预警原文
    expect(within(dialog).getByText('目标已存在，将被覆盖')).toBeInTheDocument();
    // 跳过条目带原因（待同步清单里不出现，预览里如实列出）
    expect(within(dialog).getByText('identity/profile.md')).toBeInTheDocument();
    // 摘要计数
    expect(within(dialog).getByTestId('sync-preview-summary')).toHaveTextContent(
      '新增 1 · 覆盖 1 · 跳过 1',
    );
  });

  it('确认前不触发任何写接口（零写入）', async () => {
    renderPage();
    const run = await screen.findByRole('button', { name: /确认分发/ });
    await waitFor(() => expect(run).toBeEnabled());
    fireEvent.click(run);
    await screen.findByTestId('sync-preview-dialog');
    expect(api.runSync).not.toHaveBeenCalled();
  });

  it('同步后逐项回显 written/skipped/failed 状态', async () => {
    vi.mocked(api.runSync).mockResolvedValue({
      results: [
        {
          tool: 'trae-cn',
          success: false,
          itemCount: 1,
          skippedCount: 1,
          errors: ['tool/rules/demo.md: demo write failure'],
          warnings: [],
          durationMs: 12,
          items: [
            { targetPath: 'tool/skills/demo-skill/SKILL.md', status: 'written' },
            { targetPath: 'tool/rules/demo.md', status: 'failed', reason: 'demo write failure' },
          ],
        },
      ],
    } as never);
    renderPage();
    const run = await screen.findByRole('button', { name: /确认分发/ });
    await waitFor(() => expect(run).toBeEnabled());
    fireEvent.click(run);
    fireEvent.click(await screen.findByTestId('sync-confirm'));
    const card = await screen.findByTestId('sync-result-card-trae-cn');
    expect(await within(card).findByTestId('sync-item-written')).toHaveTextContent(
      'tool/skills/demo-skill/SKILL.md',
    );
    expect(within(card).getByTestId('sync-item-failed')).toHaveTextContent('demo write failure');
  });
});

describe('分发口径与文案（refine-ux-p0-p2 T6）', () => {
  it('顶部摘要数字可加总：待分发 / 涉及资产 / 冲突 / 已连接 / 其余已一致', async () => {
    renderPage();
    await waitFor(async () => {
      const summary = await screen.findByTestId('distribution-summary');
      expect(summary).toHaveTextContent('2 项待分发');
      expect(summary).toHaveTextContent('涉及 2 个资产');
      expect(summary).toHaveTextContent('1 处冲突需你确认');
      expect(summary).toHaveTextContent('已连接 3 个工具');
      expect(summary).toHaveTextContent('其余 10 项已一致');
    });
  });

  it('冲突单独成节，提供看差异 / 保留工具里的版本 / 用资产箱的覆盖', async () => {
    renderPage();
    const section = await screen.findByTestId('distribution-conflicts');
    expect(
      within(section).getByText('1 处冲突，分发会覆盖你在工具里改过的内容'),
    ).toBeInTheDocument();
    expect(within(section).getByText('rules/demo.md')).toBeInTheDocument();
    expect(within(section).getByRole('button', { name: '看差异' })).toBeInTheDocument();

    fireEvent.click(within(section).getByRole('button', { name: '保留工具里的版本' }));
    expect(
      within(section).getByText(/已把 TRAE 中国版 移出本次分发/),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /确认分发/ })).toBeDisabled();

    fireEvent.click(within(section).getByRole('button', { name: '用资产箱的覆盖' }));
    expect(within(section).getByText('本次会用资产箱的版本覆盖')).toBeInTheDocument();
  });

  it('预览模式旁说明只算差异，按钮文案在只看差异 / 确认分发之间切换', async () => {
    renderPage();
    expect(await screen.findByText('开启后只计算差异、不写入文件')).toBeInTheDocument();
    expect(screen.getByText('确认后会写入本地文件')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: /确认分发/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('switch', { name: '预览模式' }));
    expect(await screen.findByRole('button', { name: /只看差异/ })).toBeInTheDocument();
    expect(screen.getByText('只看差异，不写入文件')).toBeInTheDocument();
  });

  it('底部人话说明备份与不回传，页面不再出现「待同步」「执行同步」', async () => {
    renderPage();
    expect(
      await screen.findByText(/分发只会写本地文件，不会上传任何内容/),
    ).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('待同步');
    expect(document.body.textContent).not.toContain('执行同步');
  });
});

describe('分发同步页 · 工具连接管理入口（spec H1）', () => {
  it('连接管理入口指向 /distribution/tools，页面自身不再占一级导航', async () => {
    renderPage();
    const link = await screen.findByRole('link', { name: /工具连接管理/ });
    expect(link).toHaveAttribute('href', '/distribution/tools');
  });
});
