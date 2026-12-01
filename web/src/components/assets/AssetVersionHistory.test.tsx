/**
 * 资产版本历史组件测试（redesign-asset-lifecycle T18）
 *
 * spec: asset-lifecycle.spec.md G3 / I2 —— 列出版本、回退（当前内容先留版）、
 * 回退后可再次回退；空态文案诚实。
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { within } from '@testing-library/react';
import { AssetVersionHistory, ASSET_VERSION_ORIGIN_LABELS } from './AssetVersionHistory';
import { api } from '@/lib/api';
import type { AssetVersionListResponse } from '@/types/api';

function versionsResponse(
  versions: Array<{ version: number; origin?: 'diagnosis-apply' | 'restore' | 'manual'; summary?: string }>,
): AssetVersionListResponse {
  return {
    hubRelativePath: 'rules/demo.md',
    retain: 10,
    versions: versions.map((v) => ({
      version: v.version,
      createdAt: '2026-11-30T10:00:00.000Z',
      origin: v.origin ?? 'diagnosis-apply',
      summary: v.summary ?? '诊断应用前自动留版',
      chars: 42,
    })),
  };
}

function renderHistory(props: Partial<Parameters<typeof AssetVersionHistory>[0]> = {}): void {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <AssetVersionHistory hubPath="rules/demo.md" {...props} />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.restoreAllMocks();
});

describe('AssetVersionHistory 版本列表（G3）', () => {
  it('按倒序列出版本号、来源标签与时间', async () => {
    vi.spyOn(api, 'getAssetVersions').mockResolvedValue(
      versionsResponse([
        { version: 2, origin: 'restore', summary: '回退自 v1 前自动留版' },
        { version: 1 },
      ]),
    );
    renderHistory();

    const list = await screen.findByTestId('asset-version-list');
    const rows = within(list).getAllByTestId('asset-version-row');
    expect(rows).toHaveLength(2);
    expect(within(list).getByText('v2')).toBeInTheDocument();
    expect(within(list).getByText('v1')).toBeInTheDocument();
    expect(within(list).getByText(ASSET_VERSION_ORIGIN_LABELS.restore)).toBeInTheDocument();
    expect(within(list).getByText(ASSET_VERSION_ORIGIN_LABELS['diagnosis-apply'])).toBeInTheDocument();
  });

  it('没有版本时显示诚实空态，不渲染回退按钮', async () => {
    vi.spyOn(api, 'getAssetVersions').mockResolvedValue(versionsResponse([]));
    renderHistory();

    expect(await screen.findByTestId('asset-version-empty')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '回退' })).not.toBeInTheDocument();
  });

  it('列表读取失败时显示失败提示，不用空态冒充', async () => {
    vi.spyOn(api, 'getAssetVersions').mockRejectedValue(new Error('boom'));
    renderHistory();

    expect(await screen.findByTestId('asset-version-error')).toBeInTheDocument();
  });
});

describe('AssetVersionHistory 回退（I2）', () => {
  it('点回退调用 restore API，成功后刷新列表（可再次回退）', async () => {
    const restore = vi
      .spyOn(api, 'restoreAssetVersion')
      .mockResolvedValue({
        restored: true,
        saved: { version: 3, createdAt: '2026-12-01T12:00:00.000Z', origin: 'restore', summary: '回退自 v1 前自动留版', restoredFrom: 1, chars: 4 },
        restoredFrom: 1,
        content: 'A\n',
      });
    const getVersions = vi
      .spyOn(api, 'getAssetVersions')
      .mockResolvedValueOnce(versionsResponse([{ version: 2 }, { version: 1 }]))
      .mockResolvedValueOnce(versionsResponse([{ version: 3, origin: 'restore' }, { version: 2 }, { version: 1 }]));

    renderHistory();

    // 初始 v2 是当前版（最新）：无回退按钮、显示「当前版本」；v1 可回退
    const rows = await screen.findAllByTestId('asset-version-row');
    expect(within(rows[0]!).queryByRole('button', { name: '回退' })).not.toBeInTheDocument();
    expect(within(rows[0]!).getByText('当前版本')).toBeInTheDocument();
    const rollbackV1 = within(rows[1]!).getByRole('button', { name: '回退' });

    await userEvent.click(rollbackV1);
    await waitFor(() => expect(restore).toHaveBeenCalledWith('rules/demo.md', 1));
    // 列表刷新后出现新版本 v3（回退留版），此时 v3 为当前版，v2 重新可回退（回退后可再次回退）
    await waitFor(() => expect(getVersions).toHaveBeenCalledTimes(2));
    const refreshed = await screen.findAllByTestId('asset-version-row');
    expect(within(refreshed[0]!).getByText('v3')).toBeInTheDocument();
    expect(within(refreshed[1]!).getByRole('button', { name: '回退' })).toBeEnabled();
    expect(screen.getByTestId('asset-version-rollback-done')).toBeInTheDocument();
  });

  it('回退失败时显示错误提示，不假报成功', async () => {
    vi.spyOn(api, 'restoreAssetVersion').mockRejectedValue(new Error('版本不存在或已被清理'));
    vi.spyOn(api, 'getAssetVersions').mockResolvedValue(versionsResponse([{ version: 2 }, { version: 1 }]));
    renderHistory();

    const rows = await screen.findAllByTestId('asset-version-row');
    await userEvent.click(within(rows[1]!).getByRole('button', { name: '回退' }));
    expect(await screen.findByTestId('asset-version-rollback-error')).toHaveTextContent('版本不存在或已被清理');
  });
});
