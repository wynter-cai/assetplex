/**
 * 分发执行结果卡片
 *
 * T19（spec H2）：聚合行保留原口径；接口带回逐项 items 时逐条展示
 * 已写入 / 已跳过 / 失败状态，失败附原因。
 */

import { Badge } from '@/components/ui/badge';
import type { SyncResult, SyncResultItem } from '@/types/api';
import { toolDisplayName } from './sync-display';

const ITEM_STATUS_META: Record<SyncResultItem['status'], { label: string; variant: 'success' | 'outline' | 'destructive' }> = {
  written: { label: '已写入', variant: 'success' },
  skipped: { label: '已跳过', variant: 'outline' },
  failed: { label: '失败', variant: 'destructive' },
};

export function SyncResultCard({ result }: { result: SyncResult }): JSX.Element {
  const display = toolDisplayName(result.tool);
  return (
    <div className="rounded-lg border p-3" data-testid={`sync-result-card-${result.tool}`}>
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium">{display}</span>
        <Badge variant={result.success ? 'success' : 'destructive'}>
          {result.success ? '成功' : '失败'}
        </Badge>
      </div>
      <div className="mt-1 text-xs text-muted-foreground">
        分发 {result.itemCount} 项，跳过 {result.skippedCount} 项，耗时 {result.durationMs}ms
      </div>
      {result.errors.map((e, i) => (
        <div key={i} className="mt-1 text-xs text-destructive">错误：{e}</div>
      ))}
      {result.warnings.map((w, i) => (
        <div key={i} className="mt-1 text-xs text-warning">警告：{w}</div>
      ))}
      {result.items && result.items.length > 0 && (
        <div className="mt-2 space-y-1 border-t pt-2" data-testid="sync-item-list">
          {result.items.map((item, i) => {
            const meta = ITEM_STATUS_META[item.status];
            return (
              <div
                key={`${item.targetPath}-${i}`}
                className="flex items-start gap-2 text-xs"
                data-testid={`sync-item-${item.status}`}
              >
                <Badge variant={meta.variant} className="shrink-0 px-1.5 py-0">{meta.label}</Badge>
                <div className="min-w-0 flex-1">
                  <div className="font-mono truncate">{item.targetPath}</div>
                  {item.reason && <div className="text-muted-foreground">{item.reason}</div>}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
