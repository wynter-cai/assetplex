/**
 * 分发对话框（redesign-identity-workbench T14）
 *
 * 只列已安装且支持身份的工具；落后工具默认勾选。
 * 状态来自分发索引（D39）：只显示「已是最新 / 旧版 / 状态未知」，不伪造版本号。
 */

import { useEffect, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { useIdentityWriteActions, type IdentityDistributionTarget } from '@/lib/use-identity-workbench';
import { toast } from '@/lib/toast-store';
import { cn } from '@/lib/utils';
import type { IdentityHealth } from '@/lib/identity-status';
import type { SyncResult } from '@/types/api';

interface DistributeDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  targets: IdentityDistributionTarget[];
  currentVersion: number;
  health: IdentityHealth;
  onDistributed: () => void;
}

export function DistributeDialog({
  open,
  onOpenChange,
  targets,
  currentVersion,
  health,
  onDistributed,
}: DistributeDialogProps): JSX.Element {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [results, setResults] = useState<SyncResult[] | null>(null);
  const { distribute } = useIdentityWriteActions();

  useEffect(() => {
    if (!open) return;
    setResults(null);
    setSelected(new Set(targets.filter((target) => target.outdated).map((target) => target.toolId)));
  }, [open, targets]);

  const gated = health === 'needs-attention' || health === 'at-risk';
  const count = selected.size;

  const toggle = (toolId: string, checked: boolean): void => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (checked) next.add(toolId);
      else next.delete(toolId);
      return next;
    });
  };

  const run = (): void => {
    if (count === 0) return;
    if (gated && !window.confirm('最近一次诊断仍有风险，确定仍要分发？')) return;
    distribute.mutate(Array.from(selected), {
      onSuccess: (data) => {
        setResults(data.results);
        const succeeded = data.results.filter((item) => item.success).length;
        toast.success(`已分发到 ${succeeded} 个工具`, {
          description: `当前 v${currentVersion}`,
        });
        onDistributed();
      },
      onError: (error: unknown) => {
        toast.error('分发失败', {
          description: error instanceof Error ? error.message : String(error),
        });
      },
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle className="text-16">分发到工具</DialogTitle>
          <DialogDescription className="text-12">
            把当前 v{currentVersion} 写入已连接的工具目录；写入前会备份各工具旧版。
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2">
          {health === 'stale' && (
            <p className="rounded-md border border-warning/40 bg-warning-soft px-3 py-2 text-13 text-warning">
              正文在上次诊断后有变更，建议先复检再分发。
            </p>
          )}
          {gated && (
            <p className="flex items-start gap-2 rounded-md border border-warning/40 bg-warning-soft px-3 py-2 text-13 text-warning">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              最近一次诊断仍有风险，建议先处理后再分发。
            </p>
          )}

          <div className="max-h-[46vh] space-y-1.5 overflow-y-auto">
            {targets.length === 0 && (
              <p className="text-13 text-muted-foreground">没有已安装且支持身份的工具</p>
            )}
            {targets.map((target) => (
              <label
                key={target.toolId}
                className="flex items-center gap-2.5 rounded-md border px-3 py-2.5 text-13"
              >
                <input
                  type="checkbox"
                  checked={selected.has(target.toolId)}
                  disabled={target.status === 'unknown'}
                  onChange={(event) => toggle(target.toolId, event.target.checked)}
                />
                <span className="min-w-0 flex-1 truncate font-medium">{target.toolName}</span>
                <span
                  className={cn(
                    'shrink-0 text-12',
                    target.status === 'synced' && 'text-success',
                    target.outdated && 'text-warning',
                    target.status === 'unknown' && 'text-muted-foreground',
                  )}
                >
                  {target.status === 'synced'
                    ? '已是最新'
                    : target.status === 'unknown'
                      ? '状态未知'
                      : '旧版'}
                </span>
              </label>
            ))}
          </div>

          {results !== null && (
            <div className="space-y-1 rounded-md border bg-muted/20 p-2.5">
              {results.map((item) => (
                <div key={item.tool} className="flex items-start gap-2 text-12">
                  <span className={item.success ? 'text-success' : 'text-destructive'}>
                    {item.success ? '成功' : '失败'}
                  </span>
                  <span className="font-medium">{item.tool}</span>
                  <span className="min-w-0 flex-1 truncate text-muted-foreground">
                    {item.success
                      ? `${item.itemCount} 个条目已写入`
                      : item.errors.join('；') || '未知原因'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-3 border-t pt-3">
          <span className="mr-auto text-12 text-muted-foreground">
            {distribute.isPending ? '正在分发…' : '失败的工具不影响其他工具'}
          </span>
          <Button
            type="button"
            size="sm"
            className="whitespace-nowrap"
            disabled={count === 0 || distribute.isPending}
            onClick={run}
          >
            {gated ? `仍要分发（${count} 个）` : `分发到 ${count} 个工具`}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
