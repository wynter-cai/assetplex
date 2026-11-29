/**
 * 采纳建议后的变更确认（身份工作台）
 *
 * 展示「已保存为 vN」+ 本次实际改动（行级 diff）+ 去分发入口，
 * 解决采纳后看不到新版本、不知道改了什么的问题。
 */

import { useMemo } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { diffLines, diffSummary, type DiffLine } from '@/lib/text-diff';

interface ApplyDiffDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  version: number;
  appliedCount: number;
  /** 本次没采纳、需要手动编辑的条数 */
  remainingCount: number;
  before: string;
  after: string;
  onDistribute: () => void;
  onEdit: () => void;
}

const TONE: Record<DiffLine['type'], string> = {
  same: 'text-muted-foreground',
  add: 'bg-emerald-500/10 text-emerald-700',
  del: 'bg-destructive/10 text-destructive',
};

const SIGN: Record<DiffLine['type'], string> = {
  same: ' ',
  add: '+',
  del: '-',
};

export function ApplyDiffDialog({
  open,
  onOpenChange,
  version,
  appliedCount,
  remainingCount,
  before,
  after,
  onDistribute,
  onEdit,
}: ApplyDiffDialogProps): JSX.Element {
  const lines = useMemo(() => diffLines(before, after), [before, after]);
  const summary = useMemo(() => diffSummary(lines), [lines]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[80vh] w-[min(760px,96vw)] flex-col gap-0 p-0">
        <DialogHeader className="border-b px-5 py-4">
          <DialogTitle className="text-16">已保存为 v{version}</DialogTitle>
          <DialogDescription className="text-12">
            采纳 {appliedCount} 条建议 · 新增 {summary.added} 行 / 删除 {summary.removed} 行 ·
            分发后才同步到 AI 工具
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 overflow-y-auto">
          <pre className="p-4 font-mono text-12 leading-relaxed">
            {lines.map((line, index) => (
              <div key={index} className={`whitespace-pre-wrap rounded px-1 ${TONE[line.type]}`}>
                {SIGN[line.type]} {line.text === '' ? ' ' : line.text}
              </div>
            ))}
          </pre>
        </div>

        <div className="flex shrink-0 items-center gap-3 border-t bg-muted/20 px-5 py-3">
          <span className="text-12 text-muted-foreground">
            {remainingCount > 0
              ? `另有 ${remainingCount} 条需手动修改，风险要等它们处理完才会清零`
              : '需要时可在「历史版本」里回退'}
          </span>
          {remainingCount > 0 ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="ml-auto shrink-0"
              onClick={() => {
                onOpenChange(false);
                onEdit();
              }}
            >
              去编辑
            </Button>
          ) : (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="ml-auto shrink-0"
              onClick={() => onOpenChange(false)}
            >
              知道了
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            className="shrink-0"
            onClick={() => {
              onOpenChange(false);
              onDistribute();
            }}
          >
            去分发
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
