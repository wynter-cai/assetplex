/**
 * 资产版本历史（redesign-asset-lifecycle T18，spec G3 / I2）
 *
 * 列出某资产的整文件快照（倒序）；每个历史版本可回退——当前内容先存为新版本
 * 再写入所选版本，因此回退后可再次回退。最新版本即当前内容，不提供回退按钮。
 * 抽屉「版本历史」与设置页「版本与回退」共用本组件。
 */

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { History } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';
import { toast } from '@/lib/toast-store';
import { errorMessage } from '@/lib/error-message';
import type { AssetVersionOrigin } from '@/types/api';

export const ASSET_VERSION_ORIGIN_LABELS: Record<AssetVersionOrigin, string> = {
  'diagnosis-apply': '诊断留版',
  restore: '回退留版',
  manual: '手动',
  import: '收纳留版',
};

function formatTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  const pad = (value: number): string => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

interface AssetVersionHistoryProps {
  /** 资产的 Hub 相对路径（即资产 id） */
  hubPath: string;
  /** 是否启用查询（父级控制展开时才拉取） */
  enabled?: boolean;
}

export function AssetVersionHistory({ hubPath, enabled = true }: AssetVersionHistoryProps): JSX.Element {
  const queryClient = useQueryClient();
  const [rollbackError, setRollbackError] = useState<string | null>(null);

  const versionsQuery = useQuery({
    queryKey: ['asset-versions', hubPath],
    queryFn: () => api.getAssetVersions(hubPath),
    enabled: enabled && hubPath !== '',
  });

  const restoreMutation = useMutation({
    mutationFn: (version: number) => api.restoreAssetVersion(hubPath, version),
    onSuccess: (result) => {
      setRollbackError(null);
      toast.success(`已回退到 v${result.restoredFrom}；回退前的内容已存为 v${result.saved.version}`);
      void queryClient.invalidateQueries({ queryKey: ['asset-versions', hubPath] });
      void queryClient.invalidateQueries({ queryKey: ['asset'] });
      void queryClient.invalidateQueries({ queryKey: ['assets'] });
    },
    onError: (err: unknown) => {
      setRollbackError(errorMessage(err));
    },
  });

  const versions = versionsQuery.data?.versions ?? [];
  // 最新版本 = 当前内容（versions 倒序），不提供回退按钮
  const currentVersion = versions[0]?.version ?? 0;

  if (!enabled) return <></>;

  if (versionsQuery.isLoading) {
    return <p className="text-xs text-muted-foreground">正在读取版本历史…</p>;
  }
  if (versionsQuery.isError) {
    return (
      <p data-testid="asset-version-error" className="text-xs text-warning">
        版本历史读取失败：{errorMessage(versionsQuery.error)}
      </p>
    );
  }
  if (versions.length === 0) {
    return (
      <p data-testid="asset-version-empty" className="text-xs text-muted-foreground">
        还没有版本记录：应用诊断建议或回退时会自动留版。
      </p>
    );
  }

  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground">
        <History className="mr-1 inline h-3 w-3" aria-hidden="true" />
        只保留最近 {versionsQuery.data?.retain ?? '—'} 版；回退会把当前内容先存为新版本，可再次回退。
      </p>
      <ul data-testid="asset-version-list" className="divide-y rounded-md border">
        {versions.map((version) => (
          <li
            key={version.version}
            data-testid="asset-version-row"
            className="flex items-center justify-between gap-2 px-2 py-1.5 text-xs"
          >
            <span className="min-w-0">
              <span className="font-mono">v{version.version}</span>
              <span className="ml-2 text-muted-foreground">{formatTime(version.createdAt)}</span>
              <span className="ml-2 text-muted-foreground">{ASSET_VERSION_ORIGIN_LABELS[version.origin]}</span>
              <span className="ml-2 block truncate text-muted-foreground" title={version.summary}>
                {version.summary}
              </span>
            </span>
            {version.version === currentVersion ? (
              <span className="shrink-0 text-muted-foreground">当前版本</span>
            ) : (
              <Button
                variant="outline"
                size="sm"
                className="h-7 shrink-0"
                onClick={() => restoreMutation.mutate(version.version)}
                disabled={restoreMutation.isPending}
              >
                回退
              </Button>
            )}
          </li>
        ))}
      </ul>
      {rollbackError !== null && (
        <p data-testid="asset-version-rollback-error" role="alert" className="text-xs text-destructive">
          回退失败：{rollbackError}
        </p>
      )}
      {restoreMutation.isSuccess && rollbackError === null && (
        <p data-testid="asset-version-rollback-done" role="status" className="text-xs text-success">
          回退完成；如需回到操作前的状态，回退刚生成的「回退留版」即可。
        </p>
      )}
    </div>
  );
}
