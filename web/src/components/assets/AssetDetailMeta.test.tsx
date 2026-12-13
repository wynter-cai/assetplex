import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AssetDetailMeta } from './AssetDetailMeta';
import { api } from '@/lib/api';
import type { AssetListItem, DoctorSummaryResponse } from '@/types/api';

/**
 * spec: refine-asset-view-detail（右栏四段：诊断摘要 / 基本信息 / 分发 / 版本历史）
 *
 * 视觉真相源：设计文档/changes/refine-asset-view-detail/prototype.html 的 .col-rail 段落。
 * 硬约束：右栏只有诊断摘要带 border-* 强调边框；分发与版本历史默认折叠且不预先请求。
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

function summaryOf(overrides: Partial<DoctorSummaryResponse> = {}): DoctorSummaryResponse {
  return {
    kind: 'rule',
    hubRelativePath: 'rules/demo.md',
    available: true,
    state: 'valid',
    lastRun: null,
    staleReasons: [],
    aiConfigured: true,
    willCallModel: false,
    ...overrides,
  };
}

interface RenderOptions {
  categoryLabel?: string;
  functionLabel?: string;
  vaultRoot?: string;
}

function renderMeta(asset: AssetListItem, options: RenderOptions = {}): HTMLElement {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { container } = render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <AssetDetailMeta
          asset={asset}
          categoryLabel={options.categoryLabel ?? '规则'}
          functionLabel={options.functionLabel ?? '—'}
          {...(options.vaultRoot === undefined ? {} : { vaultRoot: options.vaultRoot })}
        />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  const root = container.firstElementChild;
  if (!(root instanceof HTMLElement)) throw new Error('AssetDetailMeta 未渲染根节点');
  return root;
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
  vi.spyOn(api, 'getAssetVersions').mockResolvedValue({
    hubRelativePath: 'rules/demo.md',
    retain: 10,
    versions: [],
  });
  vi.spyOn(api, 'getDoctorSummary').mockResolvedValue(summaryOf());
});

describe('AssetDetailMeta 基本信息', () => {
  it('显示类别、职能、来源、更新时间与可复制的绝对路径', () => {
    renderMeta(item(), { vaultRoot: 'D:\\AssetPlex' });

    const meta = screen.getByTestId('asset-detail-meta');
    expect(within(meta).getByText('类别')).toBeInTheDocument();
    expect(within(meta).getByText('规则')).toBeInTheDocument();
    expect(within(meta).getByText('职能')).toBeInTheDocument();
    expect(within(meta).getByText('—')).toBeInTheDocument();
    expect(within(meta).getByText('来源')).toBeInTheDocument();
    expect(within(meta).getByText('我的资产箱')).toBeInTheDocument();
    expect(within(meta).getByText('更新时间')).toBeInTheDocument();

    const button = within(meta).getByRole('button', { name: '复制绝对路径' });
    expect(button).toHaveAttribute('title', '点击复制完整路径');
    expect(button.className).toContain('break-all');
    expect(button.className).toContain('whitespace-normal');
    expect(button.className).toContain('font-mono');
    expect(button).toHaveTextContent('D:\\AssetPlex\\rules\\demo.md');
  });
});

describe('AssetDetailMeta 折叠段', () => {
  it('分发默认折叠，点开后显示逐工具状态', async () => {
    renderMeta(item());

    expect(screen.queryByTestId('asset-detail-distribution')).not.toBeInTheDocument();
    const fold = screen.getByRole('button', { name: /分发/ });
    expect(fold).toHaveAttribute('aria-expanded', 'false');
    expect(fold).toHaveTextContent('1/2 已分发');

    await userEvent.click(fold);

    const section = await screen.findByTestId('asset-detail-distribution');
    expect(fold).toHaveAttribute('aria-expanded', 'true');
    expect(within(section).getByText('TRAE')).toBeInTheDocument();
    expect(within(section).getByText('未选择')).toBeInTheDocument();
  });

  it('版本历史默认折叠且不请求版本接口，点开后才拉取并渲染', async () => {
    const getVersions = vi.mocked(api.getAssetVersions).mockResolvedValue({
      hubRelativePath: 'rules/demo.md',
      retain: 10,
      versions: [
        { version: 2, createdAt: '2026-11-30T10:00:00.000Z', origin: 'restore', summary: '回退自 v1 前自动留版', chars: 10 },
        { version: 1, createdAt: '2026-11-29T10:00:00.000Z', origin: 'diagnosis-apply', summary: '诊断应用前自动留版', chars: 8 },
      ],
    });
    renderMeta(item());

    const fold = screen.getByRole('button', { name: /版本历史/ });
    expect(fold).toHaveTextContent('查看');
    expect(getVersions).not.toHaveBeenCalled();

    await userEvent.click(fold);

    const list = await screen.findByTestId('asset-version-list');
    expect(within(list).getByText('v2')).toBeInTheDocument();
    expect(within(list).getByText('v1')).toBeInTheDocument();
    expect(fold).toHaveTextContent('收起');
    expect(getVersions).toHaveBeenCalledWith('rules/demo.md');
  });
});

describe('AssetDetailMeta 诊断摘要四态', () => {
  it('从未诊断', async () => {
    vi.mocked(api.getDoctorSummary).mockResolvedValue(summaryOf({ state: 'never' }));
    renderMeta(item());
    expect(await screen.findByText('还没有诊断过这个资产')).toBeInTheDocument();
  });

  it('结果有效', async () => {
    vi.mocked(api.getDoctorSummary).mockResolvedValue(summaryOf({ state: 'valid' }));
    renderMeta(item());
    expect(await screen.findByText('结果有效（不会调用模型）')).toBeInTheDocument();
  });

  it('已过期并说明原因', async () => {
    vi.mocked(api.getDoctorSummary).mockResolvedValue(
      summaryOf({ state: 'stale', staleReasons: ['content'] }),
    );
    renderMeta(item());
    expect(await screen.findByText('上次结果，已过期（正文已变更）')).toBeInTheDocument();
  });

  it('摘要读取失败时降级说明', async () => {
    vi.mocked(api.getDoctorSummary).mockResolvedValue(
      summaryOf({ available: false, state: 'never' }),
    );
    renderMeta(item());
    expect(await screen.findByText('摘要暂不可用，不影响查看正文')).toBeInTheDocument();
  });
});

describe('AssetDetailMeta 类别门控与边框约束', () => {
  it('mcp 类别不请求诊断接口，只说明暂不支持', () => {
    const getSummary = vi.mocked(api.getDoctorSummary);
    renderMeta(item({ id: 'mcp/demo.json', category: 'mcp', hubPath: 'mcp/demo.json' }), {
      categoryLabel: 'MCP',
    });

    expect(screen.getByText('该类别暂不支持诊断')).toBeInTheDocument();
    expect(screen.queryByTestId('asset-detail-diagnosis')).not.toBeInTheDocument();
    expect(screen.queryByText(/个问题/)).not.toBeInTheDocument();
    expect(screen.queryByText(/次模型/)).not.toBeInTheDocument();
    expect(getSummary).not.toHaveBeenCalled();
  });

  it('只有诊断摘要是右栏带强调边框的区块', async () => {
    const root = renderMeta(item());
    const diagnosis = await screen.findByTestId('asset-detail-diagnosis');
    expect(diagnosis.className).toContain('border-warning/35');

    const sections = Array.from(root.children);
    expect(sections).toHaveLength(4);
    expect(sections[0]).toBe(diagnosis);
    for (const section of sections.slice(1)) {
      expect(section.className).not.toContain('border');
    }

    const emphasized = Array.from(
      root.querySelectorAll('[class*="border-warning/35"], [class*="border-success/35"]'),
    );
    expect(emphasized).toHaveLength(1);
    expect(emphasized[0]).toBe(diagnosis);
  });
});
