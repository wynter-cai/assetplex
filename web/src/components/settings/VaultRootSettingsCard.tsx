/**
 * 资产库存储位置卡片（add-vault-root-setting）
 *
 * 展示当前资产库根目录、来源与资产统计；支持改到本机任意目录（默认推荐非系统盘），
 * 可选把现有资产复制过去（原目录保留）。
 */

import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FolderOpen, Save, HardDriveDownload } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { api } from '@/lib/api';
import { toast } from '@/lib/toast-store';
import { errorMessage } from '@/lib/error-message';
import type { VaultRootSource } from '@/types/api';

const SOURCE_LABELS: Record<VaultRootSource, string> = {
  env: '环境变量指定',
  pointer: '自定义位置',
  'auto-existing': '自动识别（已有资产库）',
  'auto-non-system-drive': '自动选择（非系统盘）',
  'auto-install-dir': '自动选择（安装目录）',
  home: '默认位置（用户目录）',
};

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

export function VaultRootSettingsCard(): JSX.Element {
  const queryClient = useQueryClient();
  const { data } = useQuery({ queryKey: ['vault-root'], queryFn: api.getVaultRoot });
  const [pathInput, setPathInput] = useState('');
  const [migrate, setMigrate] = useState(true);

  useEffect(() => {
    setPathInput('');
  }, [data?.root]);

  const saveMutation = useMutation({
    mutationFn: () => api.setVaultRoot({ path: pathInput.trim(), migrate }),
    onSuccess: (result) => {
      setPathInput('');
      void queryClient.invalidateQueries({ queryKey: ['vault-root'] });
      void queryClient.invalidateQueries({ queryKey: ['assets'] });
      void queryClient.invalidateQueries({ queryKey: ['overview'] });
      void queryClient.invalidateQueries({ queryKey: ['hub-config'] });
      const detail = result.adoptedExisting
        ? '已接管该目录中已有的资产库'
        : result.copiedFiles > 0
          ? `已复制 ${result.copiedFiles} 个文件，原目录仍保留`
          : '已切换，后续资产将写入新位置';
      toast.success('资产库位置已更新', { description: detail });
    },
    onError: (err: unknown) => {
      toast.error('切换资产库位置失败', { description: errorMessage(err) });
    },
  });

  const openMutation = useMutation({
    mutationFn: api.openVaultRoot,
    onError: (err: unknown) => {
      toast.error('打开文件夹失败', { description: errorMessage(err) });
    },
  });

  if (!data) return <Card><CardContent className="py-6 text-sm text-muted-foreground">加载中...</CardContent></Card>;

  const locked = data.envLocked;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">资产库位置</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="rounded-md border bg-muted/40 p-3 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-sm break-all">{data.root}</span>
            <Badge variant="secondary">{SOURCE_LABELS[data.source]}</Badge>
            {data.onSystemDrive && <Badge variant="warning">系统盘</Badge>}
            {!data.exists && <Badge variant="warning">目录不存在</Badge>}
          </div>
          <p className="text-xs text-muted-foreground">
            统一存放全部资产（身份、技能、规则、MCP、记忆等），当前 {data.assetFileCount} 个文件，
            占用 {formatBytes(data.totalBytes)}。
          </p>
          {data.onSystemDrive && (
            <p className="text-xs text-amber-600">
              当前位于 C 盘，建议迁移到非系统盘（如 {data.suggestedRoot}），避免重装系统丢资产。
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => openMutation.mutate()}
              disabled={!data.exists || openMutation.isPending}
            >
              <FolderOpen className="h-3.5 w-3.5 mr-1.5" />
              打开文件夹
            </Button>
            {data.suggestedRoot !== data.root && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPathInput(data.suggestedRoot)}
                disabled={locked}
              >
                <HardDriveDownload className="h-3.5 w-3.5 mr-1.5" />
                用推荐位置
              </Button>
            )}
          </div>
        </div>

        <div className="space-y-2">
          <Label htmlFor="vault-root-path">新位置</Label>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              id="vault-root-path"
              value={pathInput}
              placeholder={`填写绝对路径，例如 ${data.suggestedRoot}`}
              onChange={(e) => setPathInput(e.target.value)}
              disabled={locked}
              className="font-mono text-sm md:flex-1"
            />
            <Button
              onClick={() => saveMutation.mutate()}
              disabled={locked || pathInput.trim() === '' || saveMutation.isPending}
            >
              <Save className="h-4 w-4 mr-1" />
              {saveMutation.isPending ? '切换中...' : '保存位置'}
            </Button>
          </div>
          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            <input
              type="checkbox"
              checked={migrate}
              disabled={locked}
              onChange={(e) => setMigrate(e.target.checked)}
              className="h-4 w-4"
            />
            把现有资产复制到新位置（不删除原目录）
          </label>
          {locked && (
            <p className="text-xs text-muted-foreground">
              当前位置由 ASSETPLEX_DIR 环境变量锁定；如需修改，请改环境变量后重启。
            </p>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
