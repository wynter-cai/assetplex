/**
 * 分发影响预览确认框（redesign-asset-lifecycle T19，spec H2）
 *
 * 数据全部来自既有 /sync/plan 计划（经 buildSyncPreview 分类），
 * 不重算口径；确认前零写入，取消即关闭，确认后交回页面原分发链路执行。
 */

import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { buildSyncPreview, previewSummary, type SyncPreviewEntry } from '@/lib/sync-preview';
import { toolDisplayName } from './sync-display';

interface Props {
  open: boolean;
  plans: Parameters<typeof buildSyncPreview>[0];
  pending: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

const KIND_META: Record<SyncPreviewEntry['kind'], { label: string; variant: 'default' | 'secondary' | 'outline' }> = {
  add: { label: '新增', variant: 'default' },
  overwrite: { label: '覆盖', variant: 'secondary' },
  skip: { label: '跳过', variant: 'outline' },
};

export function SyncPreviewDialog({ open, plans, pending, onConfirm, onCancel }: Props): JSX.Element {
  const entries = buildSyncPreview(plans);
  const summary = previewSummary(entries);

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onCancel(); }}>
      <DialogContent data-testid="sync-preview-dialog" className="max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>确认执行同步</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">
          本次将写入以下内容，确认前不会改动任何文件。
        </p>
        <p data-testid="sync-preview-summary" className="text-sm">
          新增 {summary.add} · 覆盖 {summary.overwrite} · 跳过 {summary.skip}
        </p>
        <div className="space-y-1.5">
          {entries.map((entry, i) => {
            const meta = KIND_META[entry.kind];
            return (
              <div key={`${entry.tool}-${entry.path}-${i}`} className="flex items-start gap-2 text-xs">
                <Badge variant={meta.variant} className="shrink-0 px-1.5 py-0">{meta.label}</Badge>
                <div className="min-w-0 flex-1">
                  <div className="font-mono truncate">{entry.path}</div>
                  <div className="text-muted-foreground">{toolDisplayName(entry.tool)}</div>
                  {entry.reason && <div className="text-muted-foreground">{entry.reason}</div>}
                </div>
              </div>
            );
          })}
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onCancel} disabled={pending}>取消</Button>
          <Button onClick={onConfirm} disabled={pending} data-testid="sync-confirm">
            确认执行
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
