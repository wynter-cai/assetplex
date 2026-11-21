import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api';
import IdentityWorkbench from '@/pages/IdentityWorkbench';
import type { AssetWriteToolCandidate, IdentityDoc, IdentityVersionList } from '@/types/api';

const DOC: IdentityDoc = {
  hubPath: 'identity/profile.md',
  name: '身份档案',
  content: '# 身份档案\n\n## 我是谁\n- 架构师',
  lines: 3,
  chars: 30,
  lastModifiedAt: '2026-11-21T10:00:00.000Z',
  currentVersion: 4,
  supplements: [{ hubPath: 'identity/from-claude.md', sourceTool: 'Claude Code', importedAt: '2026-11-18T09:00:00.000Z', chars: 200 }],
};

const VERSIONS: IdentityVersionList = {
  currentVersion: 4,
  retain: 20,
  versions: [
    { version: 4, createdAt: '2026-11-21T10:00:00.000Z', origin: 'manual', summary: '手动编辑', chars: 30 },
  ],
};

const TOOLS: AssetWriteToolCandidate[] = [
  {
    name: 'trae',
    displayName: 'TRAE',
    installed: true,
    projectLevel: false,
    supportMatrix: {
      identity: { supported: true },
      rule: { supported: true },
      skill: { supported: true },
      mcp: { supported: true },
      memory: { supported: true },
      agent: { supported: true },
    },
  },
  {
    name: 'claude',
    displayName: 'Claude Code',
    installed: true,
    projectLevel: false,
    supportMatrix: {
      identity: { supported: true },
      rule: { supported: true },
      skill: { supported: true },
      mcp: { supported: true },
      memory: { supported: true },
      agent: { supported: true },
    },
  },
];

function renderPage(): ReturnType<typeof render> {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <IdentityWorkbench />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  window.localStorage.clear();
  vi.spyOn(api, 'getIdentityDoc').mockResolvedValue(DOC);
  vi.spyOn(api, 'listIdentityVersions').mockResolvedValue(VERSIONS);
  vi.spyOn(api, 'getDistributionTools').mockResolvedValue({ tools: TOOLS });
  vi.spyOn(api, 'getDistributions').mockResolvedValue({
    generatedAt: '2026-11-21T10:00:00.000Z',
    cached: false,
    partial: false,
    failedTools: [],
    index: {
      'identity/profile.md': [
        { toolId: 'trae', toolName: 'TRAE', status: 'pending' },
        { toolId: 'claude', toolName: 'Claude Code', status: 'synced' },
      ],
    },
    projectTools: [],
  });
});

describe('IdentityWorkbench（T9/T17/T18）', () => {
  it('进入即看到档案、版本与右栏状态，未诊断时主按钮为诊断', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { level: 1, name: '身份档案' })).toBeInTheDocument();
    expect(screen.getByText(/v4 ·/)).toBeInTheDocument();
    expect(screen.getAllByText('未诊断').length).toBeGreaterThan(0);
    expect(screen.getByTestId('identity-primary-action')).toHaveTextContent('AI 深度诊断');
    expect(screen.getByText('Claude Code')).toBeInTheDocument();
  });

  it('健康且工具落后时主按钮变为分发', async () => {
    window.localStorage.setItem(
      'assetplex.identity.last-diagnosis.v1',
      JSON.stringify({
        generatedAt: '2026-11-21T10:00:00.000Z',
        overall: 'healthy',
        suggestionCount: 0,
        docLastModifiedAt: DOC.lastModifiedAt,
      }),
    );
    renderPage();
    await waitFor(() =>
      expect(screen.getByTestId('identity-primary-action')).toHaveTextContent(
        '分发到 1 个工具',
      ),
    );
  });

  it('没有档案时只给一个主操作，不展示诊断与分发', async () => {
    vi.spyOn(api, 'getIdentityDoc').mockRejectedValue(new ApiError('还没有身份档案', 404));
    renderPage();
    expect(await screen.findByText('还没有身份档案')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '从已安装工具导入' })).toBeInTheDocument();
    expect(screen.queryByTestId('identity-primary-action')).not.toBeInTheDocument();
    expect(screen.queryByText('AI 深度诊断')).not.toBeInTheDocument();
  });
});
