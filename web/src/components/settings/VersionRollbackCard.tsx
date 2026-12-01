/**
 * 设置页 · 版本与回退（redesign-asset-lifecycle T14 占位 → T18 落地，spec I1 / I2）
 *
 * 版本取前端构建常量（与 package.json 同源）；备份目录/保留数仍是回退的基础设施。
 * P2 起：选择资产即可列出其版本历史并回退——当前内容先存为新版本，回退后可再次回退。
 */

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { History } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { AssetVersionHistory } from '@/components/assets/AssetVersionHistory';
import { api } from '@/lib/api';
import type { HubConfig } from '@/types/api';

interface Props {
  /** 界面版本号（APP_VERSION） */
  version: string;
  hub: HubConfig['hub'];
  onPatch: (patch: Partial<HubConfig['hub']>) => void;
}

export function VersionRollbackCard({ version, hub, onPatch }: Props): JSX.Element {
  const [selectedPath, setSelectedPath] = useState<string>('');
  const assetsQuery = useQuery({
    queryKey: ['assets', 'settings-version-picker'],
    queryFn: () => api.listAssetsDetailed(),
    staleTime: 30_000,
  });
  const assets = assetsQuery.data?.items ?? [];

  return (
    <Card data-testid="settings-version-rollback">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <History className="h-4 w-4" />
          版本与回退
        </CardTitle>
      </CardHeader>
      <CardContent className="grid gap-4 md:grid-cols-2">
        <div>
          <Label htmlFor="app-version">版本</Label>
          <Input id="app-version" value={version} readOnly className="bg-muted/50" />
        </div>
        <div>
          <Label htmlFor="backup-dir">备份目录</Label>
          <Input
            id="backup-dir"
            value={hub.backupDir}
            onChange={(event) => onPatch({ backupDir: event.target.value })}
          />
        </div>
        <div>
          <Label htmlFor="backup-keep-count">备份保留数</Label>
          <Input
            id="backup-keep-count"
            type="number"
            value={hub.backupKeepCount}
            onChange={(event) => onPatch({ backupKeepCount: parseInt(event.target.value, 10) || 0 })}
          />
        </div>
        <div>
          <Label htmlFor="asset-version-picker">选择资产</Label>
          <select
            id="asset-version-picker"
            aria-label="选择资产"
            value={selectedPath}
            onChange={(event) => setSelectedPath(event.target.value)}
            className="h-10 w-full rounded-md border bg-background px-3 text-sm"
          >
            <option value="">— 选择要查看版本的资产 —</option>
            {assets.map((asset) => (
              <option key={asset.hubPath} value={asset.hubPath}>
                {asset.name}
              </option>
            ))}
          </select>
          {assetsQuery.isError && (
            <p className="mt-1 text-xs text-warning">资产清单读取失败，暂不能选择资产</p>
          )}
        </div>
        {selectedPath !== '' && (
          <div className="md:col-span-2">
            <AssetVersionHistory hubPath={selectedPath} />
          </div>
        )}
        <p className="text-xs text-muted-foreground md:col-span-2">
          每次同步、诊断应用与回退前都会先留备份/版本，超出保留数的旧记录自动清理。
          选择资产即可列出它的版本历史并回退：当前内容会先存成一个新版本，回退后还能再退回操作前的状态。
        </p>
      </CardContent>
    </Card>
  );
}
