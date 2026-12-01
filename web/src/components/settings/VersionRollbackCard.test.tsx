/**
 * 设置页「版本与回退」卡片测试（redesign-asset-lifecycle T14 占位 → T18 落地）
 *
 * spec: asset-lifecycle.spec.md I1 / I2 —— 设置页可选资产、列出版本并回退。
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { VersionRollbackCard } from './VersionRollbackCard';
import { api } from '@/lib/api';
import type { AssetListItem, ListAssetsResponse } from '@/types/api';

function assetItem(hubPath: string, name: string, category: 'rule' | 'skill'): AssetListItem {
  return {
    id: hubPath,
    name,
    category,
    hubPath,
    source: 'manual',
    lastModifiedAt: '2026-11-30T10:00:00.000Z',
    size: 100,
    distributions: [],
    functionCategory: null,
    origin: 'vault',
    distribution: null,
    diagnosis: { state: 'not_diagnosed', label: '未诊断', issueCount: null },
  };
}

const ASSETS: ListAssetsResponse = {
  total: 2,
  items: [
    assetItem('rules/demo.md', '示例规则', 'rule'),
    assetItem('skills/demo/SKILL.md', '示例技能', 'skill'),
  ],
};

function renderCard(): void {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <VersionRollbackCard
        version="0.9.0"
        hub={{ version: '1.0', defaultSyncStrategy: 'hybrid', backupDir: '.backups', autoWatch: false, backupKeepCount: 3 }}
        onPatch={() => undefined}
      />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.restoreAllMocks();
});

describe('VersionRollbackCard 版本与回退（I2）', () => {
  it('保留分区标题与说明，提供资产选择器', async () => {
    vi.spyOn(api, 'listAssetsDetailed').mockResolvedValue(ASSETS);
    renderCard();

    expect(screen.getByTestId('settings-version-rollback')).toBeInTheDocument();
    expect(screen.getByText('版本与回退')).toBeInTheDocument();
    expect(await screen.findByLabelText('选择资产')).toBeInTheDocument();
  });

  it('选择资产后列出其版本，可发起回退', async () => {
    vi.spyOn(api, 'listAssetsDetailed').mockResolvedValue(ASSETS);
    const restore = vi.spyOn(api, 'restoreAssetVersion').mockResolvedValue({
      restored: true,
      saved: { version: 3, createdAt: '2026-12-01T12:00:00.000Z', origin: 'restore', summary: '回退自 v1 前自动留版', restoredFrom: 1, chars: 4 },
      restoredFrom: 1,
      content: 'A\n',
    });
    const getVersions = vi
      .spyOn(api, 'getAssetVersions')
      .mockResolvedValue({
        hubRelativePath: 'rules/demo.md',
        retain: 10,
        versions: [
          { version: 2, createdAt: '2026-11-30T10:00:00.000Z', origin: 'diagnosis-apply', summary: '诊断应用前自动留版', chars: 10 },
          { version: 1, createdAt: '2026-11-29T10:00:00.000Z', origin: 'diagnosis-apply', summary: '诊断应用前自动留版', chars: 8 },
        ],
      });

    renderCard();
    const select = await screen.findByLabelText('选择资产');
    await screen.findByRole('option', { name: '示例规则' });
    await userEvent.selectOptions(select, 'rules/demo.md');

    const list = await screen.findByTestId('asset-version-list');
    expect(within(list).getByText('v2')).toBeInTheDocument();
    expect(getVersions).toHaveBeenCalledWith('rules/demo.md');

    const rows = within(list).getAllByTestId('asset-version-row');
    await userEvent.click(within(rows[1]!).getByRole('button', { name: '回退' }));
    await waitFor(() => expect(restore).toHaveBeenCalledWith('rules/demo.md', 1));
    expect(await screen.findByTestId('asset-version-rollback-done')).toBeInTheDocument();
  });

  it('未选择资产时不请求版本接口', async () => {
    vi.spyOn(api, 'listAssetsDetailed').mockResolvedValue(ASSETS);
    const getVersions = vi.spyOn(api, 'getAssetVersions');
    renderCard();

    await screen.findByLabelText('选择资产');
    await waitFor(() => expect(screen.queryByTestId('asset-version-list')).not.toBeInTheDocument());
    expect(getVersions).not.toHaveBeenCalled();
  });
});
