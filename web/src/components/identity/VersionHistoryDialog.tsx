/**
 * 版本历史（redesign-identity-workbench T13）
 *
 * 倒序列表、当前版标记、与当前版本对比、回退生成新版本。
 * 回退前二次确认；历史全部保留。
 */

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';
import type { IdentityVersionList } from '@/types/api';

function formatTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

interface VersionHistoryDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  versions: IdentityVersionList | undefined;
  loading: boolean;
  error: string | null;
  onRestore: (version: number) => void;
  restoring: boolean;
}

export function VersionHistoryDialog({
  open,
  onOpenChange,
  versions,
  loading,
  error,
  onRestore,
  restoring,
}: VersionHistoryDialogProps): JSX.Element {
  const [compare, setCompare] = useState<number | null>(null);
  const detail = useQuery({
    queryKey: ['identity', 'version', compare],
    queryFn: () => api.getIdentityVersion(compare as number),
    enabled: open && compare !== null,
  });

  const handleRestore = (version: number): void => {
    if (!window.confirm(`退回 v${version}？会以它的内容生成一个新版本，历史都保留。`)) return;
    onRestore(version);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="text-16">历史版本</DialogTitle>
          <DialogDescription className="text-12">
            回退会生成新版本，不删除任何历史
            {versions !== undefined ? ` · 只保留最近 ${versions.retain} 版` : ''}
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-[60vh] space-y-1.5 overflow-y-auto">
          {loading && <p className="text-13 text-muted-foreground">正在加载版本…</p>}
          {error !== null && <p className="text-13 text-destructive">{error}</p>}
          {versions?.versions.map((item) => {
            const current = item.version === versions.currentVersion;
            const comparing = compare === item.version;
            return (
              <div key={item.version} className="rounded-md border px-3 py-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="w-9 shrink-0 text-13 font-semibold">v{item.version}</span>
                  <span className="min-w-0 flex-1 text-13">{item.summary}</span>
                  {current && (
                    <Badge variant="secondary" className="text-12">
                      当前
                    </Badge>
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 px-2 text-12"
                    onClick={() => setCompare(comparing ? null : item.version)}
                  >
                    {comparing ? '收起对比' : '对比当前'}
                  </Button>
                  {!current && (
                    <Button
                      type="button"
                      size="sm"
                      className="h-7 px-2 text-12"
                      disabled={restoring}
                      onClick={() => handleRestore(item.version)}
                    >
                      退回
                    </Button>
                  )}
                </div>
                <div className="mt-1 text-12 text-muted-foreground">
                  {formatTime(item.createdAt)} · {item.chars.toLocaleString()} 字 · {item.origin}
                </div>
                {comparing && (
                  <pre className="mt-2 max-h-56 overflow-auto whitespace-pre-wrap rounded bg-muted/40 p-2.5 font-mono text-12 leading-relaxed">
                    {detail.isLoading
                      ? '正在读取差异…'
                      : (detail.data?.diffFromCurrent ?? '与当前版本没有差异')}
                  </pre>
                )}
              </div>
            );
          })}
          {!loading && error === null && (versions?.versions.length ?? 0) === 0 && (
            <p className="text-13 text-muted-foreground">还没有版本记录</p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
