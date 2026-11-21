import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { DistributeDialog } from './DistributeDialog';
import type { IdentityDistributionTarget } from '@/lib/use-identity-workbench';

const targets: IdentityDistributionTarget[] = [
  { toolId: 'trae', toolName: 'TRAE', status: 'pending', outdated: true },
  { toolId: 'claude', toolName: 'Claude Code', status: 'synced', outdated: false },
  { toolId: 'codex', toolName: 'Codex', status: 'unknown', outdated: false },
];

function renderDialog(health: 'healthy' | 'needs-attention' = 'healthy'): ReturnType<typeof render> {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <DistributeDialog
        open
        onOpenChange={vi.fn()}
        targets={targets}
        currentVersion={4}
        health={health}
        onDistributed={vi.fn()}
      />
    </QueryClientProvider>,
  );
}

describe('DistributeDialog（T14）', () => {
  it('落后工具默认勾选，最新与未知不勾', () => {
    renderDialog();
    const boxes = screen.getAllByRole('checkbox') as HTMLInputElement[];
    expect(boxes[0].checked).toBe(true);
    expect(boxes[1].checked).toBe(false);
    expect(boxes[2].checked).toBe(false);
    expect(boxes[2].disabled).toBe(true);
    expect(screen.getByRole('button', { name: '分发到 1 个工具' })).toBeEnabled();
  });

  it('分发后逐工具展示成功与失败原因', async () => {
    vi.spyOn(api, 'runSync').mockResolvedValue({
      results: [
        { tool: 'trae', success: true, itemCount: 3, skippedCount: 0, errors: [], warnings: [], durationMs: 10 },
      ],
    });
    renderDialog();
    fireEvent.click(screen.getByRole('button', { name: '分发到 1 个工具' }));
    await waitFor(() => expect(screen.getByText('成功')).toBeInTheDocument());
    expect(screen.getByText('3 个条目已写入')).toBeInTheDocument();
  });

  it('诊断有风险时要求二次确认', () => {
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);
    vi.spyOn(api, 'runSync').mockResolvedValue({ results: [] });
    renderDialog('needs-attention');
    fireEvent.click(screen.getByRole('button', { name: '仍要分发（1 个）' }));
    expect(confirmSpy).toHaveBeenCalled();
    expect(api.runSync).not.toHaveBeenCalled();
    confirmSpy.mockRestore();
  });
});
