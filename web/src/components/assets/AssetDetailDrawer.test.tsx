import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AssetDetailDrawer } from './AssetDetailDrawer';
import { api } from '@/lib/api';
import type { AssetListItem, DiagnosisReport } from '@/types/api';

/**
 * spec: redesign-asset-lifecycle D6/E1/E3
 * 抽屉基础信息、逐工具分发状态、版本历史入口、去诊断、路径复制与长路径换行。
 */

function item(overrides: Partial<AssetListItem> = {}): AssetListItem {
  return {
    id: 'rules/demo.md',
    name: '示例规则',
    category: 'rule',
    hubPath: 'rules/demo.md',
    source: 'manual',
    lastModifiedAt: '2026-10-01T08:30:00.000Z',
    size: 100,
    distributions: [],
    functionCategory: null,
    origin: 'vault',
    distribution: {
      synced: 1,
      total: 2,
      partial: false,
      tools: [
        { toolId: 'trae', toolName: 'TRAE', synced: true, reason: null },
        { toolId: 'claude', toolName: 'Claude Code', synced: false, reason: 'not_selected' },
      ],
    },
    diagnosis: { state: 'not_diagnosed', label: '未诊断', issueCount: null },
    ...overrides,
  };
}

function renderDrawer(
  asset: AssetListItem,
  onClose = vi.fn(),
): { onClose: typeof onClose; rerenderAsset: (next: AssetListItem) => void } {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const element = (next: AssetListItem): JSX.Element => (
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <AssetDetailDrawer asset={next} open onClose={onClose} />
      </MemoryRouter>
    </QueryClientProvider>
  );
  const { rerender } = render(element(asset));
  return { onClose, rerenderAsset: (next: AssetListItem) => rerender(element(next)) };
}

function baseReport(overrides: Partial<DiagnosisReport> = {}): DiagnosisReport {
  return {
    kind: 'rule',
    hubRelativePath: 'rules/demo.md',
    overall: 'healthy',
    issues: [],
    criteriaUsed: [],
    criteriaSkipped: 0,
    cached: false,
    mechanicalOnly: false,
    model: '',
    generatedAt: '2026-10-18T00:00:00.000Z',
    ...overrides,
  };
}

beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(api, 'getVaultRoot').mockResolvedValue({
    root: 'D:\\AssetPlex',
    source: 'pointer',
    envLocked: false,
    suggestedRoot: 'D:\\AssetPlex',
    onSystemDrive: false,
    isVault: true,
    exists: true,
    assetFileCount: 0,
    totalBytes: 0,
  });
  vi.spyOn(api, 'getAsset').mockResolvedValue({ ...item(), content: '# 正文预览' });
  vi.spyOn(api, 'getDoctorSummary').mockResolvedValue({
    kind: 'rule',
    hubRelativePath: 'rules/demo.md',
    available: true,
    state: 'never',
    lastRun: null,
    staleReasons: [],
    aiConfigured: true,
    willCallModel: true,
  });
  vi.spyOn(api, 'doctorDiagnose').mockResolvedValue(baseReport());
  vi.spyOn(api, 'getDistributions').mockResolvedValue({
    generatedAt: '2026-10-01T00:00:00.000Z',
    cached: false,
    partial: false,
    failedTools: [],
    index: {
      'rules/demo.md': [{ toolId: 'trae', toolName: 'TRAE', status: 'synced' }],
    },
    projectTools: [],
  });
});

