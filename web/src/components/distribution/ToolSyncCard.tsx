/**
 * 分发同步页 · 已连接工具卡（redesign-asset-lifecycle T13-2，spec H1 上半）
 *
 * 三块信息都取服务端口径：连接状态来自 /tools，各类别同步数来自 /tools/:name/detail
 * 的三口径计数，能力支持来自 /distributions/tools 的类别矩阵。读不到就明说，不用 0 冒充。
 */

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { StatusDot, TOOL_DISPLAY_NAME } from '@/components/connections/tool-display';
import type { AssetCategoryConfig } from '@/config/asset-categories';
import type {
  AssetWriteToolCandidate,
  ToolAssetCounts,
  ToolStatus,
} from '@/types/api';

interface Props {
  tool: ToolStatus;
  /** undefined = 读取中；null = 服务端读不到计数 */
  counts: ToolAssetCounts | null | undefined;
  /** undefined = 支持矩阵尚未到达 */
  candidate: AssetWriteToolCandidate | undefined;
  /** 待同步项数；null = 计划尚未到达 */
  pending: number | null;
  categories: AssetCategoryConfig[];
}

function labelOf(categories: AssetCategoryConfig[], code: string): string {
  return categories.find((category) => category.code === code)?.label ?? code;
}

function PendingLine({ pending }: { pending: number | null }): JSX.Element {
  if (pending === null) return <p className="text-xs text-muted-foreground">待同步项读取中…</p>;
  if (pending === 0) return <p className="text-xs text-muted-foreground">已是最新</p>;
  return <p className="text-xs font-medium text-primary" data-testid="tool-pending">{pending} 项待同步</p>;
}

function SyncCounts({
  counts,
  candidate,
  categories,
}: Pick<Props, 'counts' | 'candidate' | 'categories'>): JSX.Element {
  if (candidate?.projectLevel === true) {
    return (
      <p className="text-xs text-muted-foreground" data-testid="tool-sync-project">
        按项目同步 · 已接入 {candidate.projectCount ?? 0} 个项目
      </p>
    );
  }
  if (counts === undefined) return <p className="text-xs text-muted-foreground">同步状态读取中…</p>;
  if (counts === null) return <p className="text-xs text-muted-foreground">同步状态暂不可用</p>;

  const rows = categories.filter((category) => {
    const value = counts.byCategory[category.code];
    return value !== undefined && (value.synced > 0 || value.library > 0);
  });
  if (rows.length === 0) return <p className="text-xs text-muted-foreground">我的库还没有资产可同步</p>;

  return (
    <div className="space-y-1">
      {rows.map((category) => {
        const value = counts.byCategory[category.code];
        return (
          <div key={category.code} data-testid={`tool-sync-${category.code}`} className="text-xs">
            {category.label}{' '}
            <span className="text-muted-foreground">
              已同步 {value.synced} / 我的库 {value.library}
            </span>
          </div>
        );
      })}
      {counts.partial && <p className="text-xs text-warning">部分工具状态暂不可用，数字可能不完整</p>}
    </div>
  );
}

function Support({ candidate, categories }: Pick<Props, 'candidate' | 'categories'>): JSX.Element {
  if (candidate === undefined) return <p className="text-xs text-muted-foreground">能力支持未知</p>;
  // 项目级工具的类别矩阵整列都是「不适用」，铺成不支持徽章会被读成缺陷清单
  if (candidate.projectLevel) {
    return <p className="text-xs text-muted-foreground">按项目接入，不逐类分发</p>;
  }

  const entries = Object.entries(candidate.supportMatrix);
  const supported = entries.filter(([, support]) => support.supported).length;
  const unsupported = entries.filter(([, support]) => !support.supported);

  return (
    <div className="space-y-1.5">
      <p className="text-xs text-muted-foreground" data-testid="tool-support">
        支持 {supported}/{entries.length} 类
      </p>
      {unsupported.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {unsupported.map(([code, support]) => (
            <Badge
              key={code}
              variant="outline"
              className="px-1 py-0 text-xs"
              title={support.supported ? undefined : support.reason}
            >
              不支持 {labelOf(categories, code)}
            </Badge>
          ))}
        </div>
      )}
    </div>
  );
}

export function ToolSyncCard({ tool, counts, candidate, pending, categories }: Props): JSX.Element {
  return (
    <Card data-testid={`distribution-tool-card-${tool.name}`}>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-sm">
          <StatusDot installed={tool.installed} enabled={tool.enabled} />
          <span className="min-w-0 flex-1 truncate">{TOOL_DISPLAY_NAME[tool.name] ?? tool.name}</span>
          <Badge variant="success" className="shrink-0 text-xs">已连接</Badge>
        </CardTitle>
        {tool.version && <p className="text-xs text-muted-foreground">v{tool.version}</p>}
      </CardHeader>
      <CardContent className="space-y-3">
        <PendingLine pending={pending} />
        <SyncCounts counts={counts} candidate={candidate} categories={categories} />
        <Support candidate={candidate} categories={categories} />
      </CardContent>
    </Card>
  );
}
