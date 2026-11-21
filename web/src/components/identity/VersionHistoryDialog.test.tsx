import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { VersionHistoryDialog } from './VersionHistoryDialog';
import type { IdentityVersionList } from '@/types/api';

const versions: IdentityVersionList = {
  currentVersion: 3,
  retain: 20,
  versions: [
    { version: 3, createdAt: '2026-11-21T12:00:00.000Z', origin: 'diagnosis-apply', summary: 'AI 诊断采纳 2 条', chars: 1200 },
    { version: 2, createdAt: '2026-11-20T22:00:00.000Z', origin: 'manual', summary: '手动编辑', chars: 1100 },
    { version: 1, createdAt: '2026-11-18T09:00:00.000Z', origin: 'import', summary: '导入自 Claude Code', chars: 800 },
  ],
};

function renderDialog(onRestore = vi.fn()): ReturnType<typeof render> {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <VersionHistoryDialog
        open
        onOpenChange={vi.fn()}
        versions={versions}
        loading={false}
        error={null}
        onRestore={onRestore}
        restoring={false}
      />
    </QueryClientProvider>,
  );
}

describe('VersionHistoryDialog（T13）', () => {
  it('倒序展示版本并标记当前版', () => {
    renderDialog();
    expect(screen.getByText('v3')).toBeInTheDocument();
    expect(screen.getByText('当前')).toBeInTheDocument();
    expect(screen.getByText('AI 诊断采纳 2 条')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: '退回' })).toHaveLength(2);
  });

  it('对比当前版本展示后端 diff', async () => {
    vi.spyOn(api, 'getIdentityVersion').mockResolvedValue({
      ...versions.versions[1],
      content: '旧正文',
      diffFromCurrent: '-当前正文\n+旧正文',
    });
    renderDialog();
    fireEvent.click(screen.getAllByRole('button', { name: '对比当前' })[0]);
    await waitFor(() => expect(screen.getByText(/旧正文/)).toBeInTheDocument());
  });

  it('回退前二次确认', () => {
    const onRestore = vi.fn();
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderDialog(onRestore);
    fireEvent.click(screen.getAllByRole('button', { name: '退回' })[0]);
    expect(confirmSpy).toHaveBeenCalled();
    expect(onRestore).toHaveBeenCalledWith(2);
    confirmSpy.mockRestore();
  });
});
