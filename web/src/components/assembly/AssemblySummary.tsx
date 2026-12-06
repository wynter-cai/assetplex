/**
 * 装配概览（refine-ux-p0-p2 T2，spec 02）
 *
 * 四张统计卡压成一行内联摘要：常驻 tokens / 资产数 / 层数 / 已连接工具。
 * 「查看构成」跳到能力目录层；未分发到全部工具的提示只在数据就绪时出现。
 */

import type { AssemblyResponse } from '@/types/api';

const numberFormat = new Intl.NumberFormat('zh-CN');

interface AssemblySummaryProps {
  data: AssemblyResponse;
  connectedToolCount: number | null;
  /** 未分发到全部工具的资产数；null / undefined 表示数据未就绪，不显示 */
  undistributedCount?: number | null;
}

export function AssemblySummary({
  data,
  connectedToolCount,
  undistributedCount = null,
}: AssemblySummaryProps): JSX.Element {
  const consumers = connectedToolCount === null ? '—' : String(connectedToolCount);
  const assetTotal = data.layers.reduce((sum, layer) => sum + layer.count, 0);

  const scrollToCatalog = (): void => {
    document
      .getElementById('assembly-layer-catalog')
      ?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
  };

  return (
    <section aria-label="装配概览" className="min-w-0">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
        <span className="text-muted-foreground">
          <span className="font-semibold text-foreground">
            {`${numberFormat.format(data.totalAlwaysTokens)} tokens 每轮固定开销`}
          </span>{' '}
          <button type="button" className="text-primary" onClick={scrollToCatalog}>
            查看构成
          </button>
        </span>
        <span className="text-muted-foreground">{assetTotal} 项资产</span>
        <span className="text-muted-foreground">{data.layers.length} 层装配</span>
        <span className="text-muted-foreground">已连接 {consumers} 个工具</span>
        {undistributedCount !== null && undistributedCount > 0 && (
          <span className="rounded-full bg-warning/10 px-2 py-0.5 text-xs text-warning">
            {undistributedCount} 项没分发到全部工具
          </span>
        )}
      </div>
      {data.incompleteLayers.length > 0 && (
        <p
          role="note"
          className="mt-3 rounded-md border border-warning/30 bg-warning-soft/50 px-3 py-2 text-xs text-warning"
        >
          部分层无法估算，未计入合计
        </p>
      )}
    </section>
  );
}
