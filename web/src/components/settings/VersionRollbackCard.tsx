/**
 * 设置页 · 版本与回退（redesign-asset-lifecycle T14，spec I1）
 *
 * 版本取前端构建常量（与 package.json 同源），不取接口里的配置版本；
 * 备份目录/保留数是回退的基础设施，P1 先把它们摆在这里，回退本身是 P2（Scenario I2）。
 */

import { History } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { HubConfig } from '@/types/api';

interface Props {
  /** 界面版本号（APP_VERSION） */
  version: string;
  hub: HubConfig['hub'];
  onPatch: (patch: Partial<HubConfig['hub']>) => void;
}

export function VersionRollbackCard({ version, hub, onPatch }: Props): JSX.Element {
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
        <p className="text-xs text-muted-foreground md:col-span-2">
          每次同步与修复前都会先备份，超出保留数的旧备份自动清理。
          回退能力在 P2 提供：届时可选任意历史版本回退，当前内容会先存成一个新版本，回退后还能再退回操作前的状态。
        </p>
      </CardContent>
    </Card>
  );
}