describe('AssetDetailDrawer 基础信息（E1）', () => {
  it('显示名称、类别、职能、来源、绝对路径、更新时间与正文预览', async () => {
    renderDrawer(item());

    const dialog = await screen.findByRole('dialog', { name: '资产详情' });
    expect(within(dialog).getByRole('heading', { name: '示例规则' })).toBeInTheDocument();
    const meta = within(dialog).getByTestId('asset-detail-meta');
    expect(within(meta).getByText('类别')).toBeInTheDocument();
    expect(within(meta).getByText('规则')).toBeInTheDocument();
    expect(within(meta).getByText('职能')).toBeInTheDocument();
    expect(within(meta).getByText('—')).toBeInTheDocument();
    expect(within(meta).getByText('来源')).toBeInTheDocument();
    expect(within(meta).getByText('我的资产箱')).toBeInTheDocument();
    expect(within(meta).getByText('更新时间')).toBeInTheDocument();
    // 资产箱根目录异步读取：落地后路径从相对路径升级为完整绝对路径
    await waitFor(() =>
      expect(within(meta).getByRole('button', { name: '复制绝对路径' }))
        .toHaveTextContent('D:\\AssetPlex\\rules\\demo.md'),
    );

    expect(await within(dialog).findByRole('heading', { name: '正文预览' })).toBeInTheDocument();
  });

  it('技能行显示九类职能标签', async () => {
    renderDrawer(item({ category: 'skill', functionCategory: 'research', hubPath: 'skills/r/SKILL.md' }));
    const meta = await screen.findByTestId('asset-detail-meta');
    expect(within(meta).getByText('研究调研')).toBeInTheDocument();
  });

  it('逐工具分发状态显示状态与原因，并复用 DistributionBadge', async () => {
    renderDrawer(item());
    const dialog = await screen.findByRole('dialog', { name: '资产详情' });
    await userEvent.click(within(dialog).getByRole('button', { name: /分发/ }));
    const section = await screen.findByTestId('asset-detail-distribution');
    expect(within(section).getByText('TRAE')).toBeInTheDocument();
    expect(within(section).getByText('已分发')).toBeInTheDocument();
    expect(within(section).getByText('Claude Code')).toBeInTheDocument();
    expect(within(section).getByText('未选择')).toBeInTheDocument();
    // 圆点真值来自分发索引（DistributionBadge 复用）
    expect(await screen.findByTestId('distribution-dot-trae')).toBeInTheDocument();
  });

  it('提供版本历史入口（P1 只读）与「去诊断」入口', async () => {
    renderDrawer(item());
    const dialog = await screen.findByRole('dialog', { name: '资产详情' });
    expect(within(dialog).getByRole('button', { name: /版本历史/ })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: '去诊断' })).toBeInTheDocument();
    expect(within(dialog).queryByRole('link', { name: '去诊断' })).toBeNull();
  });

  it('点去诊断切到诊断视图且不发起诊断', async () => {
    const diagnose = vi.spyOn(api, 'doctorDiagnose').mockResolvedValue(baseReport());
    renderDrawer(item());
    const dialog = await screen.findByRole('dialog', { name: '资产详情' });

    await userEvent.click(within(dialog).getByRole('button', { name: '去诊断' }));

    expect(await screen.findByRole('button', { name: '开始诊断' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /返回正文/ })).toBeInTheDocument();
    // 切视图只是换个面板，零模型调用
    expect(diagnose).not.toHaveBeenCalled();
    expect(within(dialog).queryByRole('button', { name: '去诊断' })).toBeNull();
  });

  it('返回正文恢复正文视图', async () => {
    renderDrawer(item());
    const dialog = await screen.findByRole('dialog', { name: '资产详情' });

    await userEvent.click(within(dialog).getByRole('button', { name: '去诊断' }));
    await screen.findByRole('button', { name: '开始诊断' });

    await userEvent.click(screen.getByRole('button', { name: /返回正文/ }));

    expect(await screen.findByRole('heading', { name: '正文预览' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '开始诊断' })).toBeNull();
  });

  it('不支持诊断的类别不显示去诊断', async () => {
    renderDrawer(item({ category: 'mcp', hubPath: 'mcp/demo.json', id: 'mcp/demo.json' }));
    const dialog = await screen.findByRole('dialog', { name: '资产详情' });

    expect(within(dialog).queryByRole('button', { name: '去诊断' })).toBeNull();
    expect(await within(dialog).findByText('该类别暂不支持诊断')).toBeInTheDocument();
  });

  it('重新打开同一资产回到正文视图', async () => {
    const { rerenderAsset } = renderDrawer(item());
    const dialog = await screen.findByRole('dialog', { name: '资产详情' });

    await userEvent.click(within(dialog).getByRole('button', { name: '去诊断' }));
    await screen.findByRole('button', { name: '开始诊断' });

    rerenderAsset(item({ id: 'rules/other.md', hubPath: 'rules/other.md', name: '另一个规则' }));

    expect(await screen.findByRole('heading', { name: '正文预览' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '开始诊断' })).toBeNull();
  });

  it('点击版本历史展示真实版本列表（P2，redesign-asset-lifecycle T18）', async () => {
    vi.spyOn(api, 'getAssetVersions').mockResolvedValue({
      hubRelativePath: 'rules/demo.md',
      retain: 10,
      versions: [
        { version: 2, createdAt: '2026-11-30T10:00:00.000Z', origin: 'restore', summary: '回退自 v1 前自动留版', chars: 10 },
        { version: 1, createdAt: '2026-11-29T10:00:00.000Z', origin: 'diagnosis-apply', summary: '诊断应用前自动留版', chars: 8 },
      ],
    });
    renderDrawer(item());
    const dialog = await screen.findByRole('dialog', { name: '资产详情' });

    await userEvent.click(within(dialog).getByRole('button', { name: /版本历史/ }));
    const list = await screen.findByTestId('asset-version-list');
    expect(within(list).getByText('v2')).toBeInTheDocument();
    expect(within(list).getByText('v1')).toBeInTheDocument();
  });

  it('版本历史未展开时不请求版本接口', async () => {
    const getVersions = vi.spyOn(api, 'getAssetVersions').mockResolvedValue({
      hubRelativePath: 'rules/demo.md',
      retain: 10,
      versions: [],
    });
    renderDrawer(item());
    await screen.findByRole('dialog', { name: '资产详情' });
    await waitFor(() =>
      expect(screen.getByRole('heading', { name: '正文预览' })).toBeInTheDocument(),
    );
    expect(getVersions).not.toHaveBeenCalled();
  });

  it('P1 不在抽屉内提供应用建议（E2 留空位）', async () => {
    renderDrawer(item());
    const dialog = await screen.findByRole('dialog', { name: '资产详情' });
    expect(within(dialog).queryByText(/应用建议/)).not.toBeInTheDocument();
  });
});

describe('AssetDetailDrawer 路径可用（E3）', () => {
  it('点击路径复制完整绝对路径并提示已复制，长路径可换行', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });
    renderDrawer(item());

    const button = await screen.findByRole('button', { name: '复制绝对路径' });
    expect(button.className).toContain('break-all');
    expect(button.className).toContain('whitespace-normal');
    expect(button).not.toHaveTextContent('…');
    await waitFor(() =>
      expect(button).toHaveTextContent('D:\\AssetPlex\\rules\\demo.md'),
    );

    await userEvent.click(button);
    expect(writeText).toHaveBeenCalledWith('D:\\AssetPlex\\rules\\demo.md');
    expect(await screen.findByText('已复制')).toBeInTheDocument();
  });
});
